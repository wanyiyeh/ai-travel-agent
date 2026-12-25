import { describe, expect, it, vi } from "vitest";

import {
  embedderFromEnv,
  EmbedderError,
  hashEmbedder,
  hashTokens,
  LOCAL_BATCH_SIZE,
  localEmbedder,
  localModelCacheDir,
  voyageEmbedder,
  type FeatureExtractor,
} from "./embed";

const dot = (a: Float32Array, b: Float32Array) =>
  a.reduce((sum, v, i) => sum + v * b[i], 0);

describe("hashTokens", () => {
  it("splits Latin words and pairs CJK characters", () => {
    expect(hashTokens("JR Pass 東京駅")).toEqual([
      "jr",
      "pass",
      "東",
      "東京",
      "京",
      "京駅",
      "駅",
    ]);
  });
});

describe("hashEmbedder", () => {
  it("gives unit vectors that are the same every time", async () => {
    const e = hashEmbedder(64);
    const [a] = await e.embed(["tipping in Japan"], "query");
    const [b] = await e.embed(["tipping in Japan"], "document");
    expect(dot(a, a)).toBeCloseTo(1);
    expect([...a]).toEqual([...b]);
  });

  it("scores texts sharing words above unrelated ones", async () => {
    const e = hashEmbedder();
    const [q, near, far] = await e.embed(
      ["小費 文化", "日本 沒有 小費 文化", "seoul subway map"],
      "document",
    );
    expect(dot(q, near)).toBeGreaterThan(dot(q, far));
  });

  it("names its size in the id", () => {
    expect(hashEmbedder(128).id).toBe("hash-v1-128");
  });
});

describe("voyageEmbedder", () => {
  const reply = (vectors: number[][]) =>
    new Response(
      JSON.stringify({
        data: vectors.map((embedding, index) => ({ embedding, index })),
        usage: { total_tokens: 7 },
      }),
    );

  it("sends the kind, returns unit vectors in order and reports usage", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      reply([
        [3, 4],
        [0, 2],
      ]),
    );
    const onUsage = vi.fn();
    const e = voyageEmbedder({ apiKey: "k", model: "m", fetchImpl, onUsage });
    const out = await e.embed(["a", "b"], "query");
    expect([...out[0]]).toEqual([expect.closeTo(0.6), expect.closeTo(0.8)]);
    expect([...out[1]]).toEqual([0, 1]);
    const body = JSON.parse(String(fetchImpl.mock.calls[0][1]!.body));
    expect(body).toMatchObject({
      input: ["a", "b"],
      model: "m",
      input_type: "query",
    });
    expect(onUsage).toHaveBeenCalledWith(7);
    expect(e.dims).toBe(2);
  });

  it("turns a failed request into an EmbedderError", async () => {
    const e = voyageEmbedder({
      apiKey: "k",
      model: "m",
      fetchImpl: async () => new Response("no", { status: 429 }),
    });
    await expect(e.embed(["a"], "query")).rejects.toBeInstanceOf(EmbedderError);
  });

  it("refuses a reply with the wrong number of vectors", async () => {
    const e = voyageEmbedder({
      apiKey: "k",
      model: "m",
      fetchImpl: async () => reply([[1]]),
    });
    await expect(e.embed(["a", "b"], "query")).rejects.toBeInstanceOf(
      EmbedderError,
    );
  });
});

describe("localEmbedder", () => {
  /** A fake model: each text's vector counts its characters and its "query: " prefix. */
  const fakeModel = () => {
    const seen: string[][] = [];
    const extract: FeatureExtractor = async (texts) => {
      seen.push(texts);
      return {
        tolist: () =>
          texts.map((t) => [t.length, t.startsWith("query: ") ? 1 : 0, 1]),
      };
    };
    return { seen, load: vi.fn(async () => extract) };
  };

  it("prefixes e5 queries and passages, in batches, with unit vectors", async () => {
    const { seen, load } = fakeModel();
    const embedder = localEmbedder({ load });
    const texts = Array.from(
      { length: LOCAL_BATCH_SIZE + 1 },
      (_, i) => `t${i}`,
    );
    const vectors = await embedder.embed(texts, "document");
    expect(seen.map((b) => b.length)).toEqual([LOCAL_BATCH_SIZE, 1]);
    expect(seen[0][0]).toBe("passage: t0");
    expect(vectors).toHaveLength(texts.length);
    expect(dot(vectors[0], vectors[0])).toBeCloseTo(1);
    expect(embedder.dims).toBe(3);

    await embedder.embed(["q"], "query");
    expect(seen.at(-1)).toEqual(["query: q"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("names the model and precision in its id", () => {
    expect(localEmbedder({ model: "Org/some-e5", dtype: "fp32" }).id).toBe(
      "local-Org_some-e5-fp32",
    );
  });

  it("throws EmbedderError when the model won't load, and tries again next time", async () => {
    const { load } = fakeModel();
    const failing = vi.fn(load).mockRejectedValueOnce(new Error("no model"));
    const embedder = localEmbedder({ load: failing });
    await expect(embedder.embed(["a"], "query")).rejects.toThrow(EmbedderError);
    await expect(embedder.embed(["a"], "query")).resolves.toHaveLength(1);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});

describe("embedderFromEnv", () => {
  it("is the free one under MOCK_AI or when unset", () => {
    expect(
      embedderFromEnv({ MOCK_AI: "1", RAG_EMBEDDER: "voyage" }).id,
    ).toMatch(/^hash/);
    expect(embedderFromEnv({}).id).toMatch(/^hash/);
  });

  it("needs a key and a model for Voyage", () => {
    expect(() => embedderFromEnv({ RAG_EMBEDDER: "voyage" })).toThrow(
      EmbedderError,
    );
    expect(
      embedderFromEnv({
        RAG_EMBEDDER: "voyage",
        VOYAGE_API_KEY: "k",
        VOYAGE_MODEL: "m",
      }).id,
    ).toBe("voyage-m");
  });

  it("builds the local model without loading it", () => {
    expect(embedderFromEnv({ RAG_EMBEDDER: "local" }).id).toBe(
      "local-Xenova_multilingual-e5-small-q8",
    );
  });

  it("keeps the model in /tmp on Vercel unless told where", () => {
    expect(localModelCacheDir({ VERCEL: "1" })).toMatch(/rag-models$/);
    expect(localModelCacheDir({ VERCEL: "1", RAG_MODEL_CACHE_DIR: "/m" })).toBe(
      "/m",
    );
    expect(localModelCacheDir({})).toBeUndefined();
  });

  it("refuses an unknown embedder", () => {
    expect(() => embedderFromEnv({ RAG_EMBEDDER: "other" })).toThrow(/Unknown/);
  });
});
