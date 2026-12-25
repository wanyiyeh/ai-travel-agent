// PLAN-014 (#546): scoring a retriever against the hand-labelled question
// sets in scripts/rag-eval/. Pure, so the numbers in the ADR can be checked.
// A BM25 baseline lives here too: retrieval without vectors, the option the
// embedders have to beat to be worth an API or a model.

import { hashTokens } from "./embed";

/** Share of a question's labels found in the first k results. */
export function recallAtK<T>(
  results: readonly T[],
  labels: readonly ((result: T) => boolean)[],
  k: number,
): number {
  if (!labels.length) return 0;
  const top = results.slice(0, k);
  return labels.filter((matches) => top.some(matches)).length / labels.length;
}

/** 1 / rank of the first relevant result, 0 when none is in the list. */
export function reciprocalRank(relevant: readonly boolean[]): number {
  const at = relevant.indexOf(true);
  return at === -1 ? 0 : 1 / (at + 1);
}

/** Share of the first k results that are relevant; a short list counts its gaps as misses. */
export function precisionAtK(relevant: readonly boolean[], k: number): number {
  return relevant.slice(0, k).filter(Boolean).length / k;
}

export function mean(values: readonly number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

/** Usual BM25 settings: term frequency saturation and length normalisation. */
const BM25_K1 = 1.2;
const BM25_B = 0.75;

export interface Bm25Index {
  docs: Map<string, number>[];
  lengths: number[];
  avgLength: number;
  docFreq: Map<string, number>;
}

/** Same tokens as the hashing embedder: words, and CJK characters and pairs. */
export function buildBm25(documents: readonly string[]): Bm25Index {
  const docs = documents.map((d) => {
    const tf = new Map<string, number>();
    for (const t of hashTokens(d)) tf.set(t, (tf.get(t) ?? 0) + 1);
    return tf;
  });
  const lengths = docs.map((tf) => [...tf.values()].reduce((a, b) => a + b, 0));
  const docFreq = new Map<string, number>();
  for (const tf of docs)
    for (const t of tf.keys()) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
  return {
    docs,
    lengths,
    avgLength: mean(lengths) || 1,
    docFreq,
  };
}

/** Document rows, best first; documents sharing no term are left out. */
export function searchBm25(
  index: Bm25Index,
  query: string,
  k: number,
  allow?: (row: number) => boolean,
): { row: number; score: number }[] {
  const n = index.docs.length;
  const terms = [...new Set(hashTokens(query))];
  const scored: { row: number; score: number }[] = [];
  index.docs.forEach((tf, row) => {
    if (allow && !allow(row)) return;
    let score = 0;
    for (const t of terms) {
      const f = tf.get(t);
      if (!f) continue;
      const df = index.docFreq.get(t) ?? 0;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      const norm = 1 - BM25_B + (BM25_B * index.lengths[row]) / index.avgLength;
      score += (idf * f * (BM25_K1 + 1)) / (f + BM25_K1 * norm);
    }
    if (score > 0) scored.push({ row, score });
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, k);
}
