import { describe, expect, it } from "vitest";

import {
  CHUNK_MAX_CHARS,
  chunkArticle,
  chunkDocument,
  decodeKnowledgeFile,
  encodeKnowledgeFile,
  KNOWLEDGE_FILE_FORMAT,
  knowledgeFileName,
  withChunkIds,
  type KnowledgeFile,
} from "./knowledgeFile";
import { articleUrl, WIKIVOYAGE_LICENSE } from "./wikivoyage";

const long = (word: string, n: number) =>
  Array.from({ length: n }, () => word).join(" ");

const sample = (): KnowledgeFile => ({
  format: KNOWLEDGE_FILE_FORMAT,
  country: "jp",
  version: "2026-12-25",
  source: "wikivoyage",
  license: WIKIVOYAGE_LICENSE,
  articles: [
    {
      title: "Japan",
      scope: "country",
      revision: 1,
      timestamp: "2026-12-01T00:00:00Z",
    },
  ],
  chunks: [
    {
      id: "Japan#0",
      article: "Japan",
      section: ["Buy", "Tipping"],
      text: long("tip", 30),
    },
  ],
});

describe("chunkArticle", () => {
  it("keeps only the knowledge sections", () => {
    const chunks = chunkArticle("Japan", [
      { path: ["Respect"], text: long("bow", 30) },
      { path: ["See"], text: long("temple", 30) },
    ]);
    expect(chunks.map((c) => c.section)).toEqual([["Respect"]]);
  });

  it("keeps See and Do only in a country article", () => {
    const sections = [
      { path: ["See"], text: long("shrine", 30) },
      { path: ["Do", "Hot springs"], text: long("onsen", 30) },
    ];
    expect(
      chunkArticle("Japan", sections, "country").map((c) => c.section[0]),
    ).toEqual(["See", "Do"]);
    expect(chunkArticle("Kyoto", sections, "city")).toEqual([]);
  });

  it("drops pieces too short to answer from", () => {
    expect(chunkArticle("Japan", [{ path: ["Cope"], text: "Short." }])).toEqual(
      [],
    );
  });

  it("splits a long section between paragraphs, each piece within the limit", () => {
    const paragraph = long("word", 100);
    const text = Array.from({ length: 6 }, () => paragraph).join("\n\n");
    const chunks = chunkArticle("Japan", [{ path: ["Get around"], text }]);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks)
      expect(c.text.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS);
    expect(chunks.map((c) => c.text).join("\n\n")).toBe(text);
  });

  it("splits a single over-long paragraph between sentences", () => {
    const text = Array.from(
      { length: 60 },
      (_, i) => `Sentence number ${i} is here.`,
    ).join(" ");
    const chunks = chunkArticle("Japan", [{ path: ["Understand"], text }]);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks)
      expect(c.text.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS);
  });
});

describe("withChunkIds", () => {
  it("numbers pieces per article", () => {
    const ids = withChunkIds([
      { article: "Japan", section: [], text: "a" },
      { article: "Tokyo", section: [], text: "b" },
      { article: "Japan", section: [], text: "c" },
    ]).map((c) => c.id);
    expect(ids).toEqual(["Japan#0", "Tokyo#0", "Japan#1"]);
  });
});

describe("knowledge file", () => {
  it("round-trips", () => {
    const file = sample();
    expect(decodeKnowledgeFile(encodeKnowledgeFile(file))).toEqual(file);
  });

  it("refuses a chunk of an article it doesn't list", () => {
    const file = sample();
    file.chunks[0].article = "Tokyo";
    expect(() => encodeKnowledgeFile(file)).toThrow(/missing article/);
  });

  it("refuses duplicate chunk ids", () => {
    const file = sample();
    file.chunks.push({ ...file.chunks[0] });
    expect(() => encodeKnowledgeFile(file)).toThrow(/Duplicate/);
  });

  it("names files and links articles", () => {
    expect(knowledgeFileName("kr", "2026-12-25")).toBe(
      "kb-kr-2026-12-25.json.br",
    );
    expect(articleUrl("South Korea")).toBe(
      "https://en.wikivoyage.org/wiki/South_Korea",
    );
  });

  it("puts the source path before the text for embedding", () => {
    expect(chunkDocument(sample().chunks[0]).split("\n")[0]).toBe(
      "Japan > Buy > Tipping",
    );
  });
});
