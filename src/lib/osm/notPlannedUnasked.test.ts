import { expect, it } from "vitest";

import { SHINJUKU, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";

import { NOT_PLANNED_UNASKED } from "./notPlannedUnasked";
import { createOsmPlaceSource } from "./osmPlaceSource";
import type { PackagedPlace } from "./placeFile";

// #745: the lookout tower next to it is the one to visit.
const TV_TOWER: PackagedPlace = {
  id: "w1163063399",
  name: "Fernsehturm Uetliberg",
  ...SHINJUKU,
  categories: ["sights"],
  kind: { tourism: "attraction" },
  score: 3,
};
const LOOKOUT: PackagedPlace = {
  ...TV_TOWER,
  id: "w334161815",
  name: "Uetliberg-Turm",
};
const source = createOsmPlaceSource([
  { ...syntheticJapanFile(), places: [TV_TOWER, LOOKOUT] },
]);
const idsNamed = async (asked?: true) =>
  (
    await source.searchText({
      query: "Uetliberg",
      coords: SHINJUKU,
      radiusM: 1000,
      detail: "basic",
      asked,
    })
  )?.map((p) => p.placeId);

it("keeps a named sight out of what a trip adds by itself", async () => {
  const found = await source.nearby({
    coords: SHINJUKU,
    types: ["tourist_attraction"],
    radiusM: 1000,
    maxCount: 20,
    detail: "basic",
    match: "any",
  });
  expect(found?.map((p) => p.placeId)).toEqual(["osm:w334161815"]);
  expect(await idsNamed()).toEqual(["osm:w334161815"]);
});

it("still finds it for a traveler who names it", async () => {
  expect(await idsNamed(true)).toContain("osm:w1163063399");
});

it("is keyed by OSM id", () => {
  for (const id of Object.keys(NOT_PLANNED_UNASKED))
    expect(id).toMatch(/^[nwr]\d+$/);
});
