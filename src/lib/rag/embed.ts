// PLAN-014 (#549): turning text into vectors for retrieval. Which embedder a
// real server uses is still open (ADR draft from #546's eval); every one of
// them sits behind this interface, so the index, retrieval and chat code
// don't change with the choice. The hashing embedder costs nothing and
// gives the same vector every time: dev:free, tests and the eval's baseline.

import { z } from "zod";

/** Queries and documents are embedded differently by some models. */
export type EmbedKind = "query" | "document";

export interface Embedder {
  /** Names the model and its settings; an index built by another id is refused. */
  readonly id: string;
  readonly dims: number;
  /** Unit-length vectors, one per text, in order. Throws EmbedderError. */
  embed(texts: readonly string[], kind: EmbedKind): Promise<Float32Array[]>;
}

export class EmbedderError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "EmbedderError";
  }
}

/** Enough buckets that unrelated words rarely share one. */
export const HASH_EMBEDDER_DIMS = 512;
/** Texts per request: well under Voyage's limits on count and tokens. */
export const VOYAGE_BATCH_SIZE = 64;
/** One embedding call holds up a chat reply; give up rather than wait. */
export const EMBED_TIMEOUT_MS = 10_000;
const VOYAGE_URL = "https://api.voyageai.com/v1/embeddings";

export function normalize(vector: Float32Array): Float32Array {
  let sum = 0;
  for (const v of vector) sum += v * v;
  const norm = Math.sqrt(sum);
  if (norm > 0) for (let i = 0; i < vector.length; i++) vector[i] /= norm;
  return vector;
}

/** Words for Latin script; single characters and pairs for Chinese, Japanese and Korean. */
export function hashTokens(text: string): string[] {
  const tokens: string[] = [];
  const s = text.normalize("NFKC").toLowerCase();
  for (const word of s.match(/[a-z0-9]+/g) ?? []) tokens.push(word);
  const cjk =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu;
  for (const run of s.match(cjk) ?? []) {
    const chars = [...run];
    chars.forEach((c, i) => {
      tokens.push(c);
      if (i + 1 < chars.length) tokens.push(c + chars[i + 1]);
    });
  }
  return tokens;
}

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Feature hashing of hashTokens: texts sharing words score high. It knows
 * nothing of meaning or of other languages, which is what the eval compares
 * the real embedders against.
 */
export function hashEmbedder(dims = HASH_EMBEDDER_DIMS): Embedder {
  return {
    id: `hash-v1-${dims}`,
    dims,
    async embed(texts) {
      return texts.map((text) => {
        const v = new Float32Array(dims);
        for (const token of hashTokens(text)) {
          const h = fnv1a(token);
          v[h % dims] += h & 0x80000000 ? -1 : 1;
        }
        return normalize(v);
      });
    },
  };
}

const voyageReplySchema = z.object({
  data: z.array(
    z.object({ embedding: z.array(z.number()), index: z.number().int() }),
  ),
  usage: z.object({ total_tokens: z.number().int() }).optional(),
});

export interface VoyageOptions {
  apiKey: string;
  model: string;
  /** Only for models that offer several sizes. */
  dims?: number;
  fetchImpl?: typeof fetch;
  /** Told after each request, so a script can report what it spent. */
  onUsage?: (tokens: number) => void;
}

export function voyageEmbedder(options: VoyageOptions): Embedder {
  const { apiKey, model, dims, fetchImpl = fetch, onUsage } = options;
  let knownDims = dims ?? 0;
  return {
    id: `voyage-${model}${dims ? `-${dims}` : ""}`,
    get dims() {
      return knownDims;
    },
    async embed(texts, kind) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += VOYAGE_BATCH_SIZE) {
        const batch = texts.slice(i, i + VOYAGE_BATCH_SIZE);
        let res: Response;
        try {
          res = await fetchImpl(VOYAGE_URL, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              input: batch,
              model,
              input_type: kind,
              ...(dims ? { output_dimension: dims } : {}),
            }),
            signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
          });
        } catch (cause) {
          throw new EmbedderError("Voyage request failed", { cause });
        }
        if (!res.ok) throw new EmbedderError(`Voyage answered ${res.status}`);
        const parsed = voyageReplySchema.safeParse(await res.json());
        if (!parsed.success || parsed.data.data.length !== batch.length)
          throw new EmbedderError("Voyage reply has the wrong shape");
        if (parsed.data.usage) onUsage?.(parsed.data.usage.total_tokens);
        for (const row of [...parsed.data.data].sort(
          (a, b) => a.index - b.index,
        )) {
          if (knownDims && row.embedding.length !== knownDims)
            throw new EmbedderError("Voyage vectors changed size");
          knownDims = row.embedding.length;
          out.push(normalize(Float32Array.from(row.embedding)));
        }
      }
      return out;
    },
  };
}

/**
 * The embedder this process should use. MOCK_AI and an unset RAG_EMBEDDER
 * both give the free hashing one, so no environment pays by accident.
 */
export function embedderFromEnv(
  env: Record<string, string | undefined> = process.env,
): Embedder {
  if (env.MOCK_AI || !env.RAG_EMBEDDER || env.RAG_EMBEDDER === "hash")
    return hashEmbedder();
  if (env.RAG_EMBEDDER === "voyage") {
    if (!env.VOYAGE_API_KEY || !env.VOYAGE_MODEL)
      throw new EmbedderError(
        "RAG_EMBEDDER=voyage needs VOYAGE_API_KEY and VOYAGE_MODEL",
      );
    return voyageEmbedder({
      apiKey: env.VOYAGE_API_KEY,
      model: env.VOYAGE_MODEL,
      dims: env.VOYAGE_DIMS ? Number(env.VOYAGE_DIMS) : undefined,
    });
  }
  throw new EmbedderError(`Unknown RAG_EMBEDDER: ${env.RAG_EMBEDDER}`);
}
