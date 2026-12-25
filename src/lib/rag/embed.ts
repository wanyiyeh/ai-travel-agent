// PLAN-014 (#549): turning text into vectors for retrieval. A real server
// runs a multilingual open model in-process (ADR-0045, localEmbedder); Voyage
// stays as the fallback should that not fit on Vercel. Every embedder sits
// behind this interface, so the index, retrieval and chat code don't change
// with the choice. The hashing embedder costs nothing and gives the same
// vector every time: dev:free, MOCK_AI, tests and the eval's baseline.

import { tmpdir } from "os";
import { join } from "path";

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
/** The model ADR-0045 chose: e5 trained on about a hundred languages. */
export const LOCAL_MODEL = "Xenova/multilingual-e5-small";
/** 8-bit weights: a quarter of the download and memory of the full model. */
export const LOCAL_DTYPE = "q8";
/** Texts per model run: keeps memory flat when a whole file is embedded. */
export const LOCAL_BATCH_SIZE = 32;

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
/** The feature-extraction pipeline of @huggingface/transformers, as used here. */
export type FeatureExtractor = (
  texts: string[],
  options: { pooling: "mean"; normalize: boolean },
) => Promise<{ tolist(): number[][] }>;

export interface LocalModelSettings {
  model: string;
  dtype: string;
  /** cpu (default), dml or webgpu: the execution providers Node offers. */
  device?: string;
  /** Where downloaded model files are kept; transformers.js picks one when unset. */
  cacheDir?: string;
  onProgress?: (file: string, percent: number) => void;
}

export interface LocalEmbedderOptions extends Partial<LocalModelSettings> {
  /** Loads the model; tests pass a fake so no model is downloaded. */
  load?: (settings: LocalModelSettings) => Promise<FeatureExtractor>;
}

export function localEmbedderId(model: string, dtype: string): string {
  return `local-${model.replace(/[^\w.-]/g, "_")}-${dtype}`;
}

async function loadTransformersPipeline(
  settings: LocalModelSettings,
): Promise<FeatureExtractor> {
  const lib = await import("@huggingface/transformers");
  if (settings.cacheDir) lib.env.cacheDir = settings.cacheDir;
  const extract = await lib.pipeline("feature-extraction", settings.model, {
    dtype: settings.dtype as "q8",
    ...(settings.device ? { device: settings.device as "cpu" } : {}),
    progress_callback: (p: {
      status: string;
      file?: string;
      progress?: number;
    }) => {
      if (p.status === "progress" && p.file && p.progress !== undefined)
        settings.onProgress?.(p.file, p.progress);
    },
  });
  return extract as unknown as FeatureExtractor;
}

/**
 * A multilingual model run in this process with transformers.js (ADR-0045).
 * The model loads on first use and stays for the life of the instance; a load
 * that fails isn't kept, so the next call tries again. e5 models want a
 * "query: " or "passage: " prefix.
 */
export function localEmbedder(options: LocalEmbedderOptions = {}): Embedder {
  const settings: LocalModelSettings = {
    model: options.model ?? LOCAL_MODEL,
    dtype: options.dtype ?? LOCAL_DTYPE,
    device: options.device,
    cacheDir: options.cacheDir,
    onProgress: options.onProgress,
  };
  const load = options.load ?? loadTransformersPipeline;
  const e5 = /e5/i.test(settings.model);
  let loading: Promise<FeatureExtractor> | undefined;
  let dims = 0;
  const model = () => {
    if (!loading) {
      loading = load(settings);
      loading.catch(() => (loading = undefined));
    }
    return loading;
  };
  return {
    id: localEmbedderId(settings.model, settings.dtype),
    get dims() {
      return dims;
    },
    async embed(texts, kind) {
      const prefix = e5 ? (kind === "query" ? "query: " : "passage: ") : "";
      const out: Float32Array[] = [];
      try {
        const extract = await model();
        for (let i = 0; i < texts.length; i += LOCAL_BATCH_SIZE) {
          const batch = texts
            .slice(i, i + LOCAL_BATCH_SIZE)
            .map((t) => prefix + t);
          const rows = (
            await extract(batch, { pooling: "mean", normalize: true })
          ).tolist();
          for (const row of rows) out.push(normalize(Float32Array.from(row)));
        }
      } catch (cause) {
        throw new EmbedderError(`Local model ${settings.model} failed`, {
          cause,
        });
      }
      if (out.length !== texts.length)
        throw new EmbedderError(
          `Local model returned ${out.length} vectors for ${texts.length} texts`,
        );
      dims = out[0]?.length ?? dims;
      return out;
    },
  };
}

/**
 * Where the local model is downloaded: RAG_MODEL_CACHE_DIR, else /tmp on
 * Vercel (the only writable place there, ADR-0045), else transformers.js's
 * own default under node_modules.
 */
export function localModelCacheDir(
  env: Record<string, string | undefined>,
): string | undefined {
  if (env.RAG_MODEL_CACHE_DIR) return env.RAG_MODEL_CACHE_DIR;
  return env.VERCEL ? join(tmpdir(), "rag-models") : undefined;
}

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
  if (env.RAG_EMBEDDER === "local")
    return localEmbedder({
      model: env.RAG_LOCAL_MODEL || undefined,
      dtype: env.RAG_LOCAL_DTYPE || undefined,
      device: env.RAG_LOCAL_DEVICE || undefined,
      cacheDir: localModelCacheDir(env),
    });
  throw new EmbedderError(`Unknown RAG_EMBEDDER: ${env.RAG_EMBEDDER}`);
}
