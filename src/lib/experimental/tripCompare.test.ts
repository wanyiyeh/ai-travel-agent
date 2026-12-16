import { describe, expect, it } from "vitest";

import {
  comparePage,
  googleNamesOf,
  mapsUrl,
  tripStats,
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
