import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SHINJUKU,
  TOKYO,
  syntheticJapanFile,
} from "@tests/fixtures/osmPlaceFile";
import {
  estimateLeg,
  estimateTravelTimeSource,
} from "@/lib/estimateTravelTimeSource";
import { googleFetch } from "@/lib/googleFetch";
import { runWithTripSources } from "@/lib/requestSourceContext";

import { createOsmPlaceSource } from "./osmPlaceSource";
import type { PackagedPlace, PlaceFile } from "./placeFile";
import { findCity, foldName } from "./placeSearch";
import { placeTypesOf } from "./placeTypes";
import { createOsmRanking, sightScore } from "./ranking";

const file = syntheticJapanFile();
const source = createOsmPlaceSource([file]);

function place(overrides: Partial<PackagedPlace>): PackagedPlace {
  return {
    id: "n1",
    name: "x",
    lat: TOKYO.lat,
    lng: TOKYO.lng,
    categories: ["restaurants"],
    kind: { amenity: "restaurant" },
    ...overrides,
  };
}

describe("placeTypesOf", () => {
  it("puts the cuisine first and the plain type after it", () => {
    expect(placeTypesOf(place({ tags: { cuisine: "ramen;sushi" } }))).toEqual([
      "ramen_restaurant",
      "sushi_restaurant",
      "restaurant",
    ]);
  });

  it("counts a temple as a sight only with a Wikidata entry", () => {
    const temple = {
      kind: { amenity: "place_of_worship" },
      tags: { religion: "buddhist" },
    };
    expect(placeTypesOf(temple)).not.toContain("tourist_attraction");
    expect(
      placeTypesOf({ ...temple, tags: { ...temple.tags, wikidata: "Q1" } }),
    ).toContain("tourist_attraction");
  });
});

describe("a sight inside another (#656)", () => {
  it("names the one it is inside, by the app's place id", async () => {
    const at = { tourism: "attraction" };
    const inner = place({ id: "w2", name: "閣", kind: at, partOf: ["r1"] });
    const inFile: PlaceFile = { ...file, places: [inner] };
    const found = await createOsmPlaceSource([inFile]).nearby({
      coords: TOKYO,
      types: ["tourist_attraction"],
      radiusM: 1000,
      maxCount: 5,
      detail: "basic",
      match: "any",
    });
    expect(found?.[0].containingPlaceIds).toEqual(["osm:r1"]);
  });
});

describe("placeSearch", () => {
  it("folds Japanese and Taiwanese spellings together", () => {
    expect(foldName("浅草寺")).toBe(foldName("淺草寺"));
  });

  it("finds a city by its name with or without 市", () => {
    const cities = [
      { id: "n9", place: "city" as const, name: "京都市", lat: 35, lng: 135.7 },
    ];
    expect(findCity(cities, "京都")?.id).toBe("n9");
  });

  // #568: as the real files write them, which is not how travelers do.
  it("finds 東京都 by 東京 and 濟州市 by 濟州島, and keeps 京都 apart", () => {
    const at = { lat: 35, lng: 135 };
    const cities = [
      { id: "n1", place: "city" as const, name: "東京都", zh: "東京都", ...at },
      { id: "n2", place: "city" as const, name: "京都市", zh: "京都市", ...at },
      { id: "n3", place: "city" as const, name: "제주시", zh: "濟州市", ...at },
    ];
    expect(findCity(cities, "東京")?.id).toBe("n1");
    expect(findCity(cities, "東京都")?.id).toBe("n1");
    expect(findCity(cities, "京都")?.id).toBe("n2");
    expect(findCity(cities, "濟州島")?.id).toBe("n3");
    expect(findCity(cities, "濟州")?.id).toBe("n3");
  });

  it("finds an island through its main town, and never by just dropping 島 (#575)", () => {
    const at = { lat: 35, lng: 135 };
    const city = (id: string, name: string, zh: string) => ({
      id,
      place: "city" as const,
      name,
      zh,
      ...at,
    });
    const cities = [
      city("n1", "石垣市", "石垣市"),
      city("n2", "淡路市", "淡路市"),
      city("n3", "洲本市", "洲本市"),
      city("n4", "거제시", "巨濟市"),
      { ...city("n5", "강화읍", "江華邑"), place: "town" as const },
      { ...city("n6", "昭和町", "昭和町"), place: "town" as const },
    ];
    expect(findCity(cities, "石垣島")?.id).toBe("n1");
    expect(findCity(cities, "淡路島")?.id).toBe("n3");
    expect(findCity(cities, "淡路")?.id).toBe("n2");
    expect(findCity(cities, "巨濟島")?.id).toBe("n4");
    expect(findCity(cities, "江華島")?.id).toBe("n5");
    expect(findCity(cities, "昭和島")).toBeUndefined();
  });

  it.each([
    ["佐渡島", "佐渡市"],
    ["對馬島", "對馬市"],
    ["利尻島", "利尻富士町"],
    ["禮文島", "禮文町"],
    ["竹富島", "竹富町"],
    ["奄美大島", "奄美市"],
    ["伊豆大島", "大島町"],
    ["鬱陵島", "鬱陵邑"],
    ["珍島", "珍島邑"],
    ["莞島", "莞島邑"],
  ])("finds %s as %s", (island, town) => {
    const cities = [
      { id: "n1", place: "town" as const, name: town, lat: 35, lng: 135 },
    ];
    expect(findCity(cities, island)?.id).toBe("n1");
  });

  it("finds 寧平 by its new name, not the village that has the old one (#655)", () => {
    const cities = [
      {
        id: "n4741480847",
        place: "village" as const,
        name: "Ninh Bình",
        lat: 11.77239,
        lng: 108.78931,
      },
      {
        id: "n369486919",
        place: "city" as const,
        name: "Hoa Lư",
        zh: "華閭",
        lat: 20.25725,
        lng: 105.97189,
      },
    ];
    expect(findCity(cities, "寧平")?.id).toBe("n369486919");
  });

  it("takes a city's node over its boundary, even a more populous one", () => {
    const busan = {
      place: "city" as const,
      name: "부산광역시",
      zh: "釜山廣域市",
    };
    const cities = [
      {
        ...busan,
        id: "r2396450",
        lat: 35.10261,
        lng: 129.07711,
        population: 3586079,
      },
      {
        ...busan,
        id: "n358015143",
        lat: 35.17995,
        lng: 129.07524,
        population: 3455611,
      },
    ];
    expect(findCity(cities, "釜山")?.id).toBe("n358015143");
  });

  describe("towns, villages and resorts (#489)", () => {
    const at = (lat: number, lng: number) => ({ lat, lng });
    const cities = [
      { id: "n1", place: "town" as const, name: "箱根町", ...at(35.23, 139.1) },
      {
        id: "n2",
        place: "town" as const,
        name: "軽井沢町",
        zh: "輕井澤町",
        ...at(36.35, 138.6),
      },
      {
        id: "n3",
        place: "city" as const,
        name: "高山市",
        ...at(36.14, 137.25),
      },
      {
        id: "n4",
        place: "village" as const,
        name: "高山村",
        ...at(36.62, 138.94),
      },
      {
        id: "n5",
        place: "city" as const,
        name: "草津市",
        ...at(35.01, 135.96),
      },
      { id: "n6", place: "town" as const, name: "草津町", ...at(36.62, 138.6) },
      {
        id: "n7",
        place: "village" as const,
        name: "白川村",
        ...at(36.27, 136.9),
      },
      {
        id: "n8",
        place: "town" as const,
        name: "富士河口湖町",
        ...at(35.5, 138.77),
      },
      {
        id: "n9",
        place: "city" as const,
        name: "由布市",
        ...at(33.18, 131.43),
      },
      {
        id: "n10",
        place: "city" as const,
        name: "京都市",
        ...at(35.01, 135.77),
      },
      {
        id: "n11",
        place: "town" as const,
        name: "嵐山町",
        ...at(36.06, 139.32),
      },
    ];

    it("finds a town or village without its 町 or 村", () => {
      expect(findCity(cities, "箱根")?.id).toBe("n1");
      expect(findCity(cities, "輕井澤")?.id).toBe("n2");
      expect(findCity(cities, "軽井沢")?.id).toBe("n2");
    });

    it("still finds a city whose own name ends in 村 or 町", () => {
      const hamura = [
        {
          id: "n20",
          place: "city" as const,
          name: "羽村市",
          lat: 35.77,
          lng: 139.31,
        },
      ];
      expect(findCity(hamura, "羽村")?.id).toBe("n20");
      expect(findCity(hamura, "羽村市")?.id).toBe("n20");
    });

    it("takes a city over a village of the same name, unless the village is named", () => {
      expect(findCity(cities, "高山")?.id).toBe("n3");
      expect(findCity(cities, "高山村")?.id).toBe("n4");
    });

    it("finds a resort through the municipality it lies in", () => {
      expect(findCity(cities, "白川鄉")?.id).toBe("n7");
      expect(findCity(cities, "河口湖")?.id).toBe("n8");
    });

    it("takes 草津 as 群馬's hot spring town", () => {
      expect(findCity(cities, "草津")?.id).toBe("n6");
      expect(findCity(cities, "草津市")?.id).toBe("n5");
    });

    it("puts a resort far from its municipality's point at the resort", () => {
      const yufuin = findCity(cities, "由布院");
      expect(yufuin?.id).toBe("n9");
      expect(yufuin?.lat).toBeCloseTo(33.26, 2);
      const arashiyama = findCity(cities, "嵐山");
      expect(arashiyama?.id).toBe("n10");
      expect(arashiyama?.lng).toBeCloseTo(135.68, 2);
    });

    it("leaves a resort unfound when the file lacks its municipality", () => {
      expect(findCity(cities, "宮島")).toBeUndefined();
    });
  });
});

describe("ranking", () => {
  it("rates the famous far above the merely known", () => {
    expect(sightScore(60)).toBe(10);
    expect(sightScore(0)).toBe(2);
    expect(sightScore(30)).toBeLessThan(5);
  });

  it("keeps one branch of a chain", () => {
    const branches = [1, 2, 3, 4].map((i) =>
      place({ id: `n${i}`, name: "大阪王将", lat: TOKYO.lat + i / 100 }),
    );
    const { rank } = createOsmRanking(branches);
    expect(rank(branches, TOKYO)).toHaveLength(1);
  });

  it("tells which chain a branch belongs to, and nothing for the rest", () => {
    const branches = [1, 2, 3, 4].map((i) =>
      place({ id: `n${i}`, name: "大阪王将", lat: TOKYO.lat + i / 100 }),
    );
    const alone = place({ id: "n9", name: "まるいち食堂" });
    const { chainOf } = createOsmRanking([...branches, alone]);
    expect(chainOf(branches[0])).toBeTruthy();
    expect(chainOf(branches[0])).toBe(chainOf(branches[3]));
    expect(chainOf(alone)).toBeUndefined();
  });

  it("knows a branch without a brand tag by another branch's brand", () => {
    const tagged = place({
      id: "n1",
      name: "タリーズコーヒー 新宿アトリウム店",
      tags: { brand: "タリーズコーヒー" },
    });
    const untagged = [2, 3, 4].map((i) =>
      place({
        id: `n${i}`,
        name: `タリーズコーヒー 新宿${i}店`,
        lat: TOKYO.lat + i / 100,
      }),
    );
    // A name that only starts with the brand, without a space, is not a branch.
    const other = place({ id: "n9", name: "タリーズコーヒーハウス" });
    const { rank } = createOsmRanking([tagged, ...untagged, other]);
    expect(rank([tagged, ...untagged, other], TOKYO).map((p) => p.id)).toEqual(
      expect.arrayContaining(["n9"]),
    );
    expect(rank([tagged, ...untagged, other], TOKYO)).toHaveLength(2);
  });
});

describe("createOsmPlaceSource", () => {
  it("finds nearby places of a type, with OSM place IDs, Chinese names and the local name kept", async () => {
    const found = await source.nearby({
      coords: SHINJUKU,
      types: ["restaurant"],
      radiusM: 2000,
      maxCount: 5,
      detail: "price",
      match: "any",
    });
    expect(found).toHaveLength(5);
    expect(found![0]).toMatchObject({
      placeId: expect.stringMatching(/^osm:n\d+$/),
      name: expect.stringContaining("（中）"),
    });
    expect(found![0].originalName).toMatch(/^テストラーメン/);
    expect(found![0]).not.toHaveProperty("priceLevel");
  });

  it("carries the details card's tags, and a website only when it's http(s) (#479)", async () => {
    const one = (tags: Record<string, string>) =>
      createOsmPlaceSource([
        {
          ...file,
          places: [
            place({ id: "n77", lat: SHINJUKU.lat, lng: SHINJUKU.lng, tags }),
          ],
        },
      ]).nearby({
        coords: SHINJUKU,
        types: ["restaurant"],
        radiusM: 100,
        maxCount: 1,
        detail: "basic",
        match: "any",
      });
    const [ramen] = (await one({
      cuisine: "ramen",
      opening_hours: "Mo-Fr 11:00-22:00",
      "contact:website": "https://ramen.example/",
    }))!;
    expect(ramen).toMatchObject({
      cuisine: "ramen",
      openingHours: "Mo-Fr 11:00-22:00",
      website: "https://ramen.example/",
    });
    const [bare] = (await one({ website: "javascript:alert(1)" }))!;
    expect(bare).not.toHaveProperty("website");
    expect(bare).not.toHaveProperty("openingHours");
  });

  it("gives sights their fame, not a rating, and food neither (#482)", async () => {
    const [sight] = (await source.nearby({
      coords: TOKYO,
      types: ["tourist_attraction"],
      radiusM: 5000,
      maxCount: 1,
      detail: "basic",
      match: "any",
    }))!;
    expect(sight.fame).toBeGreaterThan(2);
    expect(sight).not.toHaveProperty("rating");
    const [food] = (await source.nearby({
      coords: TOKYO,
      types: ["cafe"],
      radiusM: 5000,
      maxCount: 1,
      detail: "basic",
      match: "any",
    }))!;
    expect(food).not.toHaveProperty("fame");
    expect(food).not.toHaveProperty("rating");
  });

  it("matches only the main type when asked to", async () => {
    const primary = await source.nearby({
      coords: TOKYO,
      types: ["coffee_shop"],
      radiusM: 5000,
      maxCount: 50,
      detail: "basic",
      match: "primary",
    });
    expect(primary!.length).toBeGreaterThan(0);
    expect(primary!.every((p) => p.types![0] === "coffee_shop")).toBe(true);
  });

  it("finds the sight behind a station's name when only sights are wanted (#780)", async () => {
    const kew = createOsmPlaceSource([
      {
        ...file,
        places: [
          place({
            id: "n1",
            name: "Kew Gardens",
            categories: ["stations"],
            kind: { railway: "station" },
          }),
          place({
            id: "n2",
            name: "Kew Gardens Hotel",
            categories: ["bars"],
            kind: { amenity: "pub" },
          }),
          place({
            id: "r1",
            name: "Royal Botanic Gardens, Kew",
            categories: ["sights"],
            kind: { tourism: "attraction" },
            score: 10,
          }),
        ],
      },
    ]);
    const found = async (sightsOnly?: true) =>
      (await kew.searchText({
        query: "Kew Gardens",
        coords: TOKYO,
        radiusM: 10_000,
        detail: "basic",
        ...(sightsOnly ? { sightsOnly } : {}),
      }))!.map((p) => p.placeId);

    expect(await found()).toEqual(["osm:n1"]);
    expect(await found(true)).toEqual(["osm:r1"]);
  });

  it("searches by name, ignoring a city name in the query", async () => {
    const [hit] = (await source.searchText({
      query: "テスト美術館3 東京",
      coords: TOKYO,
      radiusM: 10_000,
      detail: "basic",
    }))!;
    expect(hit.originalName).toBe("テスト美術館3");
  });

  it("answers the engine's keyword searches", async () => {
    const hotels = await source.searchText({
      query: "luxury hotel",
      coords: TOKYO,
      radiusM: 10_000,
      detail: "basic",
    });
    expect(hotels!.length).toBeGreaterThan(0);
    expect(hotels!.every((h) => h.types!.includes("hotel"))).toBe(true);
  });

  it("resolves a city without a bias, and a place near one", async () => {
    expect(await source.resolve("東京", null, "locality")).toMatchObject({
      placeId: "osm:r1",
      lat: TOKYO.lat,
    });
    expect(await source.resolve("テスト駅2", TOKYO)).toMatchObject({
      types: expect.arrayContaining(["train_station"]),
    });
    expect(await source.resolve("存在しない場所", TOKYO)).toBeNull();
  });

  it("finds the nearest station", async () => {
    const station = await source.nearestStation(TOKYO, 5000);
    expect(station?.name).toMatch(/^テスト駅/);
    expect(await source.nearestStation({ lat: 0, lng: 0 }, 5000)).toBeNull();
  });

  it("looks up and shows a place it found, and nothing for another source's ID", async () => {
    const [p] = (await source.nearby({
      coords: TOKYO,
      types: ["hotel"],
      radiusM: 5000,
      maxCount: 1,
      detail: "basic",
      match: "any",
    }))!;
    expect(await source.lookup(p.placeId)).toMatchObject({
      lat: p.lat,
      lng: p.lng,
    });
    expect(await source.display(p.placeId)).toMatchObject({ name: p.name });
    expect(await source.lookup("ChIJ-google")).toBeNull();
    expect(await source.display("ChIJ-google")).toBeNull();
  });

  it("searches two countries' files as one", async () => {
    const korea: PlaceFile = {
      ...file,
      country: "kr",
      places: [
        place({
          id: "n99",
          name: "명동교자",
          zh: "明洞餃子",
          lat: 37.5636,
          lng: 126.9857,
        }),
      ],
      cities: [],
    };
    const both = createOsmPlaceSource([file, korea]);
    const found = await both.nearby({
      coords: { lat: 37.5636, lng: 126.9857 },
      types: ["restaurant"],
      radiusM: 1000,
      maxCount: 5,
      detail: "basic",
      match: "any",
    });
    expect(found!.map((p) => p.name)).toEqual(["明洞餃子"]);
  });
});

// Story: a search result carries the description written for it when the
// files were packaged, so every stop, meal and lodging made from it shows
// that line (ADR-0026).
describe("the extra place types (PLAN-020)", () => {
  const lake = (id: string, extra: Partial<PackagedPlace> = {}) =>
    place({
      id,
      name: id,
      categories: ["lakes"],
      kind: { water: "lake" },
      ...extra,
    });
  const withLakes = createOsmPlaceSource([
    {
      ...file,
      places: [
        lake("n1", { access: "yes", closedMonths: [1, 2] }),
        lake("n2", { access: "unsure" }),
        lake("n3", { access: "no" }),
        lake("n4"),
        // Drawn as an area, with nowhere to arrive at.
        lake("w5", { access: "yes" }),
        lake("n6", { categories: ["lakes", "peaks"], access: "yes" }),
        place({
          id: "n7",
          name: "大涌谷",
          lat: 35.2442,
          lng: 139.0197,
          categories: ["sights"],
          kind: { tourism: "attraction" },
        }),
      ],
    },
  ]);
  const search = async (extraTypes?: true) =>
    (await withLakes.nearby({
      coords: TOKYO,
      types: ["lake"],
      radiusM: 1000,
      maxCount: 10,
      detail: "basic",
      match: "any",
      ...(extraTypes ? { extraTypes } : {}),
    }))!.map((p) => p.placeId);

  it("gives them only to a search that asks, and only those with evidence", async () => {
    expect(await search()).toEqual([]);
    expect(await search(true)).toEqual(["osm:n1"]);
  });

  it("finds by name only what a trip may use unasked, unless the traveler gave the name (#686)", async () => {
    const at = { lat: TOKYO.lat, lng: TOKYO.lng };
    const moiwa = createOsmPlaceSource([
      {
        ...file,
        places: [
          place({
            id: "n1",
            name: "藻岩山",
            categories: ["peaks"],
            kind: { natural: "peak" },
            sitelinks: 8,
          }),
          place({
            id: "w2",
            name: "藻岩山 山頂展望台",
            categories: ["sights"],
            kind: { tourism: "viewpoint" },
          }),
          lake("n3", { name: "不明湖", access: "unsure" }),
          lake("n4", { name: "行ける湖", access: "yes" }),
        ],
      },
    ]);
    const found = async (query: string, asked?: true) =>
      (await moiwa.searchText({
        query,
        coords: at,
        radiusM: 10_000,
        detail: "basic",
        ...(asked ? { asked } : {}),
      }))!.map((p) => p.placeId);

    expect(await found("藻岩山")).toEqual(["osm:w2"]);
    expect(await found("不明湖")).toEqual([]);
    expect(await found("行ける湖")).toEqual(["osm:n4"]);
    expect(await found("藻岩山", true)).toEqual(["osm:n1"]);
    expect(await found("不明湖", true)).toEqual(["osm:n3"]);
  });

  it("tells what is known of getting to a place", () => {
    expect(withLakes.accessOf!("osm:n1")).toEqual({
      closedMonths: [1, 2],
      highRisk: true,
    });
    expect(withLakes.accessOf!("osm:n6")).toEqual({ highRisk: true });
    expect(withLakes.accessOf!("osm:n7")).toEqual({ nearVolcano: true });
    expect(withLakes.accessOf!("osm:n999")).toBeUndefined();
    expect(withLakes.accessOf!("ChIJ-google")).toBeUndefined();
  });
});

describe("createOsmPlaceSource with descriptions", () => {
  it("puts each found place's description on its candidate", async () => {
    const asked: string[][] = [];
    const described = createOsmPlaceSource([file], async (places) => {
      asked.push(places.map((p) => p.id));
      return new Map(places.slice(0, 1).map((p) => [p.id, `介紹 ${p.id}`]));
    });
    const found = (await described.nearby({
      coords: TOKYO,
      types: ["tourist_attraction"],
      radiusM: 5000,
      maxCount: 3,
      detail: "basic",
      match: "any",
    }))!;
    expect(asked).toEqual([found.map((c) => c.placeId.slice("osm:".length))]);
    expect(found[0].placeDescription).toBe(`介紹 ${asked[0][0]}`);
    expect(found[1]).not.toHaveProperty("placeDescription");
  });

  it("gives a restaurant nobody wrote about its kind line instead (ADR-0028)", async () => {
    const found = (await source.nearby({
      coords: TOKYO,
      types: ["restaurant"],
      radiusM: 5000,
      maxCount: 1,
      detail: "basic",
      match: "any",
    }))!;
    expect(found[0].placeDescription).toMatch(/^餐廳/);
  });
});

describe("estimateTravelTimeSource", () => {
  const shinjuku = { lat: 35.6896, lng: 139.7006 };
  it("estimates transit and walking from distance", () => {
    expect(
      estimateLeg(TOKYO, shinjuku, "transit").durationSeconds,
    ).toBeGreaterThan(estimateLeg(TOKYO, TOKYO, "transit").durationSeconds);
    expect(
      estimateLeg(TOKYO, shinjuku, "walking").durationSeconds,
    ).toBeGreaterThan(estimateLeg(TOKYO, shinjuku, "driving").durationSeconds);
  });

  it("can't estimate an address, and says it failed", async () => {
    expect(
      await estimateTravelTimeSource.route("東京駅", shinjuku, "transit"),
    ).toBeUndefined();
  });
});

describe("googleFetch in an OpenStreetMap trip", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("refuses before anything leaves the server", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      runWithTripSources(
        { place: source, travel: estimateTravelTimeSource },
        () =>
          googleFetch("https://places.googleapis.com/v1/places:searchText", {
            method: "POST",
          }),
      ),
    ).rejects.toThrow(/OpenStreetMap/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

// Story: every place the form offers in Taiwan is found in OSM's townships (#773).
describe("findCity in Taiwan", () => {
  const city = (id: string, name: string, place: "city" | "town") => ({
    id,
    name,
    place,
    lat: 23,
    lng: 121,
  });
  const cities = [
    city("n1", "臺北市", "city"),
    city("n2", "臺東市", "town"),
    city("n3", "魚池鄉", "town"),
  ];

  it("reads 台 and 臺 as one", () => {
    expect(findCity(cities, "台北")?.id).toBe("n1");
  });

  it("finds a place by its township, centred where travelers go", () => {
    expect(findCity(cities, "日月潭")).toMatchObject({
      id: "n3",
      lat: 23.8661,
      lng: 120.9126,
    });
    expect(findCity(cities, "綠島")).toMatchObject({ id: "n2", lat: 22.6608 });
    expect(findCity(cities, "台東")).toMatchObject({ id: "n2", lat: 23 });
  });

  // As the 2026-12-31 place file has them (#787).
  const townships = [
    city("n1147314253", "臺北市", "city"),
    city("n60655699", "新北市", "city"),
    city("n60655722", "礁溪鄉", "town"),
    city("n60655665", "鹿港鎮", "town"),
    city("n60655696", "埔里鎮", "town"),
    city("n60655715", "羅東鎮", "town"),
    city("n60655695", "恆春鎮", "town"),
    { ...city("n10750137211", "新埔里", "town"), place: "village" as const },
    { ...city("n3504353126", "新北投", "town"), place: "village" as const },
    { ...city("n2088124335", "北投埔", "town"), place: "village" as const },
  ];

  it.each([
    ["礁溪", "n60655722"],
    ["鹿港", "n60655665"],
    ["埔里", "n60655696"],
    ["羅東", "n60655715"],
    ["恆春", "n60655695"],
  ])("finds %s by its township", (name, id) => {
    expect(findCity(townships, name)?.id).toBe(id);
  });

  it.each([
    ["烏來", "n60655699", 24.8636, 121.5514],
    ["瑞芳", "n60655699", 25.1088, 121.806],
    ["北投", "n1147314253", 25.137, 121.5032],
  ])("centres %s, a district, where travelers go", (name, id, lat, lng) => {
    expect(findCity(townships, name)).toMatchObject({ id, lat, lng });
  });
});
