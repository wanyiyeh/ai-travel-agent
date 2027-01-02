import { describe, expect, it } from "vitest";

import { syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";

import { createNearbyLandmarks } from "./nearbyLandmarks";
import type { PackagedCity, PackagedPlace, PlaceFile } from "./placeFile";

const DA_NANG = { lat: 16.068, lng: 108.212 };
const HOI_AN = { lat: 15.88, lng: 108.33 };
const kmNorth = (from: { lat: number; lng: number }, km: number) => ({
  lat: from.lat + km / 111.2,
  lng: from.lng,
});

const city = (id: string, zh: string, at: typeof DA_NANG): PackagedCity => ({
  id,
  place: "city",
  name: zh,
  zh,
  ...at,
});
const sight = (
  id: string,
  at: typeof DA_NANG,
  over: Partial<PackagedPlace> = {},
): PackagedPlace => ({
  id,
  name: id,
  categories: ["sights"],
  kind: { tourism: "attraction" },
  score: 10,
  ...at,
  ...over,
});
const outOfDaNang = (places: PackagedPlace[]) => {
  const file: PlaceFile = {
    ...syntheticJapanFile(),
    country: "vn",
    places,
    cities: [
      city("c1", "峴港", DA_NANG),
      city("c2", "會安", HOI_AN),
      city("c3", "三岐", kmNorth(DA_NANG, -60)),
    ],
  };
  return (center = DA_NANG) =>
    createNearbyLandmarks([file])(center).map((p) => p.id);
};

// Story: 峴港's best sights, 巴拿山 and 金橋, are 25 km out of town (#616).
describe("createNearbyLandmarks", () => {
  it("finds the top sights 15 to 40 km out, the best covered first", () => {
    const find = outOfDaNang([
      sight("hills", kmNorth(DA_NANG, 25)),
      sight("bridge", kmNorth(DA_NANG, 26), { sitelinks: 25 }),
      sight("downtown", kmNorth(DA_NANG, 5)),
      sight("far", kmNorth(DA_NANG, 45)),
      sight("popular", kmNorth(DA_NANG, 20), { score: 9 }),
    ]);
    expect(find()).toEqual(["bridge", "hills"]);
  });

  // 雪朗峰 and 瑞吉山, 13 to 15 km from 因特拉肯 and 琉森 (#779).
  it("puts those 10 to 15 km out after every one further out", () => {
    const find = outOfDaNang([
      sight("near", kmNorth(DA_NANG, 12), { sitelinks: 90 }),
      sight("hills", kmNorth(DA_NANG, 25)),
      sight("downtown", kmNorth(DA_NANG, 9)),
    ]);
    expect(find()).toEqual(["hills", "near"]);
  });

  it("leaves out theme parks 10 to 15 km out, not further ones", () => {
    const park = { kind: { tourism: "theme_park" } };
    const find = outOfDaNang([
      sight("nearPark", kmNorth(DA_NANG, 12), park),
      sight("farPark", kmNorth(DA_NANG, 20), park),
    ]);
    expect(find()).toEqual(["farPark"]);
  });

  it("leaves a neighbouring scored city's own sights to it", () => {
    expect(outOfDaNang([sight("oldTown", HOI_AN)])()).toEqual([]);
  });

  it("leaves out repeats, food and night districts", () => {
    const at = kmNorth(DA_NANG, 25);
    const find = outOfDaNang([
      sight("repeat", at, { sameAs: "x" }),
      sight("food", at, { kind: { amenity: "restaurant" } }),
      sight("alley", at, { night: true }),
    ]);
    expect(find()).toEqual([]);
  });

  it("finds none for a city that was never scored", () => {
    const unscored = kmNorth(DA_NANG, -60);
    const find = outOfDaNang([sight("hills", kmNorth(unscored, 20))]);
    expect(find(unscored)).toEqual([]);
  });
});
