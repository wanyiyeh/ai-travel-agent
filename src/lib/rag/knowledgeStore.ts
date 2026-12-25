// PLAN-014 (#549, ADR-0045): the knowledge bases a server instance has
// loaded. The first question about a country reads its knowledge file and
// the vector index the server's embedder built for it, then keeps both for
// later questions in the same instance. A failed load isn't kept, so the
// next question tries again.
//
// Files are read from R2 when the R2_* variables are set (ADR-0029), under
// rag/, with rag/current.json naming the knowledge version each country
// serves; otherwise from a local folder (development, tests). Under MOCK_AI
// they are made up (mockKnowledge.ts), so dev:free needs neither.

import { readdir, readFile } from "fs/promises";
import { join } from "path";

import {
  createR2Store,
  parseManifest,
  r2ConfigFromEnv,
  type R2Store,
} from "../osm/r2";

import type { Embedder } from "./embed";
import { decodeKnowledgeFile, knowledgeFileName } from "./knowledgeFile";
import { mockKnowledgeReader } from "./mockKnowledge";
import { knowledgeBase, type KnowledgeBase } from "./retrieve";
import { decodeVectorIndex, indexFileName } from "./vectorIndex";

/** Written last by `npm run rag-upload`, so a server never reads a half upload. */
export const RAG_MANIFEST_KEY = "rag/current.json";
/** kb-<country>-<version>.json.br; the country is compared, never put in a pattern. */
const KNOWLEDGE_FILE_NAME = /^kb-([a-z]{2})-(\d{4}-\d{2}-\d{2})\.json\.br$/;
/** Where the RAG scripts write; RAG_CACHE_DIR overrides it. */
const DEFAULT_RAG_DIR = join(".cache", "rag");

export const knowledgeFileKey = (country: string, version: string) =>
  `rag/${knowledgeFileName(country, version)}`;

export const knowledgeIndexKey = (
  country: string,
  version: string,
  embedderId: string,
) =>
  `rag/${indexFileName({ kind: "knowledge", country, version }, embedderId)}`;

export interface KnowledgeFiles {
  knowledge: Buffer;
  index: Buffer;
}

/**
 * A country's knowledge file and its index for the embedder, or undefined
 * when the country has no knowledge file. Throws when the files can't be
 * read, or the index for this embedder is missing.
 */
export type KnowledgeReader = (
  country: string,
  embedderId: string,
) => Promise<KnowledgeFiles | undefined>;

async function readIfExists(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

/** The newest knowledge file in <root>/knowledge and its index in <root>/index. */
export function localKnowledgeReader(
  root = process.env.RAG_CACHE_DIR || DEFAULT_RAG_DIR,
): KnowledgeReader {
  return async (country, embedderId) => {
    const names = await readdir(join(root, "knowledge")).catch(
      (err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") return [] as string[];
        throw err;
      },
    );
    const version = names
      .map((n) => KNOWLEDGE_FILE_NAME.exec(n))
      .filter((m) => m?.[1] === country)
      .map((m) => m?.[2])
      .filter((v): v is string => !!v)
      .sort()
      .at(-1);
    if (!version) return undefined;
    const knowledge = await readFile(
      join(root, "knowledge", knowledgeFileName(country, version)),
    );
    const indexName = indexFileName(
      { kind: "knowledge", country, version },
      embedderId,
    );
    const index = await readIfExists(join(root, "index", indexName));
    if (!index)
      throw new Error(
        `No ${indexName} in ${join(root, "index")}: run npm run rag-build -- ${country}`,
      );
    return { knowledge, index };
  };
}

/** The version rag/current.json serves for the country, read from R2. */
export function r2KnowledgeReader(store: R2Store): KnowledgeReader {
  return async (country, embedderId) => {
    const manifest = await store.get(RAG_MANIFEST_KEY);
    if (!manifest) return undefined;
    const version = parseManifest(manifest).countries[country];
    if (!version) return undefined;
    const fileKey = knowledgeFileKey(country, version);
    const indexKey = knowledgeIndexKey(country, version, embedderId);
    const [knowledge, index] = await Promise.all([
      store.get(fileKey),
      store.get(indexKey),
    ]);
    if (!knowledge) throw new Error(`R2 has no ${fileKey}`);
    if (!index) throw new Error(`R2 has no ${indexKey}`);
    return { knowledge, index };
  };
}

/**
 * Made-up files under MOCK_AI, unless RAG_CACHE_DIR asks for real ones; else
 * R2 when it is configured, otherwise the local folder.
 */
export function defaultKnowledgeReader(): KnowledgeReader {
  if (process.env.MOCK_AI)
    return process.env.RAG_CACHE_DIR
      ? localKnowledgeReader()
      : mockKnowledgeReader;
  const config = r2ConfigFromEnv();
  return config
    ? r2KnowledgeReader(createR2Store(config))
    : localKnowledgeReader();
}

const loaded = new Map<string, Promise<KnowledgeBase | undefined>>();

/**
 * The country's knowledge base for this embedder, or undefined when the
 * country has none. Throws when it exists but can't be loaded (unreadable,
 * damaged, or an index built by another embedder or for another version);
 * the caller then answers without it.
 */
export function loadKnowledgeBase(
  country: string,
  embedder: Pick<Embedder, "id">,
  read: KnowledgeReader = defaultKnowledgeReader(),
): Promise<KnowledgeBase | undefined> {
  const key = `${country}|${embedder.id}`;
  let base = loaded.get(key);
  if (!base) {
    base = read(country, embedder.id).then((files) => {
      if (!files) return undefined;
      const file = decodeKnowledgeFile(files.knowledge);
      if (file.country !== country)
        throw new Error(`The ${country} knowledge file holds ${file.country}`);
      return knowledgeBase(file, decodeVectorIndex(files.index), embedder.id);
    });
    base.catch(() => loaded.delete(key));
    loaded.set(key, base);
  }
  return base;
}

/** Forgets every loaded knowledge base; for tests. */
export function clearLoadedKnowledgeBases(): void {
  loaded.clear();
}
