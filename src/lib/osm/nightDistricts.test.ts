import { describe, expect, it } from "vitest";

import {
  nightDistrictShortlist,
  nightDistrictsPrompt,
  readNightDistricts,
} from "./nightDistricts";
import {
  decodePlaceFile,
  encodePlaceFile,
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  type PackagedPlace,
} from "./placeFile";
import {
  DISTRICT_MIN_SCORE,
  NIGHT_DISTRICT_TYPE,
  placeTypesOf,
} from "./placeTypes";
import {
  applySightScores,
  mergeCityScores,
  SHORTLIST_RADIUS_KM,
} from "./sightScores";

const TOKYO = { lat: 35.6812, lng: 139.7671 };

function district(id: string, overrides: Partial<PackagedPlace> = {}) {
  return {
    id,
    name: `街區${id}`,
    lat: TOKYO.lat,
    lng: TOKYO.lng,
    categories: ["districts"],
    kind: { place: "quarter" },
    tags: { wikidata: `Q${id}` },
    sitelinks: 3,
    score: 8,
    ...overrides,
  } satisfies PackagedPlace;
}

describe("night districts (ADR-0035)", () => {
  it("are night only as a district sight or a plain attraction", () => {
    expect(placeTypesOf(district("n1", { night: true }))).toContain(
      NIGHT_DISTRICT_TYPE,
    );
    expect(placeTypesOf(district("n1"))).not.toContain(NIGHT_DISTRICT_TYPE);
    // Not a sight, so not on a trip at all.
    expect(
      placeTypesOf(
        district("n1", { night: true, score: DISTRICT_MIN_SCORE - 1 }),
      ),
    ).not.toContain(NIGHT_DISTRICT_TYPE);
    // 新宿ゴールデン街 and 思い出横丁 are mapped as plain attractions.
    for (const kind of <Record<string, string>[]>[
      { tourism: "attraction" },
      { place: "locality", tourism: "attraction" },
    ]) {
      expect(placeTypesOf(district("n1", { night: true, kind }))).toContain(
        NIGHT_DISTRICT_TYPE,
      );
    }
    // A mark on any other kind of place means nothing.
    for (const kind of <Record<string, string>[]>[
      { tourism: "museum" },
      { tourism: "attraction", amenity: "place_of_worship" },
    ]) {
      expect(placeTypesOf(district("n1", { night: true, kind }))).not.toContain(
        NIGHT_DISTRICT_TYPE,
      );
    }
  });

  it("asks about the city's district sights and plain attractions", () => {
    const far = SHORTLIST_RADIUS_KM / 111 + 0.1;
    const list = nightDistrictShortlist(
      [
        district("n3"),
        district("n1"),
        district("n2", { score: DISTRICT_MIN_SCORE - 1 }),
        district("n4", { lat: TOKYO.lat + far }),
        district("n5", { kind: { tourism: "attraction" } }),
        // Unscored: not on the shortlist that reaches trips.
        district("n6", { kind: { tourism: "attraction" }, score: undefined }),
        // A little-known one is not worth an evening (飛田新地 scored 2).
        district("n8", {
          kind: { tourism: "attraction" },
          score: DISTRICT_MIN_SCORE - 1,
        }),
        district("n7", { kind: { tourism: "museum" } }),
      ],
      TOKYO,
    );
    expect(list.map((p) => p.id)).toEqual(["n1", "n3", "n5"]);
  });

  it("sends OpenStreetMap names inside the untrusted wrapper", () => {
    const prompt = nightDistrictsPrompt("東京", [
      district("n1", { name: "ゴールデン街", zh: "黃金街" }),
    ]);
    expect(prompt).toContain("1. 黃金街 / ゴールデン街");
    expect(prompt).toContain("東京");
    expect(prompt).toMatch(/<user_input>[\s\S]*ゴールデン街/);
  });

  it("reads back only night answers about the list", () => {
    const list = [district("n1"), district("n2")];
    const night = readNightDistricts(list, {
      places: [
        { n: 1, night: true },
        { n: 2, night: false },
        { n: 9, night: true },
      ],
    });
    expect([...night]).toEqual(["n1"]);
  });

  it("keeps the mark through merging, applying and the file's encoding", () => {
    const places = [
      district("n1", { score: undefined }),
      district("w1", { score: undefined, tags: { wikidata: "Qn1" } }),
      district("n2", { score: undefined, night: true }),
    ];
    const merged = mergeCityScores(places, [
      {
        center: TOKYO,
        // A repeat too far off is dropped, but not the night mark.
        scores: { n1: { score: 8, night: true, sameAs: "n9" } },
      },
    ]);
    const applied = applySightScores(places, merged);
    expect(applied.map((p) => [p.id, p.score, p.night])).toEqual([
      ["n1", 8, true],
      // The same Wikidata item shares the mark.
      ["w1", 8, true],
      // An old mark goes with the old score.
      ["n2", undefined, undefined],
    ]);
    const file = decodePlaceFile(
      encodePlaceFile({
        format: PLACE_FILE_FORMAT,
        country: "jp",
        version: "2026-12-20",
        extractTimestamp: "2026-12-20T00:00:00Z",
        attribution: OSM_ATTRIBUTION,
        places: applied,
        cities: [],
      }),
    );
    expect(file.places[0].night).toBe(true);
  });
});
