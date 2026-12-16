import { describe, expect, it, vi } from "vitest";
import type { OsmPlaceCandidate } from "@/lib/experimental/osmPlaceSource";
import {
  EVAL_CATEGORIES,
  type EvalCity,
  type EvalDeps,
  type GoogleEvalPlace,
  evaluateCity,
  formatReport,
  mustSeeHitRate,
  namesMatch,
  normalizeName,
  osmCoverage,
  osmNames,
  parseGoogleNearby,
  spearman,
} from "@/lib/experimental/placeSourceEval";

const osm = (
  id: number,
  name: string,
  lat: number,
  lng: number,
  extra: Partial<OsmPlaceCandidate["osm"]> = {},
): OsmPlaceCandidate => ({
  name,
  placeId: `osm:node/${id}`,
  lat,
  lng,
  address: "",
  types: [],
  osm: { names: { name }, ...extra },
});

const google = (
  id: string,
  name: string,
  lat: number,
  lng: number,
  userRatingCount?: number,
): GoogleEvalPlace => ({
  placeId: id,
  name,
  nameLanguage: "zh-TW",
  lat,
  lng,
  ...(userRatingCount !== undefined ? { userRatingCount } : {}),
  hasOpeningHours: true,
  hasWebsite: false,
});

describe("normalizeName / namesMatch", () => {
  it("folds case, width, spaces and punctuation", () => {
    expect(normalizeName("Tokyo  Tower")).toBe(
      normalizeName("ＴＯＫＹＯ・tower"),
    );
  });

  it("matches equal names and long containment, not short containment", () => {
    expect(namesMatch(["淺草寺"], ["Sensō-ji", "淺草寺"])).toBe(true);
    expect(namesMatch(["東京晴空塔"], ["東京晴空塔 Tokyo Skytree"])).toBe(true);
    expect(namesMatch(["明洞"], ["明洞聖堂"])).toBe(false);
    expect(namesMatch(["明洞"], ["明洞"])).toBe(true);
  });
});

describe("osmNames", () => {
  it("collects every name tag once", () => {
    const c = osm(1, "浅草寺", 0, 0);
    c.osm.names = {
      name: "浅草寺",
      "name:en": "Sensō-ji",
      "name:zh": "浅草寺",
    };
    expect(osmNames(c).sort()).toEqual(["Sensō-ji", "浅草寺"].sort());
  });
});

describe("mustSeeHitRate", () => {
  const mustSee = [
    {
      id: "Senso-ji",
      names: ["淺草寺", "浅草寺"],
      lat: 35.7148,
      lng: 139.7967,
    },
    {
      id: "Tokyo Tower",
      names: ["東京鐵塔", "東京タワー"],
      lat: 35.6586,
      lng: 139.7454,
    },
  ];

  it("needs both a name match and nearness", () => {
    const pool = [
      osm(1, "浅草寺", 35.7147, 139.7966),
      // Right name, wrong city: 東京タワー far away does not count.
      osm(2, "東京タワー", 34.0, 135.0),
    ];
    expect(mustSeeHitRate(mustSee, pool, osmNames)).toEqual({
      hits: 1,
      total: 2,
      missed: ["Tokyo Tower"],
    });
  });
});

describe("spearman", () => {
  it("is 1 for the same order and -1 for the reverse", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1);
  });

  it("averages ties", () => {
    expect(spearman([1, 1, 2], [1, 2, 3])).toBeCloseTo(0.866, 3);
  });

  it("is undefined with too few pairs or no spread", () => {
    expect(spearman([1, 2], [1, 2])).toBeUndefined();
    expect(spearman([5, 5, 5], [1, 2, 3])).toBeUndefined();
  });
});

describe("parseGoogleNearby", () => {
  it("keeps what the comparison reads and drops incomplete places", () => {
    expect(
      parseGoogleNearby({
        places: [
          {
            id: "g1",
            displayName: { text: "淺草寺", languageCode: "zh-TW" },
            location: { latitude: 1, longitude: 2 },
            userRatingCount: 100,
            regularOpeningHours: { periods: [] },
          },
          { id: "g2", displayName: { text: "no location" } },
        ],
      }),
    ).toEqual([
      {
        placeId: "g1",
        name: "淺草寺",
        nameLanguage: "zh-TW",
        lat: 1,
        lng: 2,
        userRatingCount: 100,
        hasOpeningHours: true,
        hasWebsite: false,
      },
    ]);
  });
});

describe("osmCoverage", () => {
  it("counts each tag's presence", () => {
    const a = osm(1, "A", 0, 0, { wikidata: "Q1", openingHours: "24/7" });
    a.osm.names["name:zh-Hant"] = "甲";
    const b = osm(2, "B", 0, 0, { website: "https://example.org" });
    b.osm.names["name:zh"] = "乙";
    expect(osmCoverage([a, b])).toEqual({
      count: 2,
      zhName: 2,
      zhHantName: 1,
      openingHours: 1,
      website: 1,
      wikidata: 1,
    });
  });
});

describe("osmCoverage with a Chinese local name", () => {
  it("counts the plain name tag only where it is Traditional Chinese", () => {
    const pool = [osm(1, "龍山寺", 0, 0)];
    expect(osmCoverage(pool).zhHantName).toBe(0);
    expect(osmCoverage(pool, true)).toMatchObject({ zhName: 1, zhHantName: 1 });
  });
});

describe("evaluateCity", () => {
  const city: EvalCity = {
    key: "tokyo",
    center: { lat: 35.68, lng: 139.76 },
    mustSee: [
      {
        id: "Senso-ji",
        names: ["淺草寺", "浅草寺"],
        lat: 35.7148,
        lng: 139.7967,
      },
      {
        id: "Tokyo Tower",
        names: ["東京鐵塔", "東京タワー"],
        lat: 35.6586,
        lng: 139.7454,
      },
    ],
  };
  const tower = osm(2, "東京タワー", 35.6586, 139.7454, { wikidata: "Q2" });
  tower.osm.names["name:zh"] = "東京鐵塔";
  const temple = osm(1, "浅草寺", 35.7148, 139.7967, { wikidata: "Q1" });
  const park = osm(3, "上野公園", 35.7156, 139.7745, { wikidata: "Q3" });

  const fakeOsm: EvalDeps["fetchOsm"] = async (_c, types) =>
    types.includes("place_of_worship")
      ? [temple]
      : types.includes("tourist_attraction")
        ? [tower, park]
        : types.includes("restaurant")
          ? undefined // Overpass failed for restaurants.
          : [];

  it("reports OSM alone without touching Google or Wikidata", async () => {
    const fetchSitelinks = vi.fn<EvalDeps["fetchSitelinks"]>();
    const report = await evaluateCity(city, {
      fetchOsm: fakeOsm,
      fetchSitelinks,
    });
    // Sitelinks only serve the comparison with Google.
    expect(fetchSitelinks).not.toHaveBeenCalled();
    expect(report.sitelinksFailed).toBe(false);
    expect(report.mustSee.osm).toMatchObject({ hits: 1, missed: ["Senso-ji"] });
    expect(report.mustSee.osmWithExtra).toMatchObject({ hits: 2, missed: [] });
    expect(report.mustSee.google).toBeUndefined();
    expect(report.popularity).toBeUndefined();
    const byKey = Object.fromEntries(report.categories.map((c) => [c.key, c]));
    expect(byKey.sights.osm?.count).toBe(2);
    expect(byKey.sights.unmappedTypes).toEqual([
      "historical_landmark",
      "observation_deck",
    ]);
    // A failure is reported as one, not as zero places.
    expect(byKey.restaurants.osm).toBeUndefined();
    expect(formatReport([report])).toContain("| restaurants | failed");
  });

  it("compares Google in memory: matches, hit rate and Spearman", async () => {
    const fetchGoogle = vi.fn<NonNullable<EvalDeps["fetchGoogle"]>>(
      async (_c, types) =>
        types.includes("tourist_attraction")
          ? [
              google("g1", "淺草寺", 35.7149, 139.7968, 300),
              google("g2", "東京鐵塔", 35.6587, 139.7455, 200),
              google("g3", "上野恩賜公園", 35.7157, 139.7746, 100),
              google("g4", "某間不在 OSM 的店", 35.7, 139.7, 50),
            ]
          : types.includes("museum")
            ? [google("g1", "淺草寺", 35.7149, 139.7968, 300)]
            : [],
    );
    const report = await evaluateCity(city, {
      fetchOsm: fakeOsm,
      fetchSitelinks: async () =>
        new Map([
          ["Q1", 90],
          ["Q2", 60],
          ["Q3", 30],
        ]),
      fetchGoogle,
    });
    // One Google call per entry in each category's googleCalls.
    expect(fetchGoogle).toHaveBeenCalledTimes(
      EVAL_CATEGORIES.reduce((n, c) => n + c.googleCalls.length, 0),
    );
    const sights = report.categories.find((c) => c.key === "sights");
    // g1 appears in both sight calls but counts once. Only 東京鐵塔 matches:
    // 上野恩賜公園 ≠ 上野公園, and Google's 淺草寺 is not OSM's Japanese 浅草寺
    // (no shared name tag), a real gap the report should show.
    expect(sights?.google?.count).toBe(4);
    expect(sights?.googleInOsm).toEqual({ matched: 1, total: 4 });
    expect(report.mustSee.google).toMatchObject({ hits: 2, total: 2 });
    expect(report.popularity).toEqual({ pairs: 1 });

    const text = formatReport([report]);
    // Statistics only: no Google name reaches the report.
    expect(text).not.toContain("某間不在 OSM 的店");
    expect(text).not.toContain("上野恩賜公園");
  });

  it("marks sitelinks as failed instead of treating them as zero", async () => {
    const report = await evaluateCity(city, {
      fetchOsm: fakeOsm,
      fetchSitelinks: async () => undefined,
      fetchGoogle: async () => [google("g1", "淺草寺", 35.7149, 139.7968, 1)],
    });
    expect(report.sitelinksFailed).toBe(true);
    expect(report.popularity).toBeUndefined();
  });
});
