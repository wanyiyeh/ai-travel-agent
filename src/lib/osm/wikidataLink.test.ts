import { describe, expect, it } from "vitest";

import {
  copiesRejectedLabel,
  isWikidataOfPlace,
  WIKIDATA_MAX_DISTANCE_KM,
  wikidataDistanceKm,
} from "./wikidataLink";

// About 1 km per 0.009 degrees of latitude.
const place = { lat: 34.66, lng: 135.55 };
const north = (km: number) => [place.lat + km * 0.009, place.lng] as const;

describe("isWikidataOfPlace", () => {
  it("takes an item with a coordinate near the place", () => {
    expect(isWikidataOfPlace(place, [north(0.2)])).toBe(true);
    expect(isWikidataOfPlace(place, [north(40), north(1)])).toBe(true);
  });

  it("refuses an item without coordinates, like an organisation", () => {
    expect(isWikidataOfPlace(place, [])).toBe(false);
  });

  it("refuses an item whose coordinates are all far away", () => {
    expect(
      isWikidataOfPlace(place, [north(WIKIDATA_MAX_DISTANCE_KM * 1.2)]),
    ).toBe(false);
  });
});

describe("wikidataDistanceKm", () => {
  it("gives the nearest coordinate, or undefined without any", () => {
    expect(wikidataDistanceKm(place, [north(10), north(2)])).toBeCloseTo(2, 0);
    expect(wikidataDistanceKm(place, [])).toBeUndefined();
  });
});

describe("copiesRejectedLabel", () => {
  const aum = ["奧姆真理教"];

  it("catches a translation that copied the rejected item's label", () => {
    expect(copiesRejectedLabel("奧姆真理教", aum, false)).toBe(true);
  });

  it("keeps a translation the user confirmed, even when it equals a label", () => {
    // ADR-0032: 東福寺 shares its name with the item it was wrongly linked to.
    expect(copiesRejectedLabel("東福寺", ["東福寺"], true)).toBe(false);
  });

  it("keeps a translation that differs from every label", () => {
    expect(copiesRejectedLabel("Aleph大阪道場", aum, false)).toBe(false);
    expect(copiesRejectedLabel(undefined, aum, false)).toBe(false);
  });
});
