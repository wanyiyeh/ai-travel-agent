import { describe, expect, it } from "vitest";

import type { Position } from "./importFeatures";
import { applyPartOf, isInside, outlineOf, type Outline } from "./partOf";
import type { PackagedPlace } from "./placeFile";

// #656. Around 文廟 in Hanoi; the outlines are made up.
const LAT = 21.028;
const LNG = 105.8355;

const square = (half: number, lat = LAT, lng = LNG): Position[] => [
  [lng - half, lat - half],
  [lng + half, lat - half],
  [lng + half, lat + half],
  [lng - half, lat + half],
  [lng - half, lat - half],
];
const grounds: Outline = [[square(0.002)]];

function sight(
  id: string,
  score: number | undefined,
  extra: Partial<PackagedPlace> = {},
): PackagedPlace {
  return {
    id,
    name: id,
    lat: LAT,
    lng: LNG,
    categories: ["sights"],
    kind: { tourism: "attraction" },
    ...(score === undefined ? {} : { score }),
    ...extra,
  };
}
const temple = sight("w1", 10);
const pavilion = sight("w2", 8, { lat: LAT + 0.001 });

/** partOf by id, for the places that got one. */
function parts(places: PackagedPlace[], outlines: Record<string, Outline>) {
  return Object.fromEntries(
    applyPartOf(places, new Map(Object.entries(outlines)))
      .filter((p) => p.partOf)
      .map((p) => [p.id, p.partOf]),
  );
}

describe("isInside", () => {
  it("leaves out the holes, and takes any of several polygons", () => {
    const outline: Outline = [
      [square(0.002), square(0.0005)],
      [square(0.001, LAT + 1)],
    ];
    expect(isInside({ lat: LAT, lng: LNG }, outline)).toBe(false);
    expect(isInside({ lat: LAT + 0.001, lng: LNG }, outline)).toBe(true);
    expect(isInside({ lat: LAT + 1, lng: LNG }, outline)).toBe(true);
    expect(isInside({ lat: LAT + 0.5, lng: LNG }, outline)).toBe(false);
  });
});

describe("outlineOf", () => {
  it("has none for a line, such as the bridge to 玉山祠", () => {
    const line = {
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates: square(0.001) },
      properties: {},
    };
    expect(outlineOf(line)).toBeUndefined();
  });
});

describe("applyPartOf", () => {
  it("marks a less known sight within the outline", () => {
    const outside = sight("w3", 5, { lat: LAT + 0.004 });
    expect(parts([temple, pavilion, outside], { w1: grounds })).toEqual({
      w2: ["w1"],
    });
  });

  it("marks one without a score too", () => {
    const stele = sight("n3", undefined);
    expect(parts([temple, stele], { w1: grounds })).toEqual({ n3: ["w1"] });
  });

  // 玉佛寺 in 曼谷大王宮, 昌德宮's marker in 昌慶宮.
  it("leaves one as well known, or better", () => {
    const equal = sight("w3", 10);
    expect(parts([temple, equal], { w1: grounds })).toEqual({});
    expect(parts([sight("w1", 7), pavilion], { w1: grounds })).toEqual({});
  });

  it("leaves what is in a park, and a museum in a temple", () => {
    const park = sight("w1", 10, {
      kind: { leisure: "park", tourism: "attraction" },
    });
    const museum = sight("w3", 5, { kind: { tourism: "museum" } });
    expect(parts([park, pavilion], { w1: grounds })).toEqual({});
    expect(parts([temple, museum], { w1: grounds })).toEqual({});
  });

  it("leaves what is in a named area, and in a sight without a score", () => {
    const quarter = sight("w1", 10, {
      kind: { place: "quarter" },
      tags: { wikidata: "Q1" },
    });
    expect(parts([quarter, pavilion], { w1: grounds })).toEqual({});
    expect(parts([sight("w1", undefined), pavilion], { w1: grounds })).toEqual(
      {},
    );
  });

  it("leaves one far from the middle of a large sight", () => {
    const far = sight("w3", 5, { lat: LAT + 0.015 });
    expect(parts([temple, far], { w1: [[square(0.02)]] })).toEqual({});
  });

  it("counts a repeat's outline for the entry it repeats", () => {
    const main = sight("n9", 10);
    const repeat = sight("w1", 10, { sameAs: "n9" });
    expect(parts([main, repeat, pavilion], { w1: grounds })).toEqual({
      w2: ["n9"],
    });
  });

  it("replaces what an earlier run wrote", () => {
    const stale = { ...pavilion, partOf: ["w7"] };
    expect(parts([temple, stale], {})).toEqual({});
  });
});
