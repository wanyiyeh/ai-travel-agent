import { describe, expect, it } from "vitest";

import {
  decodePlaceFile,
  encodePlaceFile,
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  type PackagedCity,
  type PackagedPlace,
} from "./placeFile";
import { isSight, placeTypesOf } from "./placeTypes";
import { createOsmRanking, fameScore, sightScore } from "./ranking";
import {
  applySightScores,
  BOUNDARY_DISTRICT_SHORTLIST_SIZE,
  DISTRICT_SHORTLIST_SIZE,
  LANDMARK_SHORTLIST_SIZE,
  mergeCityScores,
  namesByItem,
  readSightScores,
  SCORED_CITIES,
  scoredCitiesIn,
  sightScoresPrompt,
  sightShortlist,
  SHORTLIST_RADIUS_KM,
  SHORTLIST_SIZE,
  type SightScore,
} from "./sightScores";

const BUSAN = { lat: 35.1796, lng: 129.0756 };
const SEOUL = { lat: 37.5665, lng: 126.978 };

function sight(id: string, overrides: Partial<PackagedPlace> = {}) {
  return {
    id,
    name: `景點${id}`,
    lat: BUSAN.lat,
    lng: BUSAN.lng,
    categories: ["sights"],
    kind: { tourism: "attraction" },
    ...overrides,
  } satisfies PackagedPlace;
}

describe("sightShortlist", () => {
  it("fills a city short of covered sights with uncovered ones, best known first", () => {
    const covered = [sight("n1", { sitelinks: 30, tags: { wikidata: "Q1" } })];
    const bare = Array.from({ length: SHORTLIST_SIZE + 10 }, (_, i) =>
      sight(`n${100 + i}`, { lat: BUSAN.lat + i / 1e4 }),
    );
    const detailed = sight("n9", {
      lat: BUSAN.lat - 0.01,
      en: "Gamcheon",
      tags: { website: "https://example.org", opening_hours: "24/7" },
    });
    const list = sightShortlist([...bare, detailed, ...covered], BUSAN);
    expect(list).toHaveLength(SHORTLIST_SIZE);
    expect(list.map((p) => p.id)).toEqual(expect.arrayContaining(["n1", "n9"]));
  });

  it("leaves out food and places beyond the radius", () => {
    const far = sight("n2", {
      sitelinks: 50,
      lat: BUSAN.lat + (SHORTLIST_RADIUS_KM + 5) / 111,
    });
    const cafe = sight("n3", {
      sitelinks: 50,
      categories: ["restaurants"],
      kind: { amenity: "cafe", tourism: "attraction" },
    });
    expect(sightShortlist([far, cafe], BUSAN)).toEqual([]);
  });

  // #675: enough covered sights leave no room for one without an entry.
  it("lists the sights named for the country besides a full list, once each", () => {
    const covered = Array.from({ length: SHORTLIST_SIZE }, (_, i) =>
      sight(`n${1000 + i}`, { sitelinks: 5, tags: { wikidata: `Q${i}` } }),
    );
    const lane = sight("n1", { name: "Haji Lane" });
    const again = sight("w1", { name: "Haji lane" });
    const other = sight("n2", { name: "Lotus Pond" });
    const places = [...covered, lane, again, other];
    const ids = sightShortlist(places, BUSAN, ["Haji Lane"]).map((p) => p.id);
    expect(ids).toHaveLength(SHORTLIST_SIZE + 1);
    expect(ids).toContain("n1");
    expect(sightShortlist(places, BUSAN)).toHaveLength(SHORTLIST_SIZE);
  });
});

describe("districts (ADR-0034)", () => {
  function district(id: string, overrides: Partial<PackagedPlace> = {}) {
    return sight(id, {
      categories: ["districts"],
      kind: { place: "quarter" },
      tags: { wikidata: `Q${id}` },
      sitelinks: 3,
      ...overrides,
    });
  }

  it("lists the best covered districts besides a full list of sights", () => {
    const sights = Array.from({ length: SHORTLIST_SIZE }, (_, i) =>
      sight(`n${1000 + i}`, { sitelinks: 50, tags: { wikidata: `Q${i}` } }),
    );
    const districts = Array.from(
      { length: DISTRICT_SHORTLIST_SIZE + 5 },
      (_, i) => district(`n${i + 1}`, { sitelinks: i + 1 }),
    );
    const list = sightShortlist([...sights, ...districts], BUSAN);
    expect(list).toHaveLength(SHORTLIST_SIZE + DISTRICT_SHORTLIST_SIZE);
    const listed = new Set(list.map((p) => p.id));
    expect(listed.has(`n${DISTRICT_SHORTLIST_SIZE + 5}`)).toBe(true);
    expect(listed.has("n1")).toBe(false);
  });

  it("lists a district again after it was scored, once", () => {
    const scored = district("n1", { score: 9 });
    expect(sightShortlist([scored], BUSAN).map((p) => p.id)).toEqual(["n1"]);
  });

  // #675: Singapore maps nearly every district as a point and a boundary.
  it("gives a district mapped twice one place on the list", () => {
    const twice = Array.from({ length: DISTRICT_SHORTLIST_SIZE }, (_, i) =>
      ["n", "r"].map((type) =>
        district(`${type}${i + 1}`, {
          name: `街區${i + 1}`,
          tags: { wikidata: `Q${i + 1}` },
          sitelinks: 50 - i,
        }),
      ),
    ).flat();
    const items = sightShortlist(twice, BUSAN).map((p) => p.tags?.wikidata);
    expect(items).toHaveLength(DISTRICT_SHORTLIST_SIZE);
    expect(new Set(items).size).toBe(DISTRICT_SHORTLIST_SIZE);
  });

  it("leaves out a district whose Wikidata link was rejected", () => {
    const rejected = district("n1", { tags: undefined, sitelinks: undefined });
    expect(sightShortlist([rejected], BUSAN)).toEqual([]);
  });

  it("is a sight only with a high enough score", () => {
    expect(isSight(district("n1"))).toBe(false);
    expect(isSight(district("n1", { score: 3 }))).toBe(false);
    expect(placeTypesOf(district("n1", { score: 8 }))).toEqual([
      "district",
      "tourist_attraction",
    ]);
    expect(isSight(district("n1", { score: 8, tags: undefined }))).toBe(false);
  });

  it("tells Claude what kind of entry it is", () => {
    const prompt = sightScoresPrompt("首爾", [
      district("n1", { name: "인사동" }),
    ]);
    expect(prompt).toContain("인사동 (district)");
  });

  // ADR-0042: around Seoul hundreds of residential 洞 are better covered
  // than 大學路, and one list for both pushed it out.
  it("lists boundary districts apart, so they push no named one out", () => {
    const named = Array.from({ length: DISTRICT_SHORTLIST_SIZE }, (_, i) =>
      district(`n${i + 1}`, { sitelinks: 7 }),
    );
    const boundaries = Array.from(
      { length: BOUNDARY_DISTRICT_SHORTLIST_SIZE + 5 },
      (_, i) =>
        district(`r${i + 1}`, {
          kind: { boundary: "administrative" },
          sitelinks: i === 0 ? 24 : 11,
        }),
    );
    const listed = new Set(
      sightShortlist([...named, ...boundaries], BUSAN).map((p) => p.id),
    );
    expect(named.every((p) => listed.has(p.id))).toBe(true);
    expect(listed.has("r1")).toBe(true);
    expect(listed.size).toBe(
      DISTRICT_SHORTLIST_SIZE + BOUNDARY_DISTRICT_SHORTLIST_SIZE,
    );
  });

  // ADR-0043: a known building, such as 東大門設計廣場.
  it("scores landmarks apart, and only a score makes one a sight", () => {
    const landmark = (id: string, overrides: Partial<PackagedPlace> = {}) =>
      sight(id, {
        categories: ["landmarks"],
        kind: { building: "public" },
        tags: { wikidata: `Q${id}` },
        sitelinks: 15,
        ...overrides,
      });
    const districts = Array.from({ length: DISTRICT_SHORTLIST_SIZE }, (_, i) =>
      district(`n${i + 1}`, { sitelinks: 3 }),
    );
    const landmarks = Array.from(
      { length: LANDMARK_SHORTLIST_SIZE + 5 },
      (_, i) => landmark(`w${i + 1}`, { sitelinks: 50 - i }),
    );
    const listed = new Set(
      sightShortlist([...districts, ...landmarks], BUSAN).map((p) => p.id),
    );
    expect(districts.every((p) => listed.has(p.id))).toBe(true);
    expect(listed.has("w1")).toBe(true);
    expect(listed.has(`w${LANDMARK_SHORTLIST_SIZE + 1}`)).toBe(false);

    expect(isSight(landmark("w1"))).toBe(false);
    expect(isSight(landmark("w1", { score: 3 }))).toBe(false);
    expect(placeTypesOf(landmark("w1", { score: 8 }))).toEqual([
      "tourist_attraction",
    ]);
    // Scored, it is still listed as a landmark, not taking a sight's place.
    expect(
      sightShortlist([landmark("w1", { score: 8 })], BUSAN).map((p) => p.id),
    ).toEqual(["w1"]);
    expect(
      sightScoresPrompt("首爾", [
        landmark("w1", { name: "동대문디자인플라자" }),
      ]),
    ).toContain("동대문디자인플라자 (building)");
  });

  // Story: London's National Gallery was on no scoring list (#744).
  it("lists a gallery with a Wikidata entry, but not an art dealer", () => {
    const gallery = (id: string, overrides: Partial<PackagedPlace> = {}) =>
      sight(id, { kind: { tourism: "gallery" }, ...overrides });
    const known = gallery("w1", {
      tags: { wikidata: "Q180788" },
      sitelinks: 71,
    });
    expect(
      sightShortlist([known, gallery("n2")], BUSAN).map((p) => p.id),
    ).toEqual(["w1"]);
    expect(isSight(known)).toBe(false);
    expect(isSight({ ...known, score: 9 })).toBe(true);
  });

  // ADR-0041: a 洞 imported from its boundary, such as 명동.
  it("treats a boundary district like a named one", () => {
    const boundary = (overrides: Partial<PackagedPlace> = {}) =>
      district("r3884091", {
        name: "명동",
        kind: { boundary: "administrative" },
        ...overrides,
      });
    expect(sightShortlist([boundary()], BUSAN).map((p) => p.id)).toEqual([
      "r3884091",
    ]);
    expect(isSight(boundary())).toBe(false);
    expect(placeTypesOf(boundary({ score: 8 }))).toEqual([
      "district",
      "tourist_attraction",
    ]);
    expect(sightScoresPrompt("首爾", [boundary()])).toContain(
      "명동 (district)",
    );
  });
});

describe("sightScoresPrompt", () => {
  it("puts the city and every name in the wrapped user message (R7)", () => {
    const prompt = sightScoresPrompt("釜山", [
      sight("n1", { name: "감천문화마을", zh: "甘川文化村" }),
    ]);
    expect(prompt).toContain("釜山");
    expect(prompt).toContain("1. 甘川文化村 / 감천문화마을");
    expect(prompt).toMatch(/^城市與地點清單：\n<\w+/);
  });

  it("names a part by its whole too", () => {
    const hall = sight("r1", { name: "本殿", tags: { wikidata: "Q287165" } });
    const shrine = sight("w2", {
      name: "明治神宮",
      en: "Meiji Jingu",
      tags: { wikidata: "Q287165" },
    });
    const prompt = sightScoresPrompt(
      "東京都",
      [hall],
      namesByItem([hall, shrine]),
    );
    expect(prompt).toContain("1. 本殿 / 明治神宮 / Meiji Jingu");
  });
});

describe("readSightScores", () => {
  const list = [sight("n1"), sight("n2"), sight("n3")];

  it("keys scores by OSM id, clamps them and drops numbers off the list", () => {
    const scores = readSightScores(list, {
      places: [
        { n: 1, score: 12, sameAs: null },
        { n: 2, score: 3, sameAs: 1 },
        { n: 9, score: 9, sameAs: null },
      ],
    });
    expect([...scores]).toEqual([
      ["n1", { score: 10 }],
      ["n2", { score: 3, sameAs: "n1" }],
    ]);
  });

  it("keeps one of two entries naming each other", () => {
    const scores = readSightScores(list, {
      places: [
        { n: 1, score: 5, sameAs: 2 },
        { n: 2, score: 5, sameAs: 1 },
      ],
    });
    expect(scores.get("n1")?.sameAs).toBeUndefined();
    expect(scores.get("n2")?.sameAs).toBe("n1");
  });
});

describe("mergeCityScores", () => {
  it("takes the score of the city whose centre is nearest", () => {
    const nearBusan = sight("n1", { lat: BUSAN.lat + 0.05 });
    const merged = mergeCityScores(
      [nearBusan],
      [
        { center: SEOUL, scores: { n1: { score: 2 } } },
        { center: BUSAN, scores: { n1: { score: 9 } } },
      ],
    );
    expect(merged.get("n1")).toEqual({ score: 9 });
  });

  it("drops a repeat too far from the entry it names", () => {
    const shrine = sight("n1", { name: "熊野神社" });
    const near = sight("n2", { name: "熊野神社", lat: BUSAN.lat + 0.005 });
    const far = sight("n3", { name: "熊野神社", lat: BUSAN.lat + 0.2 });
    const merged = mergeCityScores(
      [shrine, near, far],
      [
        {
          center: BUSAN,
          scores: {
            n1: { score: 4 },
            n2: { score: 4, sameAs: "n1" },
            n3: { score: 4, sameAs: "n1" },
          },
        },
      ],
    );
    expect(merged.get("n2")).toEqual({ score: 4, sameAs: "n1" });
    expect(merged.get("n3")).toEqual({ score: 4 });
  });

  describe("which entry of a repeat stays (#608)", () => {
    const merge = (
      places: PackagedPlace[],
      scores: Record<string, SightScore>,
    ) => mergeCityScores(places, [{ center: BUSAN, scores }]);

    it("keeps the better covered one, with the higher score and the night mark", () => {
      const merged = merge(
        [sight("n1"), sight("n2", { sitelinks: 11 }), sight("n3")],
        {
          n1: { score: 10, night: true },
          n2: { score: 6, sameAs: "n1" },
          n3: { score: 3, sameAs: "n1" },
        },
      );
      expect(merged.get("n2")).toEqual({ score: 10, night: true });
      expect(merged.get("n1")).toEqual({
        score: 10,
        night: true,
        sameAs: "n2",
      });
      expect(merged.get("n3")).toEqual({ score: 3, sameAs: "n2" });
    });

    it("keeps Claude's choice when it has a Chinese name", () => {
      const merged = merge(
        [sight("n1", { zh: "出島" }), sight("n2", { sitelinks: 39 })],
        { n1: { score: 10 }, n2: { score: 9, sameAs: "n1" } },
      );
      expect(merged.get("n1")).toEqual({ score: 10 });
      expect(merged.get("n2")).toEqual({ score: 9, sameAs: "n1" });
    });

    it("moves from a named area to the sight it is named after", () => {
      const area = sight("n1", {
        zh: "大鞦韆區",
        sitelinks: 4,
        categories: ["districts"],
        kind: { place: "quarter" },
      });
      const merged = merge([area, sight("w2", { sitelinks: 12 })], {
        n1: { score: 6 },
        w2: { score: 6, sameAs: "n1" },
      });
      expect(merged.get("w2")).toEqual({ score: 6 });
      expect(merged.get("n1")?.sameAs).toBe("w2");
    });

    it("keeps Claude's choice when coverage is equal", () => {
      const merged = merge(
        [sight("n1", { sitelinks: 4 }), sight("n2", { sitelinks: 4 })],
        { n1: { score: 6 }, n2: { score: 8, sameAs: "n1" } },
      );
      expect(merged.get("n1")).toEqual({ score: 6 });
      expect(merged.get("n2")).toEqual({ score: 8, sameAs: "n1" });
    });

    it("never moves to an entry that would not be a sight", () => {
      const building = sight("w2", {
        sitelinks: 9,
        categories: ["landmarks"],
        kind: { building: "yes" },
      });
      const merged = merge([sight("n1"), building], {
        n1: { score: 5 },
        w2: { score: 5, sameAs: "n1" },
      });
      expect(merged.get("n1")).toEqual({ score: 5 });
    });

    it("never moves to an entry too far from another repeat", () => {
      const merged = merge(
        [
          sight("n1"),
          sight("n2", { sitelinks: 9, lat: BUSAN.lat + 0.015 }),
          sight("n3", { lat: BUSAN.lat - 0.015 }),
        ],
        {
          n1: { score: 5 },
          n2: { score: 5, sameAs: "n1" },
          n3: { score: 5, sameAs: "n1" },
        },
      );
      expect(merged.get("n1")).toEqual({ score: 5 });
    });
  });

  it("drops places no longer in the file", () => {
    const merged = mergeCityScores(
      [],
      [{ center: BUSAN, scores: { n1: { score: 9 } } }],
    );
    expect(merged.size).toBe(0);
  });
});

describe("applySightScores", () => {
  it("writes scores in, shares one item's score and replaces old ones", () => {
    const places = [
      sight("n1", { tags: { wikidata: "Q1" } }),
      sight("w2", { tags: { wikidata: "Q1" } }),
      sight("n3", { score: 8, sameAs: "n1" }),
    ];
    const out = applySightScores(places, new Map([["n1", { score: 9 }]]));
    expect(out.map((p) => [p.score, p.sameAs])).toEqual([
      [9, undefined],
      [9, undefined],
      [undefined, undefined],
    ]);
  });

  it("survives the place file's encoding", () => {
    const places = applySightScores(
      [sight("n1"), sight("n2")],
      new Map([
        ["n1", { score: 9 }],
        ["n2", { score: 2, sameAs: "n1" }],
      ]),
    );
    const file = decodePlaceFile(
      encodePlaceFile({
        format: PLACE_FILE_FORMAT,
        country: "kr",
        version: "2026-12-17",
        extractTimestamp: "2026-12-17T00:00:00Z",
        attribution: OSM_ATTRIBUTION,
        places,
        cities: [],
      }),
    );
    expect(file.places[1]).toMatchObject({ score: 2, sameAs: "n1" });
  });
});

describe("scoredCitiesIn", () => {
  it("finds listed cities by name and reports the missing ones", () => {
    const busan: PackagedCity = {
      id: "n10",
      place: "city",
      name: "부산광역시",
      zh: "釜山",
      ...BUSAN,
    };
    const { found, missing } = scoredCitiesIn("kr", [busan]);
    expect(found).toEqual([{ name: "釜山", city: busan }]);
    expect(missing).toHaveLength(SCORED_CITIES.kr.length - 1);
  });
});

describe("ranking with sight scores", () => {
  it("ranks a scored sight by its score, over a better covered one", () => {
    const famous = sight("n1", { sitelinks: 40, score: 3 });
    const village = sight("n2", { score: 9 });
    const { rank, fameOf } = createOsmRanking([famous, village]);
    expect(rank([famous, village], BUSAN)[0].id).toBe("n2");
    expect(fameOf(village)).toBeGreaterThan(fameOf(famous)!);
    expect(fameScore(sight("n3", { sitelinks: 40 }))).toBe(sightScore(40));
  });

  it("breaks ties between equal scores by coverage, never past a higher score", () => {
    const covered = sight("n1", { score: 8, sitelinks: 47 });
    const obscure = sight("n2", { score: 8, sitelinks: 8 });
    const higher = sight("n3", { score: 9 });
    const unscored = sight("n4", { sitelinks: 30 });
    const { fameOf } = createOsmRanking([covered, obscure, higher, unscored]);
    expect(fameOf(covered)).toBeGreaterThan(fameOf(obscure)!);
    expect(fameOf(obscure)).toBeGreaterThan(fameScore(obscure));
    expect(fameOf(sight("n5", { score: 8, sitelinks: 500 }))).toBeLessThan(
      fameOf(higher)!,
    );
    expect(fameOf(sight("n6", { score: 10, sitelinks: 500 }))).toBe(10);
    expect(fameOf(unscored)).toBe(sightScore(30));
  });

  it("offers places by score alone, coverage aside", () => {
    const covered = sight("n1", { score: 8, sitelinks: 47 });
    const named = sight("n2", { zh: "景點中文", score: 8, sitelinks: 0 });
    const { rank } = createOsmRanking([covered, named]);
    // Equal scores: the tie goes by names, as before, not coverage.
    expect(rank([covered, named], BUSAN)[0].id).toBe("n2");
  });

  it("drops a repeat unless nothing else answers", () => {
    const original = sight("n1", { score: 9 });
    const repeat = sight("n2", { name: "舊名", score: 9, sameAs: "n1" });
    const { rank } = createOsmRanking([original, repeat]);
    expect(rank([original, repeat], BUSAN).map((p) => p.id)).toEqual(["n1"]);
    expect(rank([repeat], BUSAN).map((p) => p.id)).toEqual(["n2"]);
  });
});
