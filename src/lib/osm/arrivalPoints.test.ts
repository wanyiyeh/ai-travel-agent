import { describe, expect, it } from "vitest";

import {
  applyArrivals,
  ARRIVAL_MAX_KM,
  hasVisitorPosition,
  kmToShape,
  mayPlanUnasked,
  shapeOf,
  type Shape,
} from "./arrivalPoints";
import {
  EXTRA_TYPE_RULES,
  RISK_OF_CATEGORY,
  type ExtraPlaceCategory,
} from "./extraPlaceTypes";
import type { Position } from "./importFeatures";
import { createOsmPlaceSource } from "./osmPlaceSource";
import {
  decodePlaceFile,
  encodePlaceFile,
  harmonizeChainNames,
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  type PackagedPlace,
  type PlaceFile,
} from "./placeFile";
import { isSight, placeTypesOf } from "./placeTypes";

// A made-up square lake around 蘆之湖, some 2.2 km across.
const LAT = 35.2;
const LNG = 139;
const HALF = 0.01;
const KM_PER_DEGREE = 111.2;
const ring: Position[] = [
  [LNG - HALF, LAT - HALF],
  [LNG + HALF, LAT - HALF],
  [LNG + HALF, LAT + HALF],
  [LNG - HALF, LAT + HALF],
  [LNG - HALF, LAT - HALF],
];
const shape: Shape = { outline: [[ring]], lines: [] };
/** A latitude this many km north of the lake's north shore. */
const north = (km: number) => LAT + HALF + km / KM_PER_DEGREE;

const place = (
  id: string,
  categories: PackagedPlace["categories"],
  extra: Partial<PackagedPlace> = {},
): PackagedPlace => ({
  id,
  name: id,
  lat: LAT,
  lng: LNG,
  categories,
  kind: {},
  ...extra,
});
const lake = place("r1", ["lakes"], {
  name: "芦ノ湖",
  tags: { wikidata: "Q1" },
});
const pier = place("n2", ["ferryTerminals"], { lat: north(0.1) });
const viewpoint = place("n3", ["sights"], {
  lat: north(0.05),
  kind: { tourism: "viewpoint" },
});
const museum = place("n4", ["sights"], {
  lat: north(0.2),
  kind: { tourism: "museum" },
  tags: { wikidata: "Q4" },
});
const city = { lat: LAT + 1, lng: LNG };

/** The lake once `others` are in the file with it. */
const lakeWith = (others: PackagedPlace[], centers = [city]) =>
  applyArrivals([lake, ...others], new Map([["r1", shape]]), centers)[0];

describe("kmToShape", () => {
  it("is 0 inside, and the distance to the edge outside", () => {
    expect(kmToShape({ lat: LAT, lng: LNG }, shape)).toBe(0);
    expect(kmToShape({ lat: north(0.3), lng: LNG }, shape)).toBeCloseTo(0.3, 3);
  });

  it("measures an island in a hole to the shore", () => {
    const hole = ring.map(([lng, lat]): Position => [
      LNG + (lng - LNG) / 2,
      LAT + (lat - LAT) / 2,
    ]);
    const withHole: Shape = { outline: [[ring, hole]], lines: [] };
    expect(kmToShape({ lat: LAT, lng: LNG }, withHole)).toBeGreaterThan(0.4);
  });

  it("measures to a line", () => {
    const feature = {
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates: ring.slice(0, 2) },
      properties: {},
    };
    const line = shapeOf(feature)!;
    const south = LAT - HALF - 0.2 / KM_PER_DEGREE;
    expect(kmToShape({ lat: south, lng: LNG }, line)).toBeCloseTo(0.2, 3);
  });
});

describe("applyArrivals", () => {
  it("moves a lake to the pier, before a nearer viewpoint", () => {
    const moved = lakeWith([viewpoint, pier]);
    expect(moved).toMatchObject({ arrival: "n2", lat: pier.lat, lng: LNG });
    expect(hasVisitorPosition(moved)).toBe(true);
  });

  it("falls back to a viewpoint or a known sight", () => {
    expect(lakeWith([viewpoint]).arrival).toBe("n3");
    expect(lakeWith([museum]).arrival).toBe("n4");
    expect(lakeWith([{ ...museum, tags: {} }]).arrival).toBeUndefined();
  });

  it("takes the one nearest a scored city", () => {
    const south = place("n5", ["ferryTerminals"], { lat: LAT - HALF });
    expect(lakeWith([south, pier]).arrival).toBe("n2");
    const from = { lat: LAT - 1, lng: LNG };
    expect(lakeWith([south, pier], [from]).arrival).toBe("n5");
  });

  it("leaves a lake with nothing near its shore out of trips", () => {
    const far = { ...pier, lat: north(ARRIVAL_MAX_KM + 0.1) };
    const left = lakeWith([far]);
    expect(left).toEqual(lake);
    expect(hasVisitorPosition(left)).toBe(false);
  });

  it("doesn't arrive at the lake's own marker, a waterfall or a peak", () => {
    const attraction = { kind: { tourism: "attraction" } };
    const others = [
      place("n6", ["sights"], { ...attraction, tags: { wikidata: "Q1" } }),
      place("n7", ["sights"], {
        ...attraction,
        name: "芦ノ湖",
        tags: { wikidata: "Q7" },
      }),
      place("n8", ["sights", "waterfalls"], {
        ...attraction,
        tags: { wikidata: "Q8" },
      }),
      place("n9", ["sights", "peaks"], { kind: { tourism: "viewpoint" } }),
    ];
    expect(lakeWith(others)).toEqual(lake);
  });

  it("keeps the position of a point and of a sight that was there before", () => {
    const fall = place("n1", ["waterfalls"], { tags: { wikidata: "Q9" } });
    const known = place("w1", ["sights", "lakes"], {
      kind: { tourism: "attraction" },
    });
    const shapes = new Map([
      ["n1", shape],
      ["w1", shape],
    ]);
    expect(applyArrivals([fall, known, pier], shapes, [city])).toEqual([
      fall,
      known,
      pier,
    ]);
    expect(hasVisitorPosition(fall)).toBe(true);
    expect(hasVisitorPosition(known)).toBe(true);
  });

  it("keeps a brewery's own position, still only on a clear yes", () => {
    const brewery = place("w2", ["breweries"], { tags: { wikidata: "Q2" } });
    const [kept] = applyArrivals(
      [brewery, pier, museum],
      new Map([["w2", shape]]),
      [city],
    );
    expect(kept).toEqual(brewery);
    expect(mayPlanUnasked(kept)).toBe(false);
    expect(mayPlanUnasked({ ...kept, access: "yes" })).toBe(true);
  });

  it("still needs an arrival for a brewery that is also a reserve", () => {
    const both = place("w3", ["breweries", "natureReserves"]);
    expect(hasVisitorPosition(both)).toBe(false);
  });
});

describe("the extra categories in a place file", () => {
  const TYPES: Record<ExtraPlaceCategory, string> = {
    skiAreas: "ski_resort",
    beaches: "beach",
    onsen: "public_bath",
    waterParks: "water_park",
    towers: "tower",
    historicSites: "historical_landmark",
    theatres: "performing_arts_theater",
    shoppingStreets: "shopping_street",
    waterfalls: "waterfall",
    lakes: "lake",
    gorges: "gorge",
    caves: "cave",
    capes: "cape",
    nationalParks: "national_park",
    natureReserves: "nature_reserve",
    breweries: "brewery",
    peaks: "mountain_peak",
    cableCarStations: "cable_car_station",
    visitorCentres: "visitor_center",
    ferryTerminals: "ferry_terminal",
  };
  const categories = Object.keys(EXTRA_TYPE_RULES) as ExtraPlaceCategory[];

  it.each(categories)("%s has its own type and is no sight", (category) => {
    const [[key, values]] = Object.entries(EXTRA_TYPE_RULES[category].tags);
    // The last value: the first of breweries is a winery, tested below.
    const value = category === "breweries" ? values.at(-1)! : values[0];
    const p = place("n1", [category], {
      kind: { [key]: value },
      tags: { wikidata: "Q1" },
      score: 10,
    });
    expect(placeTypesOf(p)).toEqual([TYPES[category]]);
    expect(isSight(p)).toBe(false);
    expect(mayPlanUnasked(p)).toBe(RISK_OF_CATEGORY[category] === "general");
  });

  it("tells a winery and a planetarium apart", () => {
    const winery = place("n1", ["breweries"], { kind: { craft: "winery" } });
    const dome = place("n1", ["theatres"], {
      kind: { amenity: "planetarium" },
    });
    expect(placeTypesOf(winery)).toEqual(["winery"]);
    expect(placeTypesOf(dome)).toEqual(["planetarium"]);
  });

  it("goes by the greater risk of two", () => {
    expect(mayPlanUnasked(place("n1", ["historicSites", "peaks"]))).toBe(false);
    expect(mayPlanUnasked(place("n1", ["beaches", "capes"]))).toBe(false);
    expect(mayPlanUnasked(place("n1", ["towers", "cableCarStations"]))).toBe(
      true,
    );
  });

  it("needs a Wikidata entry for a beach or water park (#713)", () => {
    const beach = (name: string, tags?: Record<string, string>) =>
      place("n1", ["beaches"], { name, tags });
    const pool = (name: string) => place("n2", ["waterParks"], { name });
    for (const p of [
      beach("砂場"),
      beach("根上グリーンビーチ(遊泳禁止)"),
      pool("東御中央公園民プール"),
      pool("三佐仲よしプール"),
    ])
      expect(mayPlanUnasked(p)).toBe(false);
    expect(mayPlanUnasked(beach("由比ヶ浜", { wikidata: "Q8060490" }))).toBe(
      true,
    );
    // The other general ones go by the import rules alone.
    expect(mayPlanUnasked(place("n3", ["skiAreas"]))).toBe(true);
    // One tagged as an attraction too was in the file before.
    expect(
      mayPlanUnasked(
        place("n4", ["sights", "beaches"], { kind: { tourism: "attraction" } }),
      ),
    ).toBe(true);
  });

  it("changes nothing for a sight that was there before", () => {
    const before = place("n1", ["sights"], {
      kind: { tourism: "attraction" },
    });
    const now = { ...before, categories: ["sights", "waterfalls"] as const };
    const p: PackagedPlace = { ...now, categories: [...now.categories] };
    expect(placeTypesOf(p)).toEqual(placeTypesOf(before));
    expect(isSight(p)).toBe(true);
    expect(mayPlanUnasked(p)).toBe(true);
  });
});

describe("a place file with them", () => {
  const fileOf = (places: PackagedPlace[]): PlaceFile => ({
    format: PLACE_FILE_FORMAT,
    country: "jp",
    version: "2026-12-20",
    extractTimestamp: "2026-12-20T00:00:00Z",
    attribution: OSM_ATTRIBUTION,
    places,
    cities: [],
  });

  it("keeps the arrival, and reads one without any", () => {
    const moved = lakeWith([pier]);
    const read = decodePlaceFile(encodePlaceFile(fileOf([moved, museum])));
    expect(read.places).toEqual([moved, museum]);
  });

  it("offers none of them to a trip yet, but finds one by name", async () => {
    const beach = place("n1", ["beaches"], { name: "由比ヶ浜" });
    const park = place("r2", ["nationalParks"]);
    const source = createOsmPlaceSource([fileOf([beach, park, museum])]);
    const coords = { lat: LAT, lng: LNG };
    const found = await source.nearby({
      coords,
      types: ["beach", "national_park", "tourist_attraction"],
      radiusM: 5000,
      maxCount: 20,
      detail: "basic",
      match: "any",
    });
    expect(found?.map((c) => c.placeId)).toEqual(["osm:n4"]);
    const named = await source.placesNamed!(["由比ヶ浜"]);
    expect(named.get("由比ヶ浜")?.[0].types).toEqual(["beach"]);
  });

  it("doesn't rename a restaurant after a peak of the same name", () => {
    const named = (id: string, zh: string, c: PackagedPlace["categories"]) =>
      place(id, c, { name: "城山", zh });
    const { fixes } = harmonizeChainNames([
      named("n1", "城山食堂", ["restaurants"]),
      named("n2", "城山", ["peaks"]),
      named("n3", "城山", ["peaks"]),
    ]);
    expect(fixes).toEqual([]);
  });
});
