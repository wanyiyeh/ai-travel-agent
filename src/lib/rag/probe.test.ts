import { beforeEach, describe, expect, it } from "vitest";

import { EmbedderError, hashEmbedder, type Embedder } from "./embed";
import {
  chunkDocument,
  encodeKnowledgeFile,
  KNOWLEDGE_FILE_FORMAT,
  WIKIVOYAGE_LICENSE,
  type KnowledgeFile,
} from "./knowledgeFile";
import {
  clearLoadedKnowledgeBases,
  type KnowledgeReader,
} from "./knowledgeStore";
import { mayProbe, probeRag, resetProbe } from "./probe";
import { buildVectorIndex, encodeVectorIndex } from "./vectorIndex";

const file: KnowledgeFile = {
  format: KNOWLEDGE_FILE_FORMAT,
  country: "jp",
  version: "2026-12-25",
  source: "wikivoyage",
  license: WIKIVOYAGE_LICENSE,
  articles: [{ title: "Japan", scope: "country", revision: 1, timestamp: "t" }],
  chunks: [
    {
      id: "Japan#0",
      article: "Japan",
      section: ["Buy"],
      text: "Tipping is not customary in Japan restaurants.",
    },
  ],
};

async function readerFor(embedder: Embedder): Promise<KnowledgeReader> {
  const vectors = await embedder.embed(
    file.chunks.map(chunkDocument),
    "document",
  );
  const index = buildVectorIndex(
    embedder.id,
    { kind: "knowledge", country: "jp", version: file.version },
    file.chunks.map((c, i) => ({ id: c.id, vector: vectors[i] })),
  );
  return async () => ({
    knowledge: encodeKnowledgeFile(file),
    index: encodeVectorIndex(index),
  });
}

beforeEach(() => {
  clearLoadedKnowledgeBases();
  resetProbe();
});

describe("probeRag", () => {
  it("times each step and lists the hits", async () => {
    const embedder = hashEmbedder();
    const report = await probeRag({
      embedder,
      country: "jp",
      question: "Tipping in Japan restaurants",
      read: await readerFor(embedder),
    });
    expect(report.status).toBe("ok");
    expect(report.hits[0].id).toBe("Japan#0");
    expect(report.warmInstance).toBe(false);
    expect(report.memoryMb.rss).toBeGreaterThan(0);

    const again = await probeRag({
      embedder,
      country: "jp",
      question: "Tipping",
      read: await readerFor(embedder),
    });
    expect(again.warmInstance).toBe(true);
    expect(again.coldStart).toEqual(report.coldStart);
    expect(report.coldStart?.ms).toBe(report.ms.firstEmbed);
  });

  it("says when the country has no knowledge base", async () => {
    const report = await probeRag({
      embedder: hashEmbedder(),
      country: "kr",
      question: "q",
      read: async () => undefined,
    });
    expect(report.status).toBe("no-knowledge");
  });

  it("reports a model that fails with its cause", async () => {
    const failing: Embedder = {
      id: "broken",
      dims: 3,
      embed: async () => {
        throw new EmbedderError("Local model failed", {
          cause: new Error("no such file"),
        });
      },
    };
    const report = await probeRag({
      embedder: failing,
      country: "kr",
      question: "q",
      read: async () => undefined,
    });
    expect(report.status).toBe("unavailable");
    expect(report.error).toBe("Local model failed: no such file");
  });
});

describe("mayProbe", () => {
  it("lets admins in anywhere and anyone in on Preview only", () => {
    expect(mayProbe(true, "production")).toBe(true);
    expect(mayProbe(false, "preview")).toBe(true);
    expect(mayProbe(false, "production")).toBe(false);
    expect(mayProbe(false, undefined)).toBe(false);
  });
});
