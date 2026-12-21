import { describe, expect, it } from "vitest";

import {
  categoriesOf,
  featureToRow,
  osmiumFilterExpressions,
  representativePoint,
  type ExportedFeature,
} from "@/lib/osm/importFeatures";

const feature = (
  properties: ExportedFeature["properties"],
  geometry: ExportedFeature["geometry"] = {
    type: "Point",
    coordinates: [139.7, 35.6],
  },
): ExportedFeature => ({ type: "Feature", geometry, properties });

describe("osmiumFilterExpressions", () => {
  it("covers every category tag once per key, plus settlements", () => {
    const expressions = osmiumFilterExpressions();
    const amenity = expressions.find((e) => e.startsWith("nwr/amenity="));
    expect(amenity?.split("=")[1].split(",")).toEqual(
      expect.arrayContaining([
        "restaurant",
        "cafe",
        "bar",
        "place_of_worship",
        "fast_food",
      ]),
    );
    expect(
      expressions.filter((e) => e.startsWith("nwr/amenity=")),
    ).toHaveLength(1);
    const place = expressions.filter((e) => e.startsWith("nwr/place="));
    expect(place).toHaveLength(1);
    expect(place[0].split("=")[1].split(",")).toEqual(
      expect.arrayContaining([
        "city",
        "town",
        "village",
        "neighbourhood",
        "quarter",
      ]),
    );
  });
});

describe("categoriesOf", () => {
  it("puts a place in every category its tags match", () => {
    expect(categoriesOf({ amenity: "cafe" })).toEqual(["cafes"]);
    expect(categoriesOf({ tourism: "attraction", historic: "castle" })).toEqual(
      ["sights"],
    );
    expect(categoriesOf({ tourism: "hotel", amenity: "restaurant" })).toEqual([
      "restaurants",
      "lodging",
    ]);
    expect(categoriesOf({ amenity: "parking" })).toEqual([]);
  });
});

describe("representativePoint", () => {
  it("uses the centroid of an area, not its first corner", () => {
    const square: [number, number][] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ];
    expect(
      representativePoint({ type: "Polygon", coordinates: [square] }),
    ).toEqual([1, 1]);
  });

  it("uses the largest part of a multipolygon", () => {
    const small: [number, number][] = [
      [10, 10],
      [11, 10],
      [11, 11],
      [10, 11],
      [10, 10],
    ];
    const large: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0],
    ];
    expect(
      representativePoint({
        type: "MultiPolygon",
        coordinates: [[small], [large]],
      }),
    ).toEqual([2, 2]);
  });

  it("uses the middle vertex of a line", () => {
    expect(
      representativePoint({
        type: "LineString",
        coordinates: [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
      }),
    ).toEqual([1, 1]);
  });
});

describe("featureToRow", () => {
  it("keeps names, kind and the useful tags of a place", () => {
    const row = featureToRow(
      feature({
        "@type": "node",
        "@id": 42,
        name: "浅草寺",
        "name:en": "Senso-ji",
        amenity: "place_of_worship",
        religion: "buddhist",
        wikidata: "Q1",
        "source:name": "survey",
      }),
    );
    expect(row).toEqual({
      table: "place",
      row: {
        id: "n42",
        lat: 35.6,
        lng: 139.7,
        names: { name: "浅草寺", "name:en": "Senso-ji" },
        kind: { amenity: "place_of_worship" },
        tags: { religion: "buddhist", wikidata: "Q1" },
        categories: ["worship"],
      },
    });
  });

  it("imports a named area only with a Wikidata entry (ADR-0034)", () => {
    const area = (extra: Record<string, string>) =>
      featureToRow(
        feature({
          "@type": "node",
          "@id": 7,
          name: "인사동",
          place: "quarter",
          ...extra,
        }),
      );
    expect(area({ wikidata: "Q488678" })).toEqual({
      table: "place",
      row: expect.objectContaining({
        kind: { place: "quarter" },
        categories: ["districts"],
      }),
    });
    expect(area({})).toBeUndefined();
    // Another category still brings it in.
    expect(area({ tourism: "attraction" })?.row).toMatchObject({
      categories: ["sights"],
    });
  });

  it("keeps a settlement a city, not a district", () => {
    const row = featureToRow(
      feature({
        "@type": "node",
        "@id": 8,
        name: "鎌倉市",
        place: "city",
        wikidata: "Q1",
      }),
    );
    expect(row?.table).toBe("city");
  });

  it("prefixes ways and relations", () => {
    const at = (type: string) =>
      featureToRow(
        feature({ "@type": type, "@id": 7, name: "x", leisure: "park" }),
      )?.row.id;
    expect([at("way"), at("relation")]).toEqual(["w7", "r7"]);
  });

  it("makes settlements city rows", () => {
    expect(
      featureToRow(
        feature({
          "@type": "node",
          "@id": 1,
          name: "東京都",
          place: "city",
          population: 14000000,
        }),
      ),
    ).toEqual({
      table: "city",
      row: {
        id: "n1",
        place: "city",
        lat: 35.6,
        lng: 139.7,
        names: { name: "東京都" },
        population: "14000000",
      },
    });
  });

  it("drops what the app can't use", () => {
    // Unnamed, a way's tagged node of another kind, no geometry.
    expect(
      featureToRow(feature({ "@type": "node", "@id": 1, amenity: "cafe" })),
    ).toBe(undefined);
    expect(
      featureToRow(
        feature({ "@type": "node", "@id": 1, name: "x", highway: "crossing" }),
      ),
    ).toBe(undefined);
    expect(
      featureToRow({
        type: "Feature",
        geometry: null,
        properties: { "@type": "node", "@id": 1, name: "x", amenity: "cafe" },
      }),
    ).toBe(undefined);
  });
});
