import { describe, expect, it } from "vitest";

import { TOKYO } from "@tests/fixtures/osmPlaceFile";
import { fetchNearbyPlaceCandidates } from "@/lib/fetchCityRestaurants";
import type { NearbyQuery, PlaceSource } from "@/lib/placeSource";

import { createOsmPlaceSource } from "./osmPlaceSource";
import {
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  type PackagedPlace,
} from "./placeFile";
import { isVegetarianOnly } from "./vegetarianOnly";

// #646: trips with no diet asked for had vegetarian restaurants for most meals.

const eatery = (
  id: string,
  name: string,
  tags: Record<string, string> = {},
): PackagedPlace => ({
  id,
  name,
  lat: TOKYO.lat,
  lng: TOKYO.lng,
  categories: ["restaurants"],
  kind: { amenity: "restaurant" },
  tags,
});

describe("isVegetarianOnly", () => {
  it.each([
    ["vn", "Hum", { "diet:vegetarian": "only" }],
    ["jp", "T's", { "diet:vegan": "only" }],
    ["vn", "Quán Chay An Bình", {}],
    ["vn", "Chay vỉa hè", { "diet:vegan": "yes" }],
    ["th", "So Vegan", {}],
    ["my", "Restoran Sayur-Sayuran Merryland", {}],
    ["my", "Happy Vege", { "diet:vegetarian": "yes" }],
    ["hk", "大自然素食", {}],
    ["hk", "蓬瀛齋廚", {}],
    ["mo", "愛素食", { "diet:vegetarian": "yes" }],
    ["cz", "Zahradní veget", {}],
    ["it", "LOV Osteria Vegetariana", {}],
    ["it", "Punto Veg", {}],
    ["nl", "Het Vegetarisch Restaurant", {}],
  ])("in %s, %s is", (country, name, tags) => {
    expect(isVegetarianOnly(country, eatery("n1", name, tags))).toBe(true);
  });

  it.each([
    ["vn", "Phở 24", { "diet:vegetarian": "yes" }],
    ["vn", "Restaurant with vegetarian options", {}],
    ["vn", "Cơm Cháy", {}],
    ["it", "Ristorante Pizzeria Las Vegas", {}],
    // 「Vega」 is short for vegetarian, and here only a part of the menu.
    ["nl", "Sushi & Vega", { "diet:vegetarian": "yes" }],
    ["th", "Chay Talay Seafood", {}],
    ["th", "Kwan Non Vegetarian Restaurant", {}],
    ["hk", "素年", {}],
    ["jp", "大自然素食", {}],
  ])("in %s, %s is not", (country, name, tags) => {
    expect(isVegetarianOnly(country, eatery("n1", name, tags))).toBe(false);
  });
});

it("leaves cafés alone, which breakfast and snacks are picked from", () => {
  const cafe = { ...eatery("n1", "Vegan Café"), kind: { amenity: "cafe" } };
  expect(isVegetarianOnly("vn", cafe)).toBe(false);
});

describe("a restaurant search with vegetarianLast", () => {
  const source = createOsmPlaceSource([
    {
      format: PLACE_FILE_FORMAT,
      country: "vn",
      version: "2026-12-25",
      extractTimestamp: "2026-12-25T00:00:00Z",
      attribution: OSM_ATTRIBUTION,
      places: [
        eatery("n1", "Quán Chay", {
          cuisine: "vietnamese",
          "diet:vegetarian": "only",
        }),
        eatery("n2", "Quán Ăn", {
          cuisine: "vietnamese",
          "diet:vegetarian": "yes",
        }),
        eatery("n3", "Quán Ngon"),
        eatery("n4", "Quán Xưa"),
      ],
      cities: [],
    },
  ]);
  const search = async (vegetarianLast?: true) =>
    (await source.nearby({
      coords: TOKYO,
      types: ["restaurant"],
      radiusM: 1000,
      maxCount: 20,
      detail: "basic",
      match: "any",
      ...(vegetarianLast ? { vegetarianLast } : {}),
    }))!.map((p) => p.placeId);

  it("puts a vegetarian one after its equal, not one with vegetarian dishes", async () => {
    expect((await search(true)).slice(0, 2)).toEqual(["osm:n2", "osm:n1"]);
  });

  it("changes nothing without it", async () => {
    expect((await search()).slice(0, 2)).toEqual(["osm:n1", "osm:n2"]);
  });
});

describe("fetchNearbyPlaceCandidates", () => {
  const queryTo = async (name: "osm" | "google") => {
    let sent: NearbyQuery | undefined;
    const source = {
      name,
      nearby: async (q: NearbyQuery) => {
        sent = q;
        return [];
      },
    } as unknown as PlaceSource;
    await fetchNearbyPlaceCandidates(
      TOKYO,
      source,
      ["restaurant"],
      1000,
      20,
      "basic",
      "any",
      { vegetarianLast: true },
    );
    return sent;
  };

  it("asks only an OpenStreetMap source for vegetarianLast", async () => {
    expect(await queryTo("osm")).toHaveProperty("vegetarianLast", true);
    expect(await queryTo("google")).not.toHaveProperty("vegetarianLast");
  });
});
