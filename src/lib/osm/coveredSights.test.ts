import { describe, expect, it } from "vitest";

import { placeCandidatesToStopCandidates } from "@/lib/scheduler/placeCandidatesToStopCandidates";
import { createOsmPlaceSource } from "./osmPlaceSource";
import type { PackagedPlace, PlaceFile } from "./placeFile";

// #700, as sg-2026-12-26 has them.
const SENTOSA: PackagedPlace = {
  id: "n1873935437",
  name: "Sentosa",
  zh: "聖淘沙",
  lat: 1.24941,
  lng: 103.83031,
  categories: ["districts"],
  kind: { place: "neighbourhood" },
  tags: { wikidata: "Q1" },
  score: 10,
};
const RESORTS_WORLD: PackagedPlace = {
  id: "r9574726",
  name: "Resorts World Sentosa",
  zh: "聖淘沙名勝世界",
  lat: 1.25602,
  lng: 103.8205,
  categories: ["sights"],
  kind: { leisure: "resort", tourism: "attraction" },
  score: 9,
};
const UNIVERSAL: PackagedPlace = {
  id: "w95756945",
  name: "Universal Studios Singapore",
  zh: "新加坡環球影城",
  lat: 1.25268,
  lng: 103.82349,
  categories: ["sights"],
  kind: { tourism: "theme_park" },
  score: 10,
};

async function stopsOf(
  places: PackagedPlace[],
  keep: string[] = [],
  coords = { lat: 1.2527, lng: 103.8235 },
) {
  const file = {
    country: "sg",
    places,
    cities: [],
  } as unknown as PlaceFile;
  const found = await createOsmPlaceSource([file]).nearby({
    coords,
    types: ["tourist_attraction"],
    radiusM: 5000,
    maxCount: 20,
    detail: "basic",
    match: "any",
  });
  return placeCandidatesToStopCandidates(found ?? [], new Set(keep))
    .candidates.map((c) => c.id)
    .sort();
}

// #779: 山頂站 counts as a sight, and the viewpoint is on top of it.
it("leaves 凌霄閣's viewpoint as the one stop on the Peak", async () => {
  const at = { lat: 22.2711, lng: 114.1499 };
  const common = { categories: ["sights" as const], score: 10 };
  const station: PackagedPlace = {
    ...at,
    ...common,
    id: "n26412045",
    name: "The Peak",
    kind: { railway: "station", tourism: "attraction" },
  };
  const viewpoint: PackagedPlace = {
    ...at,
    ...common,
    id: "n5866075410",
    name: "Sky Terrace 428",
    kind: { tourism: "viewpoint" },
  };
  expect(await stopsOf([station, viewpoint], [], at)).toEqual([
    "osm:n5866075410",
  ]);
});

describe("areas covered by a better known sight inside them (#700)", () => {
  it("leaves 環球影城 as the one stop of the three", async () => {
    expect(await stopsOf([SENTOSA, RESORTS_WORLD, UNIVERSAL])).toEqual([
      "osm:w95756945",
    ]);
  });

  it("keeps the ones the traveler asked for", async () => {
    for (const id of ["osm:n1873935437", "osm:r9574726"])
      expect(
        await stopsOf([SENTOSA, RESORTS_WORLD, UNIVERSAL], [id]),
      ).toContain(id);
  });

  it("keeps both areas when 環球影城 is not on offer", async () => {
    expect(await stopsOf([SENTOSA, RESORTS_WORLD])).toEqual([
      "osm:n1873935437",
      "osm:r9574726",
    ]);
  });
});
