import { describe, expect, it } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";

import { landmarksOutside } from "./nearbyLandmarks";
import { createOsmPlaceSource } from "./osmPlaceSource";
import type { PackagedPlace } from "./placeFile";
import { createOsmRanking } from "./ranking";

const KM_PER_DEGREE_LAT = 111.2;
/** A point this far north of Tokyo's center. */
const north = (km: number) => ({
  lat: TOKYO.lat + km / KM_PER_DEGREE_LAT,
  lng: TOKYO.lng,
});

function sight(
  id: string,
  km: number,
  over: Partial<PackagedPlace> = {},
): PackagedPlace {
  return {
    id,
    name: `sight ${id}`,
    ...north(km),
    categories: ["sights"],
    kind: { tourism: "attraction" },
    score: 10,
    ...over,
  };
}

const idsOf = (
  places: PackagedPlace[],
  cities: { lat: number; lng: number }[] = [TOKYO],
) =>
  landmarksOutside(places, TOKYO, cities, createOsmRanking(places).rank).map(
    (p) => p.id,
  );

describe("landmarksOutside (ADR-0055)", () => {
  it("takes sights 15 to 40 km out only", () => {
    expect(
      idsOf([
        sight("n1", 14),
        sight("n2", 16),
        sight("n3", 39),
        sight("n4", 41),
      ]),
    ).toEqual(["n2", "n3"]);
  });

  it("takes only Claude's top score, not the same fame from coverage", () => {
    expect(
      idsOf([
        sight("n1", 25, { score: 9, sitelinks: 80 }),
        sight("n2", 27, { score: undefined, sitelinks: 80 }),
        sight("n3", 29),
      ]),
    ).toEqual(["n3"]);
  });

  it("puts the best known of equal scores first", () => {
    expect(
      idsOf([
        sight("n1", 20, { sitelinks: 5 }),
        sight("n2", 30, { sitelinks: 40 }),
        sight("n3", 25),
      ]),
    ).toEqual(["n2", "n1", "n3"]);
  });

  it("leaves a sight to the scored city it is in, but not to one further from it than this one", () => {
    const s = sight("n1", 20);
    expect(idsOf([s], [TOKYO, north(30)])).toEqual([]);
    expect(idsOf([s], [TOKYO, north(36)])).toEqual(["n1"]);
    // 16 km from this city, 14 from the other / 16 and 17.
    expect(idsOf([sight("n2", 16)], [TOKYO, north(30)])).toEqual([]);
    expect(idsOf([sight("n2", 16)], [TOKYO, north(33)])).toEqual(["n2"]);
  });

  it("leaves out repeats, places that aren't sights and evenings out", () => {
    expect(
      idsOf([
        sight("n1", 20, { sameAs: "n9" }),
        sight("n2", 22, { kind: { historic: "monument" } }),
        sight("n3", 24, { night: true }),
      ]),
    ).toEqual([]);
  });
});

describe("createOsmPlaceSource landmarksOutside", () => {
  it("knows the file's own scored cities", async () => {
    const file = syntheticJapanFile();
    file.places.push(sight("n9001", 25, { zh: "頂級景點" }));
    const source = createOsmPlaceSource([file]);
    expect((await source.landmarksOutside!(TOKYO)).map((p) => p.name)).toEqual([
      "頂級景點",
    ]);
    file.cities.push({
      id: "r3",
      place: "city",
      name: "鎌倉市",
      zh: "鎌倉市",
      ...north(26),
    });
    expect(await createOsmPlaceSource([file]).landmarksOutside!(TOKYO)).toEqual(
      [],
    );
  });
});
