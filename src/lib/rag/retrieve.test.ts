import { describe, expect, it } from "vitest";

import { EmbedderError, hashEmbedder, type Embedder } from "./embed";
import {
  KNOWLEDGE_FILE_FORMAT,
  chunkDocument,
  type KnowledgeFile,
} from "./knowledgeFile";
import { WIKIVOYAGE_LICENSE } from "./wikivoyage";
import {
  DEFAULT_MIN_SIMILARITY,
  knowledgeBase,
  minSimilarityFor,
  retrieveKnowledge,
  searchIndex,
} from "./retrieve";
import { buildVectorIndex } from "./vectorIndex";

const file: KnowledgeFile = {
  format: KNOWLEDGE_FILE_FORMAT,
  country: "jp",
  version: "2026-12-25",
  source: "wikivoyage",
  license: WIKIVOYAGE_LICENSE,
  articles: [
    { title: "Japan", scope: "country", revision: 1, timestamp: "t" },
    { title: "Kyoto", scope: "city", revision: 2, timestamp: "t" },
    { title: "Osaka", scope: "city", revision: 3, timestamp: "t" },
  ],
  chunks: [
    {
      id: "Japan#0",
      article: "Japan",
      section: ["Buy"],
      text: "Tipping is not customary in Japan restaurants.",
    },
    {
      id: "Kyoto#0",
      article: "Kyoto",
      section: ["Get around"],
      text: "Kyoto buses and the Kyoto subway day pass.",
    },
    {
      id: "Osaka#0",
      article: "Osaka",
      section: ["Get around"],
      text: "Osaka subway day pass and the Osaka loop line.",
    },
  ],
};

async function base(embedder: Embedder = hashEmbedder()) {
  const vectors = await embedder.embed(
    file.chunks.map(chunkDocument),
    "document",
  );
  const index = buildVectorIndex(
    embedder.id,
    { kind: "knowledge", country: "jp", version: file.version },
    file.chunks.map((c, i) => ({ id: c.id, vector: vectors[i] })),
  );
  return knowledgeBase(file, index, embedder.id);
}

describe("searchIndex", () => {
  const index = buildVectorIndex(
    "x",
    { kind: "knowledge", country: "jp", version: "v" },
    [
      { id: "a", vector: Float32Array.from([1, 0]) },
      { id: "b", vector: Float32Array.from([0.8, 0.6]) },
      { id: "c", vector: Float32Array.from([0, 1]) },
    ],
  );
  const q = Float32Array.from([1, 0]);

  it("returns the best k, best first", () => {
    expect(searchIndex(index, q, { k: 2 }).map((h) => h.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("leaves out rows under the threshold or not allowed", () => {
    expect(searchIndex(index, q, { minScore: 0.5 }).map((h) => h.id)).toEqual([
      "a",
      "b",
    ]);
    expect(
      searchIndex(index, q, { allow: (row) => row !== 0 }).map((h) => h.id),
    ).toEqual(["b", "c"]);
  });

  it("refuses a query of another size", () => {
    expect(() => searchIndex(index, new Float32Array(3))).toThrow(/dims/);
  });
});

describe("retrieveKnowledge", () => {
  it("finds the matching piece with its source link", async () => {
    const r = await retrieveKnowledge(
      await base(),
      hashEmbedder(),
      "Kyoto subway pass",
      {
        minScore: 0,
      },
    );
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.hits[0].chunk.id).toBe("Kyoto#0");
    expect(r.hits[0].url).toBe("https://en.wikivoyage.org/wiki/Kyoto");
  });

  it("searches only the trip's cities and the country", async () => {
    const r = await retrieveKnowledge(
      await base(),
      hashEmbedder(),
      "subway day pass",
      {
        cities: ["osaka"],
        minScore: 0,
      },
    );
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.hits.map((h) => h.chunk.article).sort()).toEqual([
      "Japan",
      "Osaka",
    ]);
  });

  it("says none when nothing is close enough", async () => {
    const r = await retrieveKnowledge(
      await base(),
      hashEmbedder(),
      "zzz qqq",
      {},
    );
    expect(r).toEqual({ status: "none" });
  });

  it("says unavailable when the embedder fails", async () => {
    const real = hashEmbedder();
    const failing: Embedder = {
      id: real.id,
      dims: real.dims,
      embed: async () => {
        throw new EmbedderError("down");
      },
    };
    const r = await retrieveKnowledge(await base(), failing, "tipping");
    expect(r.status).toBe("unavailable");
  });

  it("refuses an index built by another embedder", async () => {
    const b = await base();
    expect(() => knowledgeBase(file, b.index, "voyage-m")).toThrow(/built by/);
  });
});

describe("minSimilarityFor", () => {
  it("is strict for an embedder without its own threshold", () => {
    expect(minSimilarityFor("voyage-new")).toBe(DEFAULT_MIN_SIMILARITY);
    expect(minSimilarityFor("local-Xenova_multilingual-e5-small-q8")).toBe(
      0.78,
    );
    expect(minSimilarityFor("hash-v1-512")).toBeLessThan(
      DEFAULT_MIN_SIMILARITY,
    );
  });
});
