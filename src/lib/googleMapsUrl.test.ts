import { describe, expect, it } from "vitest";
import { buildItemMapsUrl, buildNearbySearchUrl } from "@/lib/googleMapsUrl";

describe("buildNearbySearchUrl", () => {
  it("searches around a point, so no Places call is needed", () => {
    expect(buildNearbySearchUrl("supermarket", 35.69, 139.7)).toBe(
      "https://www.google.com/maps/search/supermarket/@35.69,139.7,16z",
    );
  });
});

describe("buildItemMapsUrl", () => {
  it("opens a Google place by its place ID", () => {
    expect(buildItemMapsUrl({ placeId: "ChIJ-x", name: "淺草寺" })).toBe(
      "https://www.google.com/maps/place/?q=place_id:ChIJ-x",
    );
  });

  it("searches an OSM place's local name at its coordinates, having no Google ID (#479)", () => {
    expect(
      buildItemMapsUrl({
        placeId: "osm:w1",
        name: "淺草寺",
        originalName: "浅草寺",
        lat: 35.7148,
        lng: 139.7967,
      }),
    ).toBe(
      `https://www.google.com/maps/search/${encodeURIComponent("浅草寺")}/@35.7148,139.7967,17z`,
    );
    expect(buildItemMapsUrl({ placeId: "osm:w1", name: "淺草寺" })).toBe(
      `https://www.google.com/maps/search/${encodeURIComponent("淺草寺")}`,
    );
  });
});
