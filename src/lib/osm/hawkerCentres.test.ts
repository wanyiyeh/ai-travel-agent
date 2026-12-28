import { describe, expect, it } from "vitest";

import { TOKYO } from "@tests/fixtures/osmPlaceFile";
import { fitsMainMeal } from "@/lib/cafeMealSlots";
import { isFoodPlace } from "@/lib/foodPlace";

import {
  featureToRow,
  osmiumFilterExpressions,
  type ExportedFeature,
} from "./importFeatures";
import { kindLineOf } from "./kindLine";
import { createOsmPlaceSource } from "./osmPlaceSource";
import { OSM_ATTRIBUTION, PLACE_FILE_FORMAT } from "./placeFile";
import { isFood, placeTypesOf } from "./placeTypes";
import { createOsmRanking } from "./ranking";

const feature = (properties: Record<string, string>): ExportedFeature => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [103.85, 1.28] },
  properties: { "@type": "node", "@id": 1, ...properties },
});
const foodCourt = (name: string, tags: Record<string, string> = {}) =>
  feature({ name, amenity: "food_court", ...tags });
const placeIn = (country: string, f: ExportedFeature) => {
  const row = featureToRow(f, country);
  return row?.table === "place" ? row.row : undefined;
};

// Story: a trip to Singapore eats at hawker centres, not mall food halls (#687).
describe("hawker centres", () => {
  it.each([
    "Maxwell Food Center",
    "Newton Food Centre",
    "Punggol Coast Hawker Centre",
    "Tanglin Halt Market",
    "Satay by the Bay",
    "Makansutra Gluttons Bay",
  ])("imports %s as a place to eat", (name) => {
    const place = placeIn("sg", foodCourt(name));
    expect(place).toMatchObject({
      categories: ["restaurants"],
      kind: { amenity: "hawker_centre" },
    });
    const types = placeTypesOf(place!);
    expect(types).toEqual(["food_court", "restaurant"]);
    expect(isFood(place!)).toBe(true);
    expect(isFoodPlace({ types })).toBe(true);
    expect(fitsMainMeal({ types })).toBe(true);
    expect(kindLineOf(place!)).toBe("熟食中心");
  });

  it("imports one whose name doesn't say it when it has a Wikidata entry", () => {
    expect(
      placeIn("sg", foodCourt("Lau Pa Sat", { wikidata: "Q7697795" })),
    ).toBeDefined();
  });

  it.each([
    "Kopitiam",
    "Food Republic",
    "Happy Hawkers",
    "Hawkers' Street",
    "Kim San Leng Food Centre",
    "Tangs Market",
    "MarketPlace @ Expo",
  ])("leaves out %s", (name) => {
    expect(placeIn("sg", foodCourt(name))).toBeUndefined();
  });

  it("changes nothing for other countries", () => {
    for (const country of ["jp", "kr", "th", "vn"]) {
      expect(placeIn(country, foodCourt("Night Market"))).toBeUndefined();
      expect(
        placeIn(country, foodCourt("Market", { tourism: "attraction" })),
      ).toMatchObject({
        categories: ["sights"],
        kind: { amenity: "food_court", tourism: "attraction" },
      });
      expect(osmiumFilterExpressions(country).join()).not.toContain(
        "food_court",
      );
    }
    expect(osmiumFilterExpressions("sg")).toContain("nwr/amenity=food_court");
  });

  it("comes up as local food, ahead of a restaurant as well known", async () => {
    const at = { lat: TOKYO.lat, lng: TOKYO.lng, categories: [] };
    const source = createOsmPlaceSource([
      {
        format: PLACE_FILE_FORMAT,
        country: "sg",
        version: "2026-12-26",
        extractTimestamp: "2026-12-26T00:00:00Z",
        attribution: OSM_ATTRIBUTION,
        cities: [],
        places: [
          { ...at, id: "n1", name: "A", kind: { amenity: "restaurant" } },
          { ...at, id: "n2", name: "B", kind: { amenity: "hawker_centre" } },
        ],
      },
    ]);
    const found = await source.nearby({
      coords: TOKYO,
      types: ["restaurant"],
      radiusM: 1000,
      maxCount: 20,
      detail: "basic",
      match: "any",
    });
    expect(found?.map((p) => p.name)).toEqual(["B", "A"]);
  });

  it("comes before a restaurant with more tags filled in (#675)", () => {
    const at = {
      lat: TOKYO.lat,
      lng: TOKYO.lng,
      categories: ["restaurants" as const],
    };
    const tagged = {
      ...at,
      id: "n1",
      name: "A",
      kind: { amenity: "restaurant" },
      tags: { cuisine: "italian", opening_hours: "24/7" },
    };
    const hawker = {
      ...at,
      id: "n2",
      name: "B",
      kind: { amenity: "hawker_centre" },
    };
    const all = [tagged, hawker];
    const { rank } = createOsmRanking(all, (p) => p === hawker);
    expect(rank(all, TOKYO).map((p) => p.name)).toEqual(["B", "A"]);
  });
});

describe("a tourism tag with several values (#687)", () => {
  const flyer = feature({
    name: "Singapore Flyer",
    tourism: "attraction;theme_park",
  });

  it("is read by the first value we know, in Singapore", () => {
    expect(placeIn("sg", flyer)).toMatchObject({
      categories: ["sights"],
      kind: { tourism: "attraction" },
    });
    expect(osmiumFilterExpressions("sg")).toContain("nwr/tourism=*;*");
  });

  it("still isn't imported elsewhere", () => {
    expect(placeIn("jp", flyer)).toBeUndefined();
    expect(osmiumFilterExpressions("jp")).not.toContain("nwr/tourism=*;*");
  });
});
