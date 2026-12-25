import { describe, expect, it } from "vitest";

import {
  bestThreshold,
  buildBm25,
  mean,
  precisionAtK,
  recallAtK,
  reciprocalRank,
  searchBm25,
} from "./evalMetrics";

describe("metrics", () => {
  it("recall counts the labels found in the first k", () => {
    const results = ["a", "b", "c"];
    const labels = [
      (r: string) => r === "a",
      (r: string) => r === "c",
      (r: string) => r === "z",
    ];
    expect(recallAtK(results, labels, 2)).toBeCloseTo(1 / 3);
    expect(recallAtK(results, labels, 3)).toBeCloseTo(2 / 3);
    expect(recallAtK(results, [], 3)).toBe(0);
  });

  it("reciprocal rank is one over the first relevant position", () => {
    expect(reciprocalRank([false, true, true])).toBe(0.5);
    expect(reciprocalRank([false, false])).toBe(0);
  });

  it("precision counts a short list's gaps as misses", () => {
    expect(precisionAtK([true, false, true], 5)).toBeCloseTo(0.4);
  });

  it("mean of nothing is 0", () => {
    expect(mean([])).toBe(0);
    expect(mean([1, 2])).toBe(1.5);
  });
});

describe("BM25", () => {
  const index = buildBm25([
    "Tipping is not customary in Japan",
    "Kyoto bus day pass",
    "京都 公車 一日券",
  ]);

  it("ranks the document sharing the rare terms first", () => {
    expect(searchBm25(index, "bus pass", 3)[0].row).toBe(1);
    expect(searchBm25(index, "京都一日券", 3)[0].row).toBe(2);
  });

  it("leaves out documents sharing no term and rows not allowed", () => {
    expect(searchBm25(index, "tipping", 3).map((h) => h.row)).toEqual([0]);
    expect(searchBm25(index, "tipping", 3, (row) => row !== 0)).toEqual([]);
  });
});

describe("bestThreshold", () => {
  it("cuts halfway between the classes when they separate", () => {
    const choice = bestThreshold([0.8, 0.9], [0.5, 0.6]);
    expect(choice?.threshold).toBeCloseTo(0.7);
    expect(choice).toMatchObject({ correct: 4, total: 4 });
  });

  it("keeps the lower cut when two are equally right", () => {
    // 0.55 or 0.75 both get three of four right; the lower keeps 0.6's answer.
    const choice = bestThreshold([0.6, 0.9], [0.5, 0.7]);
    expect(choice?.threshold).toBeCloseTo(0.55);
    expect(choice?.correct).toBe(3);
  });

  it("has nothing to say without both kinds of question", () => {
    expect(bestThreshold([0.8], [])).toBeUndefined();
  });
});
