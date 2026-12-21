import { describe, expect, it } from "vitest";

import type { OsmPlace } from "@/lib/experimental/osmGoogleFetch";
import {
  comparePage,
  googleNamesOf,
  mapsUrl,
  osmLocalNameOf,
  tripStats,
  unreadableOsmPlaces,
  withTranslatedNames,
  type CityComparison,
  type TripDay,
} from "@/lib/experimental/tripCompare";

const MUST_SEE = [
  { id: "Senso-ji", names: ["淺草寺"], lat: 35.7148, lng: 139.7967 },
  { id: "Tokyo Tower", names: ["東京鐵塔"], lat: 35.6586, lng: 139.7454 },
];
const DAYS: TripDay[] = [
  {
    day: 1,
    stops: [
      { name: "淺草寺", placeId: "a", lat: 35.7148, lng: 139.7967 },
      // The right name, the wrong side of the country.
      { name: "東京鐵塔", placeId: "b", lat: 34.7, lng: 135.5 },
    ],
    meals: { breakfast: { name: "タリーズ" }, lunch: { name: "壽司店" } },
    accommodation: { name: "飯店" },
  },
  { day: 2, stops: [], meals: {}, accommodation: { name: "飯店" } },
];

describe("tripStats", () => {
  it("counts must-sees by name and place, empty meals and unreadable names", () => {
    expect(tripStats(DAYS, MUST_SEE, googleNamesOf)).toEqual({
      mustSee: ["Senso-ji"],
      stops: 2,
      emptyMeals: 4,
      named: 5,
      unreadable: 1,
    });
  });

  it("lets a long sight be matched farther along it (#490)", () => {
    const stream = {
      id: "Cheonggyecheon",
      names: ["清溪川"],
      lat: 37.569,
      lng: 126.9787,
    };
    // OSM's 清溪川公園 point, 1.27 km east of ours.
    const days: TripDay[] = [
      { stops: [{ name: "清溪川公園", lat: 37.56894, lng: 126.99309 }] },
    ];
    expect(tripStats(days, [stream], googleNamesOf).mustSee).toEqual([]);
    expect(
      tripStats(days, [{ ...stream, maxKm: 3 }], googleNamesOf).mustSee,
    ).toEqual(["Cheonggyecheon"]);
  });
});

describe("mapsUrl", () => {
  it("encodes the name and adds a place id only when given", () => {
    const url = new URL(mapsUrl("A&B 店", "ChIJ1"));
    expect(url.searchParams.get("query")).toBe("A&B 店");
    expect(url.searchParams.get("query_place_id")).toBe("ChIJ1");
    expect(mapsUrl("x")).not.toContain("query_place_id");
  });
});

describe("comparePage", () => {
  const city = (over: Partial<CityComparison> = {}): CityComparison => ({
    key: "tokyo",
    title: "東京",
    localName: "東京",
    mustSeeTotal: 2,
    osm: {
      state: "ready",
      days: [{ stops: [{ name: "<img src=x>", placeId: "n1" }] }],
      stats: tripStats([], MUST_SEE, googleNamesOf),
    },
    google: {
      state: "ready",
      days: DAYS,
      stats: tripStats(DAYS, MUST_SEE, googleNamesOf),
    },
    localNameOf: () => "浅草寺",
    ...over,
  });

  it("escapes place names", () => {
    const html = comparePage([city()], { fakeGoogle: false });
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;img src=x&gt;");
  });

  it("credits each source wherever its places are shown", () => {
    const html = comparePage([city()], { fakeGoogle: false });
    // The totals and two days, on each side.
    expect(html.match(/alt="Google Maps"/g)).toHaveLength(3);
    expect(html.match(/OpenStreetMap contributors/g)).toHaveLength(3);
  });

  it("never sends an OSM id to Google Maps", () => {
    const html = comparePage([city()], { fakeGoogle: false });
    expect(html).not.toContain("query_place_id=n1");
    expect(html).toContain("query_place_id=a");
  });

  it("refreshes only while something is still being generated", () => {
    const waiting = city({ google: { state: "pending" } });
    expect(comparePage([waiting], { fakeGoogle: true })).toContain("refresh");
    expect(comparePage([city()], { fakeGoogle: true })).not.toContain(
      "refresh",
    );
  });
});

describe("translated OSM names", () => {
  const place = (id: string, names: Record<string, string>): OsmPlace => ({
    id,
    lat: 0,
    lng: 0,
    names,
    kind: {},
    tags: {},
  });
  const places = [
    place("n1", { name: "浅草寺" }),
    place("n2", { name: "すし処", "name:en": "Sushi" }),
    place("n3", { name: "東京タワー" }),
  ];
  const days: TripDay[] = [
    {
      stops: [
        { name: "浅草寺", placeId: "n1" },
        { name: "東京タワー", placeId: "n3" },
      ],
      meals: { lunch: { name: "すし処", placeId: "n2" }, dinner: undefined },
      accommodation: { name: "浅草寺", placeId: "n1" },
    },
  ];

  it("shows translated names on the trip as generated", () => {
    const shown = withTranslatedNames(
      days,
      new Map([
        ["n1", "淺草寺"],
        ["n3", "東京鐵塔"],
      ]),
    );
    expect(shown[0].stops?.map((s) => s.name)).toEqual(["淺草寺", "東京鐵塔"]);
    expect(shown[0].meals?.lunch?.name).toBe("すし処");
    expect(shown[0].accommodation?.name).toBe("淺草寺");
    expect(days[0].stops?.[0].name).toBe("浅草寺");
  });

  it("puts the local name under a translated one only", () => {
    const localNameOf = osmLocalNameOf(places, new Map([["n1", "淺草寺"]]));
    expect(localNameOf({ name: "淺草寺", placeId: "n1" })).toBe("浅草寺");
    // A lodging listed by its area keeps its untranslated hotel unmentioned.
    expect(localNameOf({ name: "歌舞伎町", placeId: "n3" })).toBeUndefined();
  });

  it("lists each place still shown in kana or hangul once", () => {
    const shown = withTranslatedNames(days, new Map([["n1", "淺草寺"]]));
    expect(unreadableOsmPlaces(shown, places)).toEqual([
      { place: places[2], group: "sight" },
      { place: places[1], group: "restaurant" },
    ]);
  });
});
