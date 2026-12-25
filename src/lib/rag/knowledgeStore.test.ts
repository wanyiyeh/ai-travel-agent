import { mkdtemp, mkdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeManifest, MANIFEST_FORMAT, type R2Store } from "../osm/r2";

import { hashEmbedder } from "./embed";
import {
  chunkDocument,
  encodeKnowledgeFile,
  KNOWLEDGE_FILE_FORMAT,
  knowledgeFileName,
  type KnowledgeFile,
} from "./knowledgeFile";
import {
  clearLoadedKnowledgeBases,
  knowledgeFileKey,
  knowledgeIndexKey,
  loadKnowledgeBase,
  localKnowledgeReader,
  r2KnowledgeReader,
  RAG_MANIFEST_KEY,
  type KnowledgeReader,
} from "./knowledgeStore";
import {
  buildVectorIndex,
  encodeVectorIndex,
  indexFileName,
} from "./vectorIndex";
import { WIKIVOYAGE_LICENSE } from "./wikivoyage";

const embedder = hashEmbedder();

const fileFor = (version: string): KnowledgeFile => ({
  format: KNOWLEDGE_FILE_FORMAT,
  country: "jp",
  version,
  source: "wikivoyage",
  license: WIKIVOYAGE_LICENSE,
  articles: [{ title: "Japan", scope: "country", revision: 1, timestamp: "t" }],
  chunks: [
    {
      id: "Japan#0",
      article: "Japan",
      section: ["Buy"],
      text: "Tipping is not customary in Japan.",
    },
  ],
});

async function filesFor(version: string, embedderId = embedder.id) {
  const file = fileFor(version);
  const vectors = await embedder.embed(
    file.chunks.map(chunkDocument),
    "document",
  );
  const index = buildVectorIndex(
    embedderId,
    { kind: "knowledge", country: "jp", version },
    file.chunks.map((c, i) => ({ id: c.id, vector: vectors[i] })),
  );
  return {
    knowledge: encodeKnowledgeFile(file),
    index: encodeVectorIndex(index),
  };
}

beforeEach(() => clearLoadedKnowledgeBases());

describe("localKnowledgeReader", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "rag-store-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  async function put(version: string) {
    const files = await filesFor(version);
    const source = { kind: "knowledge" as const, country: "jp", version };
    await mkdir(join(root, "knowledge"), { recursive: true });
    await mkdir(join(root, "index"), { recursive: true });
    await writeFile(
      join(root, "knowledge", knowledgeFileName("jp", version)),
      files.knowledge,
    );
    await writeFile(
      join(root, "index", indexFileName(source, embedder.id)),
      files.index,
    );
  }

  it("serves the newest version with its index", async () => {
    await put("2026-11-01");
    await put("2026-12-25");
    const base = await loadKnowledgeBase(
      "jp",
      embedder,
      localKnowledgeReader(root),
    );
    expect(base?.file.version).toBe("2026-12-25");
  });

  it("has nothing for a country without a file, even with no folder", async () => {
    await expect(
      localKnowledgeReader(join(root, "missing"))("kr", embedder.id),
    ).resolves.toBeUndefined();
  });

  it("says to build the index when it is missing", async () => {
    await put("2026-12-25");
    await expect(
      localKnowledgeReader(root)("jp", "other-embedder"),
    ).rejects.toThrow(/rag-build/);
  });
});

describe("r2KnowledgeReader", () => {
  const storeWith = (objects: Record<string, Buffer>): R2Store => ({
    get: async (key) => objects[key],
    put: async () => {},
  });

  it("reads the version rag/current.json serves", async () => {
    const files = await filesFor("2026-12-25");
    const store = storeWith({
      [RAG_MANIFEST_KEY]: encodeManifest({
        format: MANIFEST_FORMAT,
        countries: { jp: "2026-12-25" },
      }),
      [knowledgeFileKey("jp", "2026-12-25")]: files.knowledge,
      [knowledgeIndexKey("jp", "2026-12-25", embedder.id)]: files.index,
    });
    const base = await loadKnowledgeBase(
      "jp",
      embedder,
      r2KnowledgeReader(store),
    );
    expect(base?.chunks.map((c) => c.id)).toEqual(["Japan#0"]);
  });

  it("has nothing for a country the manifest doesn't serve", async () => {
    const store = storeWith({
      [RAG_MANIFEST_KEY]: encodeManifest({
        format: MANIFEST_FORMAT,
        countries: {},
      }),
    });
    await expect(
      r2KnowledgeReader(store)("jp", embedder.id),
    ).resolves.toBeUndefined();
  });

  it("fails when the served index is missing", async () => {
    const files = await filesFor("2026-12-25");
    const store = storeWith({
      [RAG_MANIFEST_KEY]: encodeManifest({
        format: MANIFEST_FORMAT,
        countries: { jp: "2026-12-25" },
      }),
      [knowledgeFileKey("jp", "2026-12-25")]: files.knowledge,
    });
    await expect(r2KnowledgeReader(store)("jp", embedder.id)).rejects.toThrow(
      /R2 has no/,
    );
  });
});

describe("loadKnowledgeBase", () => {
  it("reads a country once per embedder", async () => {
    const files = await filesFor("2026-12-25");
    const read = vi.fn<KnowledgeReader>(async () => files);
    await loadKnowledgeBase("jp", embedder, read);
    await loadKnowledgeBase("jp", embedder, read);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("refuses an index another embedder built, and tries again later", async () => {
    const wrong = await filesFor("2026-12-25", "other-embedder");
    const right = await filesFor("2026-12-25");
    const read = vi
      .fn<KnowledgeReader>()
      .mockResolvedValueOnce(wrong)
      .mockResolvedValueOnce(right);
    await expect(loadKnowledgeBase("jp", embedder, read)).rejects.toThrow();
    await expect(
      loadKnowledgeBase("jp", embedder, read),
    ).resolves.toBeDefined();
  });
});
