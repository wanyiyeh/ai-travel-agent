import { describe, expect, it } from "vitest";

import type {
  ImportedCity,
  ImportedPlace,
  PlaceCategory,
} from "./importFeatures";
import {
  decodePlaceFile,
  encodePlaceFile,
  harmonizeChainNames,
  isAllowedReligion,
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  placeFileName,
  placeFileVersion,
  toPackagedCity,
  toPackagedPlace,
  type PackagedPlace,
  type PlaceFile,
  withAllowedWorship,
  withoutRedundantBoundaries,
} from "./placeFile";

const place = (
  over: Partial<ImportedPlace & { sitelinks: number }> = {},
): ImportedPlace & { sitelinks: number } => ({
  id: "r5501517",
  lat: 37.579887654,
  lng: 126.976812345,
  names: { name: "경복궁", "name:en": "Gyeongbokgung" },
  kind: { tourism: "attraction" },
  tags: { wikidata: "Q485181" },
  categories: ["sights"],
  sitelinks: 60,
  ...over,
});

const city = (over: Partial<ImportedCity> = {}): ImportedCity => ({
  id: "n2297418",
  place: "city",
  lat: 37.5666791,
  lng: 126.9782914,
  names: { name: "서울", "name:zh-Hant": "首爾", "name:en": "Seoul" },
  population: "9,586,195",
  ...over,
});

const file = (over: Partial<PlaceFile> = {}): PlaceFile => ({
  format: PLACE_FILE_FORMAT,
  country: "kr",
  version: "2026-12-17",
  extractTimestamp: "2026-12-17T21:20:51Z",
  attribution: OSM_ATTRIBUTION,
  places: [toPackagedPlace(place(), new Map(), "kr")],
  cities: [toPackagedCity(city(), "kr")!],
  ...over,
});

describe("placeFileVersion / placeFileName", () => {
  it("names the file after the country and the extract date", () => {
    const version = placeFileVersion("2026-12-17T21:20:51Z");
    expect(version).toBe("2026-12-17");
    expect(placeFileName("jp", version)).toBe("jp-2026-12-17.json.br");
  });

  it("marks a draft so it can't replace a real file", () => {
    expect(placeFileName("jp", "2026-12-17", { draft: true })).toBe(
      "jp-2026-12-17-draft.json.br",
    );
  });

  it("rejects something that is not a timestamp", () => {
    expect(() => placeFileVersion("")).toThrow();
  });
});

describe("toPackagedPlace", () => {
  it("keeps the fields the app reads and rounds coordinates to 5 decimals", () => {
    expect(toPackagedPlace(place(), new Map(), "kr")).toEqual({
      id: "r5501517",
      name: "경복궁",
      en: "Gyeongbokgung",
      lat: 37.57989,
      lng: 126.97681,
      categories: ["sights"],
      kind: { tourism: "attraction" },
      sitelinks: 60,
      tags: { wikidata: "Q485181" },
    });
  });

  it("uses the translation by OSM id", () => {
    const out = toPackagedPlace(
      place(),
      new Map([["r5501517", "景福宮"]]),
      "kr",
    );
    expect(out.zh).toBe("景福宮");
  });

  it("prefers OSM's own Traditional name over a translation", () => {
    const out = toPackagedPlace(
      place({ names: { name: "경복궁", "name:zh-TW": "景福宮" } }),
      new Map([["r5501517", "景福宮殿"]]),
      "kr",
    );
    expect(out.zh).toBe("景福宮");
  });

  it("converts a Traditional tag written in Simplified (#609)", () => {
    const out = toPackagedPlace(
      place({ names: { name: "ชาฉุยฟง", "name:zh-Hant": "翠峰茶园" } }),
      new Map(),
      "kr",
    );
    expect(out.zh).toBe("翠峰茶園");
  });

  it("falls back to the local Chinese name in Hong Kong, after a correction", () => {
    const market = place({
      id: "w1",
      names: { name: "大成街街市 Market", "name:zh": "啟德花園3座" },
    });
    expect(toPackagedPlace(market, new Map(), "hk").zh).toBe("啟德花園3座");
    expect(
      toPackagedPlace(market, new Map([["w1", "大成街街市"]]), "hk").zh,
    ).toBe("大成街街市");
    expect(toPackagedPlace(market, new Map(), "kr")).not.toHaveProperty("zh");
  });

  it("adds 站 to a Hong Kong station, also to OSM's own Traditional name", () => {
    const station = place({
      names: { name: "沙田 Sha Tin", "name:zh-Hant": "沙田" },
      kind: { railway: "station" },
      categories: ["stations"],
    });
    expect(toPackagedPlace(station, new Map(), "hk").zh).toBe("沙田站");
  });

  it("leaves out empty optional fields", () => {
    const out = toPackagedPlace(
      place({ names: { name: "작은 카페" }, tags: {}, sitelinks: 0 }),
      new Map(),
      "kr",
    );
    expect(out).not.toHaveProperty("zh");
    expect(out).not.toHaveProperty("en");
    expect(out).not.toHaveProperty("sitelinks");
    expect(out).not.toHaveProperty("tags");
  });
});

describe("harmonizeChainNames", () => {
  // Story: 淡水老街 is mapped as 中正路, a name many streets share (#773).
  it("leaves a name corrected by hand alone", () => {
    const street = (id: string, zh: string) => ({
      ...place(),
      id,
      name: "中正路",
      zh,
      kind: { tourism: "attraction" },
      tags: {},
    });
    const places = [
      street("w532856497", "淡水老街"),
      street("w1", "中正路"),
      street("w2", "中正路"),
    ];
    expect(harmonizeChainNames(places).places).toEqual(places);
  });

  const branch = (
    id: string,
    zh?: string,
    name = "大阪王将",
  ): PackagedPlace => ({
    id,
    name,
    ...(zh ? { zh } : {}),
    lat: 34.7,
    lng: 135.5,
    categories: ["restaurants"],
    kind: { amenity: "restaurant" },
  });

  it("gives the few branches with another Chinese name the one most share", () => {
    const { places, fixes } = harmonizeChainNames([
      branch("n1", "大阪王將"),
      branch("n2", "大阪王將"),
      branch("n3", "大阪王將"),
      branch("n4", "大叛王將"),
      branch("n5", "大叛王將"),
    ]);
    expect(places.map((p) => p.zh)).toEqual(Array(5).fill("大阪王將"));
    expect(fixes).toEqual([
      { name: "大阪王将", from: "大叛王將", to: "大阪王將", count: 2 },
    ]);
  });

  it("changes nothing on a tie, or when only one place has the leading name", () => {
    const tie = [
      branch("n1", "甲"),
      branch("n2", "甲"),
      branch("n3", "乙"),
      branch("n4", "乙"),
    ];
    expect(harmonizeChainNames(tie).fixes).toEqual([]);
    const lone = [branch("n1", "甲"), branch("n2", "乙")];
    expect(harmonizeChainNames(lone).places).toEqual(lone);
  });

  it("keeps a name corrected by hand (#744)", () => {
    const { places, fixes } = harmonizeChainNames([
      branch("n1", "曼徹斯特中國城", "Chinatown"),
      branch("n2", "曼徹斯特中國城", "Chinatown"),
      branch("w189773715", "唐人街", "Chinatown"),
    ]);
    expect(places[2].zh).toBe("唐人街");
    expect(fixes).toEqual([]);
  });

  it("keeps a station's name apart from a same-named sight or restaurant", () => {
    const station = (id: string): PackagedPlace => ({
      ...branch(id, "清水站", "清水"),
      categories: ["stations"],
      kind: { railway: "station" },
    });
    const park = (id: string): PackagedPlace => ({
      ...branch(id, "清水", "清水"),
      categories: ["sights"],
      kind: { leisure: "park" },
    });
    const places = [
      station("n1"),
      park("n2"),
      park("n3"),
      branch("n4", "清水食堂", "清水"),
    ];
    expect(harmonizeChainNames(places).fixes).toEqual([]);
  });

  it("counts a chain's restaurants and fast-food branches together", () => {
    const fastFood = (id: string, zh: string): PackagedPlace => ({
      ...branch(id, zh),
      categories: ["fastFood"],
      kind: { amenity: "fast_food" },
    });
    const { fixes } = harmonizeChainNames([
      branch("n1", "大阪王將"),
      fastFood("n2", "大阪王將"),
      fastFood("n3", "大叛王將"),
    ]);
    expect(fixes).toEqual([
      { name: "大阪王将", from: "大叛王將", to: "大阪王將", count: 1 },
    ]);
  });

  it("leaves places without a Chinese name, and other local names, alone", () => {
    const { places } = harmonizeChainNames([
      branch("n1", "大阪王將"),
      branch("n2", "大阪王將"),
      branch("n3"),
      branch("n4", "三十一冰淇淋", "サーティワン"),
    ]);
    expect(places[2]).not.toHaveProperty("zh");
    expect(places[3].zh).toBe("三十一冰淇淋");
  });
});

describe("withoutRedundantBoundaries (ADR-0041)", () => {
  const boundary = (wikidata?: string) =>
    place({
      id: "r3884091",
      names: { name: "명동" },
      kind: { boundary: "administrative" },
      tags: wikidata ? { wikidata } : {},
      categories: ["districts"],
    });
  const node = (wikidata: string) =>
    place({
      id: "n415153837",
      names: { name: "인사동" },
      kind: { place: "quarter" },
      tags: { wikidata },
      categories: ["districts"],
    });

  it("keeps a boundary no other place has the entry of", () => {
    const { places, dropped } = withoutRedundantBoundaries([
      boundary("Q484407"),
      node("Q488678"),
    ]);
    expect(places.map((p) => p.id)).toEqual(["r3884091", "n415153837"]);
    expect(dropped).toBe(0);
  });

  it("keeps the node, not the boundary, when both have the entry", () => {
    const { places, dropped } = withoutRedundantBoundaries([
      boundary("Q488678"),
      node("Q488678"),
    ]);
    expect(places.map((p) => p.id)).toEqual(["n415153837"]);
    expect(dropped).toBe(1);
  });

  it("drops a boundary whose wrong link was taken off", () => {
    expect(withoutRedundantBoundaries([boundary()]).places).toEqual([]);
  });

  it("drops a landmark whose entry a museum already has (ADR-0043)", () => {
    const landmark = place({
      id: "w1",
      kind: { building: "yes" },
      tags: { wikidata: "Q485181" },
      categories: ["landmarks"],
    });
    const { places, dropped } = withoutRedundantBoundaries([
      landmark,
      place({ tags: { wikidata: "Q485181" } }),
    ]);
    expect(places.map((p) => p.id)).toEqual(["r5501517"]);
    expect(dropped).toBe(1);
  });

  it("leaves places that aren't boundaries alone, entry or not", () => {
    const sight = place({ tags: {} });
    expect(withoutRedundantBoundaries([sight]).places).toEqual([sight]);
  });
});

describe("toPackagedCity", () => {
  it("gives a Hong Kong town its local Chinese name", () => {
    const names = { name: "梅窩 Mui Wo", "name:zh": "梅窩" };
    expect(toPackagedCity(city({ names, place: "town" }), "hk")?.zh).toBe(
      "梅窩",
    );
  });

  it("keeps names and a numeric population", () => {
    expect(toPackagedCity(city(), "kr")).toEqual({
      id: "n2297418",
      place: "city",
      name: "서울",
      zh: "首爾",
      en: "Seoul",
      lat: 37.56668,
      lng: 126.97829,
      population: 9586195,
    });
  });

  it("drops a population that is not a plain number", () => {
    expect(
      toPackagedCity(city({ population: "about 3000" }), "kr"),
    ).not.toHaveProperty("population");
  });

  it("skips settlements without a name or of another kind", () => {
    expect(toPackagedCity(city({ names: {} }), "kr")).toBeUndefined();
    expect(toPackagedCity(city({ place: "hamlet" }), "kr")).toBeUndefined();
  });
});

describe("encodePlaceFile / decodePlaceFile", () => {
  it("round-trips a file", () => {
    const original = file();
    expect(decodePlaceFile(encodePlaceFile(original))).toEqual(original);
  });

  it("refuses to write an invalid file", () => {
    const bad = file({
      places: [
        { ...toPackagedPlace(place(), new Map(), "kr"), categories: [] },
      ],
    });
    expect(() => encodePlaceFile(bad)).toThrow();
  });

  it("refuses a file in another format", async () => {
    const { brotliCompressSync } = await import("zlib");
    const newer = brotliCompressSync(
      JSON.stringify({ ...file(), format: PLACE_FILE_FORMAT + 1 }),
    );
    expect(() => decodePlaceFile(newer)).toThrow();
  });

  it("refuses a damaged file", () => {
    expect(() => decodePlaceFile(Buffer.from("not brotli"))).toThrow();
  });
});

describe("isAllowedReligion", () => {
  it("allows established religions, their local names, and no tag", () => {
    expect(isAllowedReligion("shinto")).toBe(true);
    expect(isAllowedReligion("Buddhist")).toBe(true);
    expect(isAllowedReligion("buddhist;shinto")).toBe(true);
    expect(isAllowedReligion("曹洞宗")).toBe(true);
    expect(isAllowedReligion("천주교")).toBe(true);
    expect(isAllowedReligion("vietnamese_folk")).toBe(true);
    // 艋舺龍山寺 (#773)
    expect(isAllowedReligion("chinese_folk;buddhist")).toBe(true);
    expect(isAllowedReligion(undefined)).toBe(true);
  });

  it("refuses new religions and anything mixed with one", () => {
    expect(isAllowedReligion("Aum Shinrikyo")).toBe(false);
    expect(isAllowedReligion("tenrikyo")).toBe(false);
    expect(isAllowedReligion("multifaith")).toBe(false);
    expect(isAllowedReligion("christian;unification")).toBe(false);
  });
});

describe("withAllowedWorship", () => {
  const worship = (
    religion: string,
    categories: PlaceCategory[] = ["worship"],
  ) =>
    place({
      kind: { amenity: "place_of_worship" },
      tags: { religion },
      categories,
    });

  it("keeps an allowed place of worship as it is", () => {
    const p = worship("buddhist");
    expect(withAllowedWorship(p)).toBe(p);
  });

  it("drops a place that is only a new religion's place of worship", () => {
    expect(withAllowedWorship(worship("Aum Shinrikyo"))).toBeUndefined();
  });

  it("keeps the other categories of a new religion's place", () => {
    const p = worship("tenrikyo", ["worship", "sights"]);
    expect(withAllowedWorship(p)?.categories).toEqual(["sights"]);
  });

  it("leaves places that are not places of worship alone", () => {
    const p = place();
    expect(withAllowedWorship(p)).toBe(p);
  });
});

// Story: a trip in Taiwan shows the name on the sign (#773).
describe("toPackagedPlace in Taiwan", () => {
  const names = { name: "芳珍蔬食", "name:zh-TW": "八方雲集" };
  const nameOf = (translated: Map<string, string>, country: string) =>
    toPackagedPlace({ ...place(), names }, translated, country).zh;

  it("puts the local name before the Chinese tags, there only", () => {
    expect(nameOf(new Map(), "tw")).toBe("芳珍蔬食");
    expect(nameOf(new Map(), "hk")).toBe("八方雲集");
  });

  it("lets a corrected name win", () => {
    expect(nameOf(new Map([[place().id, "芳珍素食"]]), "tw")).toBe("芳珍素食");
  });
});
