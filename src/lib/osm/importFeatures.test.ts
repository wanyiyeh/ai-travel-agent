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

describe("religious land (ADR-0054)", () => {
  const temple = {
    "@type": "way",
    "@id": 1582902103,
    name: "Văn Miếu - Quốc Tử Giám",
    landuse: "religious",
    religion: "confucian",
    wikidata: "Q1202019",
  };

  it("is a place of worship in Vietnam when it has a Wikidata entry", () => {
    expect(featureToRow(feature(temple), "vn")).toMatchObject({
      table: "place",
      row: {
        id: "w1582902103",
        categories: ["worship"],
        kind: { amenity: "place_of_worship" },
      },
    });
    const { "@type": type, "@id": id, name, landuse } = temple;
    const unknown = { "@type": type, "@id": id, name, landuse };
    expect(featureToRow(feature(unknown), "vn")).toBeUndefined();
  });

  it("is one in Malaysia too, where 黑風洞 is mapped this way (#676)", () => {
    expect(featureToRow(feature(temple), "my")?.row).toMatchObject({
      categories: ["worship"],
    });
    expect(osmiumFilterExpressions("my")).toContain("nwr/landuse=religious");
  });

  it("keeps what other tags say it is", () => {
    const row = featureToRow(
      feature({ ...temple, historic: "castle" }),
      "vn",
    )?.row;
    expect(row).toMatchObject({
      categories: ["sights"],
      kind: { historic: "castle" },
    });
  });

  it("changes nothing for other countries", () => {
    for (const country of ["kr", "th"]) {
      expect(featureToRow(feature(temple), country)).toBeUndefined();
      expect(osmiumFilterExpressions(country)).toEqual(
        osmiumFilterExpressions(),
      );
    }
    expect(osmiumFilterExpressions("vn")).toContain("nwr/landuse=religious");
  });
});

describe("osmiumFilterExpressions", () => {
  it("takes Korea's 洞 boundaries as relations only (ADR-0041)", () => {
    expect(osmiumFilterExpressions()).toContain("r/admin_level=8");
  });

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

  // ADR-0041: 명동 is mapped only as its 洞's boundary (relation 3884091).
  describe("a boundary district", () => {
    const square: ExportedFeature["geometry"] = {
      type: "Polygon",
      coordinates: [
        [
          [126.98, 37.56],
          [126.99, 37.56],
          [126.99, 37.57],
          [126.98, 37.57],
          [126.98, 37.56],
        ],
      ],
    };
    const boundary = (
      extra: Record<string, string | number> = {},
      country = "kr",
    ) =>
      featureToRow(
        feature(
          {
            "@type": "relation",
            "@id": 3884091,
            name: "명동",
            boundary: "administrative",
            admin_level: "8",
            wikidata: "Q484407",
            ...extra,
          },
          square,
        ),
        country,
      );

    it("imports a Korean 洞 with a Wikidata entry, at its centre", () => {
      const row = boundary();
      expect(row).toEqual({
        table: "place",
        row: expect.objectContaining({
          id: "r3884091",
          kind: { boundary: "administrative" },
          tags: { wikidata: "Q484407" },
          categories: ["districts"],
        }),
      });
      expect(row?.row.lat).toBeCloseTo(37.565);
      expect(row?.row.lng).toBeCloseTo(126.985);
    });

    it("leaves out other levels, other countries and ones without an entry", () => {
      expect(boundary({ admin_level: "6" })).toBeUndefined();
      expect(boundary({}, "jp")).toBeUndefined();
      expect(boundary({ wikidata: "" })).toBeUndefined();
      expect(boundary({ boundary: "postal_code" })).toBeUndefined();
      // A boundary's own ways carry the same tags, and are not the area.
      expect(boundary({ "@type": "way" })).toBeUndefined();
    });

    it("stays what its other tags say it is", () => {
      expect(boundary({ place: "quarter" })?.row).toMatchObject({
        kind: { place: "quarter" },
        categories: ["districts"],
      });
      expect(boundary({ tourism: "attraction" })?.row).toMatchObject({
        kind: { tourism: "attraction" },
        categories: ["sights"],
      });
    });
  });

  // ADR-0043: 東大門設計廣場 is mapped only as a building with a Wikidata entry.
  describe("a landmark", () => {
    const building = (
      extra: Record<string, string | number> = {},
      country = "kr",
    ) =>
      featureToRow(
        feature({
          "@type": "relation",
          "@id": 10647068,
          name: "동대문디자인플라자",
          building: "public",
          architect: "Zaha Hadid",
          wikidata: "Q5295847",
          ...extra,
        }),
        country,
      );

    it("imports a Korean building with a Wikidata entry", () => {
      expect(building()).toEqual({
        table: "place",
        row: expect.objectContaining({
          id: "r10647068",
          kind: { building: "public" },
          tags: { wikidata: "Q5295847" },
          categories: ["landmarks"],
        }),
      });
    });

    it("leaves out other countries, unknown ones and buildings never visited", () => {
      expect(building({}, "th")).toBeUndefined();
      expect(building({ wikidata: "" })).toBeUndefined();
      expect(building({ building: "school" })).toBeUndefined();
      expect(building({ building: "hospital" })).toBeUndefined();
      expect(building({ building: "apartments" })).toBeUndefined();
      expect(building({ amenity: "police" })).toBeUndefined();
      expect(building({ amenity: "townhall" })).toBeUndefined();
      expect(building({ office: "government" })).toBeUndefined();
      expect(building({ railway: "signal_box" })).toBeUndefined();
      // A theatre or a library may be worth a visit: Claude's score decides.
      expect(building({ amenity: "theatre" })?.row).toMatchObject({
        categories: ["landmarks"],
      });
    });

    it("stays what its other tags say it is", () => {
      expect(building({ tourism: "museum" })?.row).toMatchObject({
        kind: { tourism: "museum" },
        categories: ["sights"],
      });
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

describe("malls that are a sight (#675)", () => {
  const mall = (name: string) =>
    feature({ "@type": "way", "@id": 744520551, name, shop: "mall" });

  it("imports 星耀樟宜 as a sight and a mall", () => {
    const row = featureToRow(mall("Jewel Changi Airport"), "sg");
    expect(row).toMatchObject({
      row: {
        kind: { shop: "mall", tourism: "attraction" },
        categories: ["sights", "shopping"],
      },
    });
  });

  it("leaves other malls and other countries as they were", () => {
    for (const row of [
      featureToRow(mall("VivoCity"), "sg"),
      featureToRow(mall("Jewel Changi Airport"), "jp"),
    ])
      expect(row).toMatchObject({
        row: { kind: { shop: "mall" }, categories: ["shopping"] },
      });
  });
});

describe("sights named by OSM id (#729)", () => {
  it("reads a Swiss summit from its station, linked to the mountain (#745)", () => {
    const station = feature({
      "@type": "node",
      "@id": 11184000039,
      name: "Pilatus Kulm",
      railway: "station",
      wikidata: "Q33511147",
    });
    expect(featureToRow(station, "ch")?.row).toMatchObject({
      categories: ["sights", "stations"],
      tags: { wikidata: "Q15265" },
    });
  });

  it("imports a Swiss peak only when named (#745)", () => {
    const peak = (id: number) =>
      feature({ "@type": "node", "@id": id, name: "Rigi", natural: "peak" });
    expect(featureToRow(peak(26864447), "ch")?.row).toMatchObject({
      categories: ["sights"],
    });
    expect(featureToRow(peak(1), "ch")).toBeUndefined();
  });

  const taiKwun = feature({
    "@type": "way",
    "@id": 591035975,
    name: "大館 Tai Kwun",
    amenity: "arts_centre",
    wikidata: "Q1",
  });
  const cableCar = (id: number) =>
    feature(
      { "@type": "way", "@id": id, name: "昂坪纜車", tourism: "attraction" },
      {
        type: "LineString",
        coordinates: [
          [113.901, 22.256],
          [113.921, 22.281],
          [113.939, 22.29],
        ],
      },
    );

  it("imports one whose own tags are not imported", () => {
    expect(featureToRow(taiKwun, "hk")).toMatchObject({
      table: "place",
      row: {
        id: "w591035975",
        kind: { amenity: "arts_centre", tourism: "attraction" },
        categories: ["sights"],
      },
    });
  });

  it("leaves other countries and other ids as they were", () => {
    expect(featureToRow(taiKwun, "jp")).toBeUndefined();
    const other = { ...taiKwun.properties, "@id": 2 };
    expect(featureToRow(feature(other), "hk")).toBeUndefined();
  });

  it("puts 昂坪纜車 at its 東涌 end, other lines at their middle", () => {
    expect(featureToRow(cableCar(26351045), "hk")?.row).toMatchObject({
      lat: 22.29,
      lng: 113.939,
    });
    expect(featureToRow(cableCar(3), "hk")?.row).toMatchObject({
      lat: 22.281,
      lng: 113.921,
    });
  });
});

// Story: 赫庫蘭尼姆 is tagged only historic=archaeological_site (#738).
describe("archaeological sites (#738)", () => {
  const site = (more: ExportedFeature["properties"] = {}) =>
    feature({
      "@type": "way",
      "@id": 351900172,
      name: "Scavi archeologici di Ercolano",
      historic: "archaeological_site",
      ...more,
    });

  it("is a sight in Italy when it has a Wikidata entry", () => {
    expect(featureToRow(site({ wikidata: "Q178813" }), "it")).toMatchObject({
      table: "place",
      row: {
        kind: { historic: "archaeological_site" },
        categories: ["sights"],
      },
    });
    expect(osmiumFilterExpressions("it")).toContain(
      "nwr/historic=archaeological_site",
    );
  });

  it("leaves out unknown ones and other countries", () => {
    expect(featureToRow(site(), "it")).toBeUndefined();
    expect(featureToRow(site({ wikidata: "Q178813" }), "kr")).toBeUndefined();
    expect(osmiumFilterExpressions("kr")).not.toContain(
      "nwr/historic=archaeological_site",
    );
  });

  it("keeps what other tags say it is", () => {
    expect(
      featureToRow(site({ wikidata: "Q1", amenity: "place_of_worship" }), "it"),
    ).toMatchObject({ row: { categories: ["worship"] } });
  });
});

// Story: Rialto's tags are on a relation osmium builds no shape from (#738).
describe("sights read from their outline (#738)", () => {
  const outline = feature({
    "@type": "way",
    "@id": 1287188470,
    building: "bridge",
  });

  it("imports the Rialto bridge from its outline", () => {
    expect(featureToRow(outline, "it")).toMatchObject({
      table: "place",
      row: {
        id: "w1287188470",
        names: { name: "Ponte di Rialto" },
        tags: { wikidata: "Q52505" },
        categories: ["sights"],
      },
    });
  });

  it("does nothing for other countries", () => {
    expect(featureToRow(outline, "jp")).toBeUndefined();
  });
});

// Story: 龐貝's OSM entry is a little covered double of the famous one (#738).
describe("corrected Wikidata entries (#738)", () => {
  const pompeii = feature({
    "@type": "way",
    "@id": 26707240,
    name: "Scavi archeologici di Pompei",
    tourism: "attraction",
    wikidata: "Q18222399",
  });

  it("links Pompeii to the famous entry", () => {
    expect(featureToRow(pompeii, "it")).toMatchObject({
      row: { id: "w26707240", tags: { wikidata: "Q43332" } },
    });
  });

  it("leaves other places and countries as they are", () => {
    const wikidata = { row: { tags: { wikidata: "Q18222399" } } };
    expect(featureToRow(pompeii, "jp")).toMatchObject(wikidata);
    const other = {
      ...pompeii,
      properties: { ...pompeii.properties, "@id": 1 },
    };
    expect(featureToRow(other, "it")).toMatchObject(wikidata);
  });
});

// Story: 西門町 is mapped as a village, and is a sight all the same (#773).
describe("a named sight mapped as a settlement", () => {
  const feature = (id: number) => ({
    type: "Feature" as const,
    geometry: {
      type: "Point" as const,
      coordinates: [121.507, 25.043] as [number, number],
    },
    properties: {
      "@type": "node",
      "@id": id,
      name: "西門町",
      place: "village",
    },
  });

  it("is a place, where any other village is a city", () => {
    expect(featureToRow(feature(2774537348), "tw")).toMatchObject({
      table: "place",
      row: { categories: ["sights"] },
    });
    expect(featureToRow(feature(1), "tw")?.table).toBe("city");
  });
});

// Story: Prague's 舊城廣場 is a sight, and the hundreds of other squares are
// not imported (#737).
describe("Czech sights OSM tags or links differently", () => {
  const square = (id: number, tags: Record<string, string> = {}) => ({
    type: "Feature" as const,
    geometry: {
      type: "Point" as const,
      coordinates: [14.421, 50.087] as [number, number],
    },
    properties: {
      "@type": "relation",
      "@id": id,
      name: "Staroměstské náměstí",
      place: "square",
      ...tags,
    },
  });

  it("imports a named square as a sight, and no other one", () => {
    expect(featureToRow(square(2362716), "cz")).toMatchObject({
      table: "place",
      row: { categories: ["sights"] },
    });
    expect(featureToRow(square(1), "cz")).toBeUndefined();
  });

  it("imports a named memorial as a sight, and no other one", () => {
    const memorial = (id: number) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [14.404, 50.0812] as [number, number],
      },
      properties: {
        "@type": "node",
        "@id": id,
        name: "Pomník obětem komunismu",
        historic: "memorial",
        memorial: "statue",
      },
    });
    expect(featureToRow(memorial(332431322), "cz")).toMatchObject({
      table: "place",
      row: { categories: ["sights"] },
    });
    expect(featureToRow(memorial(1), "cz")).toBeUndefined();
  });

  it("gives 協和廣場 the Wikidata entry OSM lacks", () => {
    expect(featureToRow(square(4104361), "cz")).toMatchObject({
      row: { tags: { wikidata: "Q43588968" } },
    });
  });

  it("links 布拉格國家劇院 to the theatre, not to its building", () => {
    const theatre = {
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [14.4137, 50.0812] as [number, number],
      },
      properties: {
        "@type": "way",
        "@id": 7649971,
        name: "Národní divadlo",
        amenity: "theatre",
        building: "civic",
        wikidata: "Q23042822",
      },
    };
    expect(featureToRow(theatre, "cz")).toMatchObject({
      row: { categories: ["landmarks"], tags: { wikidata: "Q732697" } },
    });
  });
});
