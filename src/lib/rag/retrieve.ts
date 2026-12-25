// PLAN-014 (#550): finding the pieces of a knowledge file that answer a
// question. The index is in memory, whatever it was loaded from, so this
// doesn't change with #546's storage decision. A caller gets one of three
// answers: pieces to quote, "nothing close enough" (say so, don't guess) or
// "unavailable" (the embedder failed: fall back, don't retry).

import { EmbedderError, type Embedder } from "./embed";
import {
  type KnowledgeArticle,
  type KnowledgeChunk,
  type KnowledgeFile,
} from "./knowledgeFile";
import { assertIndexMatches, vectorAt, type VectorIndex } from "./vectorIndex";
import { articleUrl } from "./wikivoyage";

/** Pieces handed to the model: enough to cover a question, few enough to read. */
export const RETRIEVE_TOP_K = 5;
/**
 * Lowest cosine similarity that counts as an answer, by embedder id prefix.
 * Scores mean different things per model, so each gets its own, from the
 * cut `npm run rag-eval -- knowledge` suggests.
 *
 * For e5 the cut is for English queries (ADR-0046) and sits under the lowest
 * score a piece holding the answer got (2026-12-25 eval), with room for
 * looser queries; it is a weak guard, since off-topic questions score in the
 * same band and some pass it. The reply
 * prompt must still let the model say the pieces don't answer (#551).
 */
export const MIN_SIMILARITY: Readonly<Record<string, number>> = {
  "hash-v1": 0.12,
  "local-Xenova_multilingual-e5-small": 0.81,
};
/** For an embedder the eval hasn't set a threshold for: strict on purpose. */
export const DEFAULT_MIN_SIMILARITY = 0.5;

export function minSimilarityFor(embedderId: string): number {
  const key = Object.keys(MIN_SIMILARITY).find((prefix) =>
    embedderId.startsWith(prefix),
  );
  return key ? MIN_SIMILARITY[key] : DEFAULT_MIN_SIMILARITY;
}

export interface IndexHit {
  row: number;
  id: string;
  score: number;
}

/** The k best rows at or above minScore, best first. */
export function searchIndex(
  index: VectorIndex,
  query: Float32Array,
  {
    k = RETRIEVE_TOP_K,
    minScore = -Infinity,
    allow,
  }: { k?: number; minScore?: number; allow?: (row: number) => boolean } = {},
): IndexHit[] {
  if (query.length !== index.dims)
    throw new Error(`Query has ${query.length} dims, index ${index.dims}`);
  const best: IndexHit[] = [];
  for (let row = 0; row < index.ids.length; row++) {
    if (allow && !allow(row)) continue;
    const v = vectorAt(index, row);
    let score = 0;
    for (let i = 0; i < v.length; i++) score += v[i] * query[i];
    if (score < minScore) continue;
    if (best.length === k && score <= best[k - 1].score) continue;
    const at = best.findIndex((h) => score > h.score);
    best.splice(at === -1 ? best.length : at, 0, {
      row,
      id: index.ids[row],
      score,
    });
    if (best.length > k) best.pop();
  }
  return best;
}

export interface KnowledgeBase {
  file: KnowledgeFile;
  index: VectorIndex;
  /** Row i of the index is chunks[i]. */
  chunks: KnowledgeChunk[];
  articles: Map<string, KnowledgeArticle>;
}

/** Pairs a knowledge file with its index. Throws when they don't belong together. */
export function knowledgeBase(
  file: KnowledgeFile,
  index: VectorIndex,
  embedderId: string,
): KnowledgeBase {
  assertIndexMatches(index, {
    embedder: embedderId,
    source: { kind: "knowledge", country: file.country, version: file.version },
  });
  const byId = new Map(file.chunks.map((c) => [c.id, c]));
  const chunks = index.ids.map((id) => {
    const chunk = byId.get(id);
    if (!chunk) throw new Error(`Index names a missing chunk ${id}`);
    return chunk;
  });
  return {
    file,
    index,
    chunks,
    articles: new Map(file.articles.map((a) => [a.title, a])),
  };
}

export interface RetrievedChunk {
  chunk: KnowledgeChunk;
  score: number;
  /** The article's page, for the answer's source link. */
  url: string;
}

export type Retrieval =
  | { status: "ok"; hits: RetrievedChunk[] }
  | { status: "none" }
  | { status: "unavailable"; error: EmbedderError };

export interface RetrieveOptions {
  /**
   * Article titles of the trip's cities. Country articles are always
   * searched; without this, every city article is too.
   */
  cities?: readonly string[];
  k?: number;
  minScore?: number;
}

export async function retrieveKnowledge(
  base: KnowledgeBase,
  embedder: Embedder,
  question: string,
  options: RetrieveOptions = {},
): Promise<Retrieval> {
  let query: Float32Array;
  try {
    [query] = await embedder.embed([question], "query");
  } catch (error) {
    if (error instanceof EmbedderError) return { status: "unavailable", error };
    throw error;
  }
  const cities = options.cities
    ? new Set(options.cities.map((c) => c.toLowerCase()))
    : undefined;
  const allow = cities
    ? (row: number) => {
        const article = base.chunks[row].article;
        return (
          base.articles.get(article)?.scope === "country" ||
          cities.has(article.toLowerCase())
        );
      }
    : undefined;
  const hits = searchIndex(base.index, query, {
    k: options.k ?? RETRIEVE_TOP_K,
    minScore: options.minScore ?? minSimilarityFor(embedder.id),
    allow,
  });
  if (!hits.length) return { status: "none" };
  return {
    status: "ok",
    hits: hits.map(({ row, score }) => {
      const chunk = base.chunks[row];
      return { chunk, score, url: articleUrl(chunk.article) };
    }),
  };
}
