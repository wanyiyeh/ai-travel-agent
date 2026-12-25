import { describe, expect, it } from "vitest";

import {
  assertIndexMatches,
  buildVectorIndex,
  decodeVectorIndex,
  encodeVectorIndex,
  indexFileName,
  IndexMismatchError,
} from "./vectorIndex";

const source = {
  kind: "knowledge" as const,
  country: "jp",
  version: "2026-12-25",
};
const index = () =>
  buildVectorIndex("hash-v1-2", source, [
    { id: "a", vector: Float32Array.from([1, 0]) },
    { id: "b", vector: Float32Array.from([0.6, 0.8]) },
  ]);

describe("vector index", () => {
  it("round-trips", () => {
    const decoded = decodeVectorIndex(encodeVectorIndex(index()));
    expect(decoded.ids).toEqual(["a", "b"]);
    expect([...decoded.matrix]).toEqual([...index().matrix]);
    expect(decoded.source).toEqual(source);
  });

  it("refuses vectors of different sizes", () => {
    expect(() =>
      buildVectorIndex("x", source, [
        { id: "a", vector: new Float32Array(2) },
        { id: "b", vector: new Float32Array(3) },
      ]),
    ).toThrow(/differ/);
  });

  it("refuses another embedder or file version", () => {
    expect(() =>
      assertIndexMatches(index(), { embedder: "voyage-m", source }),
    ).toThrow(IndexMismatchError);
    expect(() =>
      assertIndexMatches(index(), {
        embedder: "hash-v1-2",
        source: { ...source, version: "2027-01-01" },
      }),
    ).toThrow(IndexMismatchError);
    expect(() =>
      assertIndexMatches(index(), { embedder: "hash-v1-2", source }),
    ).not.toThrow();
  });

  it("names the file by source and embedder", () => {
    expect(indexFileName(source, "hash-v1-512")).toBe(
      "kb-jp-2026-12-25.hash-v1-512.vec.br",
    );
  });
});
