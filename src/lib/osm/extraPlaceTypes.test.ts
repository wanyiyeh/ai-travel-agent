import { describe, expect, it } from "vitest";

import {
  EXTRA_TYPE_RULES,
  extraFilterExpressions,
} from "@/lib/osm/extraPlaceTypes";
import {
  featureToRow,
  osmiumFilterExpressions,
  type ImportedPlace,
} from "@/lib/osm/importFeatures";

type Tags = Record<string, string>;

const importOf = (tags: Tags, country = "jp") =>
  featureToRow(
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [139.7, 35.6] },
      properties: { "@type": "node", "@id": 1, name: "x", ...tags },
    },
    country,
  )?.row as ImportedPlace | undefined;
const categories = (tags: Tags, country?: string) =>
  importOf(tags, country)?.categories;

const known = { wikidata: "Q1" };

describe("Japan's extra place types (PLAN-020)", () => {
  it.each<[string, Tags]>([
    ["skiAreas", { landuse: "winter_sports" }],
    ["beaches", { natural: "beach" }],
    ["waterParks", { leisure: "water_park" }],
    ["cableCarStations", { aerialway: "station" }],
    ["visitorCentres", { information: "visitor_centre" }],
    ["ferryTerminals", { amenity: "ferry_terminal" }],
  ])("imports %s by name alone", (category, tags) => {
    expect(categories(tags)).toEqual([category]);
    expect(importOf(tags)?.kind).toEqual(tags);
  });

  it.each<[string, Tags]>([
    ["towers", { man_made: "tower", "tower:type": "observation" }],
    ["towers", { man_made: "lighthouse" }],
    ["historicSites", { historic: "city_gate" }],
    ["historicSites", { historic: "fort" }],
    ["theatres", { amenity: "theatre" }],
    ["theatres", { amenity: "planetarium" }],
    ["shoppingStreets", { highway: "pedestrian" }],
    ["waterfalls", { waterway: "waterfall" }],
    ["lakes", { natural: "water", water: "lake" }],
    ["gorges", { natural: "valley" }],
    ["caves", { natural: "cave_entrance" }],
    ["capes", { natural: "cape" }],
    ["nationalParks", { boundary: "national_park" }],
    ["natureReserves", { leisure: "nature_reserve" }],
    ["breweries", { craft: "winery" }],
    ["peaks", { natural: "volcano" }],
  ])("imports %s only with a Wikidata entry", (category, tags) => {
    expect(categories({ ...tags, ...known })).toEqual([category]);
    expect(categories(tags)).toBeUndefined();
  });

  it("imports none of them for other countries", () => {
    for (const country of ["kr", "th", "vn", "sg", ""]) {
      expect(extraFilterExpressions(country)).toEqual([]);
      for (const { tags } of Object.values(EXTRA_TYPE_RULES))
        for (const [key, values] of Object.entries(tags))
          for (const value of values as readonly string[])
            expect(
              categories({ [key]: value, name: "温泉", ...known }, country),
            ).toBeUndefined();
    }
    expect(osmiumFilterExpressions("jp")).toEqual(
      expect.arrayContaining([
        ...osmiumFilterExpressions(),
        "nwr/landuse=winter_sports",
        "nwr/water=lake,lagoon",
      ]),
    );
  });

  it("leaves out places closed to visitors", () => {
    for (const access of ["private", "no"]) {
      expect(categories({ natural: "beach", access })).toBeUndefined();
      expect(
        categories({ building: "public", access, ...known }),
      ).toBeUndefined();
    }
    expect(categories({ natural: "beach", access: "yes" })).toEqual([
      "beaches",
    ]);
  });

  it("leaves out the types the user decided against", () => {
    for (const tags of [
      { man_made: "bridge" },
      { place: "square" },
      { natural: "bay" },
      { boundary: "protected_area" },
      { natural: "water" },
      { water: "reservoir" },
      { water: "pond" },
      { historic: "memorial" },
      { historic: "wayside_shrine" },
      { shop: "books" },
    ] as Tags[])
      expect(categories({ ...tags, ...known })).toBeUndefined();
  });

  describe("onsen", () => {
    const bath = { amenity: "public_bath" };
    const onsen = { ...bath, "bath:type": "onsen" };

    it("takes baths marked as a hot spring", () => {
      expect(categories({ ...onsen, name: "道後温泉本館" })).toEqual(["onsen"]);
      expect(categories({ ...bath, "bath:type": "sento" })).toBeUndefined();
    });

    it("takes an unmarked bath only when named 温泉 and known", () => {
      expect(categories({ ...bath, name: "浅間温泉", ...known })).toEqual([
        "onsen",
      ]);
      expect(categories({ ...bath, name: "浅間温泉" })).toBeUndefined();
      expect(categories({ ...bath, name: "松の湯", ...known })).toBeUndefined();
    });

    it("takes a hot_spring only with a Wikidata entry", () => {
      const spring = { natural: "hot_spring" };
      expect(categories({ ...spring, ...known })).toEqual(["onsen"]);
      expect(categories(spring)).toBeUndefined();
    });

    it("leaves out foot baths and baths of a hotel", () => {
      for (const name of [
        "指宿駅前足湯",
        "手湯",
        "ホテル祖谷温泉",
        "ピリカの湯 宿泊客専用貸切露天風呂",
      ])
        expect(categories({ ...onsen, name, ...known })).toBeUndefined();
      expect(
        categories({ ...bath, "bath:type": "onsen;foot_bath" }),
      ).toBeUndefined();
      // Still a place to stay, as before.
      expect(categories({ ...onsen, tourism: "hotel" })).toEqual(["lodging"]);
    });

    it("does not bring a rejected bath back as a landmark", () => {
      expect(
        categories({ ...bath, building: "yes", name: "松の湯", ...known }),
      ).toBeUndefined();
    });
  });

  it("leaves out town and children's pools, beaches and nameless parts", () => {
    for (const name of [
      "岡谷市民プール",
      "市営プール",
      "じゃぶじゃぶ池",
      "プール",
      "更衣室",
      "道川海水浴場",
      "小牧温水プール",
    ])
      expect(categories({ leisure: "water_park", name })).toBeUndefined();
    for (const name of ["東武スーパープール", "蓮沼ウォーターガーデン"])
      expect(categories({ leisure: "water_park", name })).toEqual([
        "waterParks",
      ]);
  });

  it("leaves out broadcast masts, as landmarks too", () => {
    const mast = { man_made: "tower", "tower:type": "communication", ...known };
    expect(categories(mast)).toBeUndefined();
    expect(categories({ ...mast, building: "yes" })).toBeUndefined();
    // 東京タワー is an attraction whatever it broadcasts.
    expect(categories({ ...mast, tourism: "attraction" })).toEqual(["sights"]);
  });

  it("leaves out pedestrian bridges", () => {
    const street = { highway: "pedestrian", ...known };
    expect(categories({ ...street, bridge: "yes" })).toBeUndefined();
  });

  it("adds a category to a place already imported, and keeps its kind", () => {
    const falls = { tourism: "attraction", waterway: "waterfall", ...known };
    expect(importOf(falls)).toMatchObject({
      categories: ["sights", "waterfalls"],
    });
    expect(importOf(falls)?.kind).toEqual({ tourism: "attraction" });
  });

  it("imports a known building as a landmark, but not one typed above", () => {
    expect(importOf({ building: "public", ...known })).toMatchObject({
      categories: ["landmarks"],
      kind: { building: "public" },
    });
    expect(
      importOf({ building: "yes", amenity: "theatre", ...known }),
    ).toMatchObject({ categories: ["theatres"], kind: { amenity: "theatre" } });
  });
});
