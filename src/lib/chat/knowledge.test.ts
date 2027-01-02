import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { hashEmbedder } from "@/lib/rag/embed";
import {
  chunkDocument,
  encodeKnowledgeFile,
  KNOWLEDGE_FILE_FORMAT,
  knowledgeFileName,
  withChunkIds,
  type KnowledgeFile,
} from "@/lib/rag/knowledgeFile";
import { clearLoadedKnowledgeBases } from "@/lib/rag/knowledgeStore";
import {
  buildVectorIndex,
  encodeVectorIndex,
  indexFileName,
} from "@/lib/rag/vectorIndex";
import { WIKIVOYAGE_LICENSE } from "@/lib/rag/wikivoyage";

// Real files in a temporary folder and the free hashing embedder; only the
// place files are stood in for.
const loadPlaceFiles = vi.fn();
vi.mock("@/lib/osm/placeFileStore", () => ({
  loadPlaceFiles: (...args: unknown[]) => loadPlaceFiles(...args),
}));

const {
  cityArticles,
  citedSources,
  clearTripKnowledge,
  findTripKnowledge,
  knowledgeCountries,
  warmTripKnowledge,
} = await import("@/lib/chat/knowledge");

const VERSION = "2026-12-25";
const flights = (arrivalCity: string, returnDepartureCity = arrivalCity) => ({
  flightInfo: { arrivalCity, returnDepartureCity },
});
const trip = (city: string, config: unknown = flights("NRT")) => ({
  config,
  days: [{ id: "d1", waypointCity: city, stops: [] }],
});

const article = (title: string, scope: "country" | "city") => ({
  title,
  scope,
  revision: 1,
  timestamp: "t",
});
const japan: KnowledgeFile = {
  format: KNOWLEDGE_FILE_FORMAT,
  country: "jp",
  version: VERSION,
  source: "wikivoyage",
  license: WIKIVOYAGE_LICENSE,
  articles: [
    article("Japan", "country"),
    article("Tokyo", "city"),
    article("Kamakura", "city"),
  ],
  chunks: withChunkIds([
    { article: "Japan", section: ["Buy"], text: "tipping is not customary" },
    { article: "Tokyo", section: ["Get around"], text: "subway pass tokyo" },
    { article: "Kamakura", section: ["Get around"], text: "enoden tram pass" },
  ]),
};

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "chat-knowledge-"));
  await mkdir(join(root, "knowledge"));
  await mkdir(join(root, "index"));
  const embedder = hashEmbedder();
  const vectors = await embedder.embed(
    japan.chunks.map(chunkDocument),
    "document",
  );
  const source = {
    kind: "knowledge" as const,
    country: "jp",
    version: VERSION,
  };
  await writeFile(
    join(root, "knowledge", knowledgeFileName("jp", VERSION)),
    encodeKnowledgeFile(japan),
  );
  await writeFile(
    join(root, "index", indexFileName(source, embedder.id)),
    encodeVectorIndex(
      buildVectorIndex(
        embedder.id,
        source,
        japan.chunks.map((c, i) => ({ id: c.id, vector: vectors[i] })),
      ),
    ),
  );
});
afterAll(() => rm(root, { recursive: true, force: true }));

beforeEach(() => {
  clearTripKnowledge();
  clearLoadedKnowledgeBases();
  vi.stubEnv("RAG_CACHE_DIR", root);
  // A developer's R2 keys in .env would send the reads there.
  vi.stubEnv("R2_ACCOUNT_ID", "");
  loadPlaceFiles.mockReset().mockResolvedValue([
    {
      cities: [
        {
          id: "n1",
          place: "city",
          name: "鎌倉市",
          zh: "鎌倉市",
          en: "Kamakura",
          lat: 35.3,
          lng: 139.5,
        },
      ],
    },
  ]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const articlesFor = async (question: string, city: string) => {
  const found = await findTripKnowledge(question, trip(city));
  return found.status === "ok"
    ? found.passages.map((p) => p.chunk.article)
    : found.status;
};

describe("knowledgeCountries", () => {
  it("keeps only countries with articles, each once", () => {
    expect(knowledgeCountries(flights("NRT", "KIX"))).toEqual(["jp"]);
    expect(knowledgeCountries(flights("NRT", "ICN"))).toEqual(["jp", "kr"]);
    expect(knowledgeCountries(flights("BKK"))).toEqual(["th"]);
    expect(knowledgeCountries(flights("NRT", "BKK"))).toEqual(["jp", "th"]);
    expect(knowledgeCountries(flights("SIN", "KUL"))).toEqual(["sg", "my"]);
    expect(knowledgeCountries(flights("HAN", "SGN"))).toEqual(["vn"]);
    expect(knowledgeCountries(flights("HKG", "MFM"))).toEqual(["hk", "mo"]);
    expect(knowledgeCountries(flights("CDG", "NRT"))).toEqual(["jp"]);
    expect(knowledgeCountries(flights("CDG"))).toEqual([]);
    expect(knowledgeCountries(null)).toEqual([]);
  });
});

describe("findTripKnowledge", () => {
  it("doesn't wait for a load in progress", async () => {
    const warming = warmTripKnowledge(flights("NRT"));
    expect(await findTripKnowledge("tipping", trip("東京"))).toEqual({
      status: "warming",
    });
    await warming;
    expect(await articlesFor("tipping customary", "東京")).toContain("Japan");
  });

  it("searches the country and the trip's own cities", async () => {
    await warmTripKnowledge(flights("NRT"));
    // 東京 through the airport table, 鎌倉 through the place file.
    expect(await articlesFor("subway pass tokyo", "東京")).toEqual(["Tokyo"]);
    expect(await articlesFor("enoden tram pass", "鎌倉")).toEqual(["Kamakura"]);
    expect(await articlesFor("enoden tram", "東京")).toBe("none");
  });

  it("answers from the country's article when the place file is missing", async () => {
    loadPlaceFiles.mockResolvedValue(undefined);
    await warmTripKnowledge(flights("NRT"));
    expect(await articlesFor("tipping customary", "鎌倉")).toEqual(["Japan"]);
  });

  it("is unsupported for a country without articles", async () => {
    expect(
      await findTripKnowledge("tipping", trip("巴黎", flights("CDG"))),
    ).toEqual({ status: "unsupported" });
  });

  // PLAN-021: a domestic trip's country is known, but has no articles yet.
  it("is unsupported for a domestic trip", async () => {
    const domestic = flights("TW-TNN");
    await warmTripKnowledge(domestic);
    expect(await findTripKnowledge("tipping", trip("台南", domestic))).toEqual({
      status: "unsupported",
    });
  });

  it("is unavailable after a failed load, and loads again the next time", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("RAG_EMBEDDER", "nonsense");
    await warmTripKnowledge(flights("NRT"));
    expect(warn).toHaveBeenCalled();
    expect(await articlesFor("tipping customary", "東京")).toBe("unavailable");
    vi.stubEnv("RAG_EMBEDDER", "hash");
    await warmTripKnowledge(flights("NRT"));
    expect(await articlesFor("tipping customary", "東京")).toContain("Japan");
  });
});

describe("cityArticles", () => {
  it("finds an article titled otherwise than the place file's city", () => {
    const city = (en: string, zh?: string) => ({
      id: en,
      place: "city" as const,
      name: en,
      en,
      zh,
      lat: 14,
      lng: 100,
    });
    const titles = ["Thailand", "Ayutthaya", "Krabi Town"];
    const thailand = {
      base: {
        file: { ...japan, country: "th" },
        articles: new Map(titles.map((t) => [t, article(t, "city")])),
      },
      cities: [city("Phra Nakhon Si Ayutthaya", "大城"), city("Krabi")],
    } as unknown as Parameters<typeof cityArticles>[1];
    expect(cityArticles(["大城", "喀比", "清邁"], thailand)).toEqual([
      "Ayutthaya",
      "Krabi Town",
    ]);
  });

  it("finds an article for a city with only its own Latin name", () => {
    const malaysia = {
      base: {
        file: { ...japan, country: "my" },
        articles: new Map([
          ["Cameron Highlands", article("Cameron Highlands", "city")],
        ]),
      },
      cities: [
        { id: "n1", place: "town", name: "Tanah Rata", lat: 4.47, lng: 101.38 },
      ],
    } as unknown as Parameters<typeof cityArticles>[1];
    expect(cityArticles(["金馬崙高原"], malaysia)).toEqual([
      "Cameron Highlands",
    ]);
  });
});

describe("citedSources", () => {
  it("lists each article once with the headings cited", () => {
    const passages = [
      ["Japan", ["Buy", "Tipping"]],
      ["Tokyo", []],
      ["Japan", ["Eat"]],
      ["Japan", ["Buy"]],
    ].map(([title, section], i) => ({
      chunk: {
        id: String(i),
        article: title as string,
        section: section as string[],
        text: "t",
      },
      version: VERSION,
    }));
    expect(citedSources(passages, [3, 2, 1, 4, 0, 5])).toEqual([
      { article: "Japan", sections: ["Eat", "Buy"], version: VERSION },
      { article: "Tokyo", sections: [], version: VERSION },
    ]);
  });
});
