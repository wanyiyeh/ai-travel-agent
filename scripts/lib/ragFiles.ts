// PLAN-014: where the RAG scripts keep their files (.cache/rag, not in git),
// and an embedding cache so a re-run never pays for the same text twice.

import { createHash } from "crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "fs";
import { dirname, join, resolve } from "path";

import type { Embedder, EmbedKind } from "@/lib/rag/embed";
import {
  decodeKnowledgeFile,
  type KnowledgeFile,
} from "@/lib/rag/knowledgeFile";

/** RAG_CACHE_DIR moves everything, e.g. for a trial run on made-up files. */
export const RAG_ROOT = process.env.RAG_CACHE_DIR || join(".cache", "rag");
export const KNOWLEDGE_DIR = join(RAG_ROOT, "knowledge");
export const WIKITEXT_DIR = join(RAG_ROOT, "wikitext");
export const INDEX_DIR = join(RAG_ROOT, "index");
export const EMBEDDING_CACHE_DIR = join(RAG_ROOT, "embeddings");

/** .env values the shell hasn't set, as the other scripts load them. */
export function loadDotEnv(): void {
  try {
    const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
    for (const line of envContent.split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
    }
  } catch {}
}

export function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

export function writeFileMakingDir(path: string, data: Buffer | string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/** kb-<country>-<version>.json.br; the country is compared, never put in a pattern. */
const KNOWLEDGE_FILE_NAME = /^kb-([a-z]{2})-\d{4}-\d{2}-\d{2}\.json\.br$/;

/** The newest knowledge file for the country. Throws when there is none. */
export function newestKnowledgeFile(country: string): {
  path: string;
  file: KnowledgeFile;
} {
  const name = existsSync(KNOWLEDGE_DIR)
    ? readdirSync(KNOWLEDGE_DIR)
        .filter((n) => KNOWLEDGE_FILE_NAME.exec(n)?.[1] === country)
        .sort()
        .at(-1)
    : undefined;
  if (!name)
    throw new Error(
      `No knowledge file for ${country} in ${KNOWLEDGE_DIR}: run npm run rag-fetch-wikivoyage -- ${country}`,
    );
  const path = join(KNOWLEDGE_DIR, name);
  return { path, file: decodeKnowledgeFile(readFileSync(path)) };
}

/**
 * The embedder with a per-embedder file of vectors already made, keyed by
 * the text and its kind. Call save() when done.
 */
export function cachedEmbedder(inner: Embedder): Embedder & {
  save(): void;
  /** Texts the inner embedder was asked for this run. */
  misses: number;
} {
  const path = join(
    EMBEDDING_CACHE_DIR,
    `${inner.id.replace(/[^\w.-]/g, "_")}.json`,
  );
  const stored: Record<string, string> = existsSync(path)
    ? JSON.parse(readFileSync(path, "utf8"))
    : {};
  const key = (text: string, kind: EmbedKind) =>
    createHash("sha256").update(`${kind}\n${text}`).digest("base64url");
  const decode = (b64: string) => {
    const bytes = Buffer.from(b64, "base64");
    const v = new Float32Array(bytes.length / 4);
    for (let i = 0; i < v.length; i++) v[i] = bytes.readFloatLE(i * 4);
    return v;
  };
  const encode = (v: Float32Array) => {
    const bytes = Buffer.alloc(v.length * 4);
    v.forEach((x, i) => bytes.writeFloatLE(x, i * 4));
    return bytes.toString("base64");
  };
  const wrapper = {
    id: inner.id,
    get dims() {
      return inner.dims;
    },
    misses: 0,
    async embed(texts: readonly string[], kind: EmbedKind) {
      const keys = texts.map((t) => key(t, kind));
      const todo = [...new Set(texts.filter((_, i) => !stored[keys[i]]))];
      if (todo.length) {
        wrapper.misses += todo.length;
        const vectors = await inner.embed(todo, kind);
        todo.forEach((t, i) => (stored[key(t, kind)] = encode(vectors[i])));
      }
      return keys.map((k) => decode(stored[k]));
    },
    save() {
      writeFileMakingDir(path, JSON.stringify(stored));
    },
  };
  return wrapper;
}

/** Characters / 4: the usual rough count of English tokens, for a cost estimate. */
export function roughTokens(texts: readonly string[]): number {
  return Math.ceil(texts.reduce((n, t) => n + t.length, 0) / 4);
}
