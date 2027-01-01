import { describe, expect, it } from "vitest";

import { claudeSightScore } from "@/lib/osm/ranking";
import type { PlaceCandidate } from "@/lib/placeSource";
import { getsDayFirst, PARK_STAY_MINUTES, parkStayMinutes } from "./parkStay";

const place = (
  placeId: string,
  score: number,
  extra: Partial<PlaceCandidate> = {},
): PlaceCandidate => ({
  name: placeId,
  placeId,
  lat: 35,
  lng: 139,
  address: "",
  types: ["amusement_park", "tourist_attraction"],
  fame: claudeSightScore(score),
  ...extra,
});
const sight = (score: number, lat = 35) =>
  place("osm:w9", score, { types: ["tourist_attraction"], lat });

describe("parkStayMinutes (#700)", () => {
  it("gives a well-known park most of the day", () => {
    const park = place("osm:w1", 9);
    expect(parkStayMinutes(park, [park])).toBe(PARK_STAY_MINUTES);
  });

  it("leaves a smaller park, another sight and a Google park as they were", () => {
    expect(parkStayMinutes(place("osm:w1", 8), [])).toBeUndefined();
    expect(parkStayMinutes(sight(10), [])).toBeUndefined();
    const google = place("ChIJ", 10, { fame: undefined, rating: 5 });
    expect(parkStayMinutes(google, [])).toBeUndefined();
  });

  it("leaves one beside a better known sight, not one further from it", () => {
    const park = place("osm:w1", 9);
    expect(parkStayMinutes(park, [park, sight(10)])).toBeUndefined();
    expect(parkStayMinutes(park, [park, sight(10, 35.01)])).toBe(
      PARK_STAY_MINUTES,
    );
  });

  it("leaves out what is only tagged as a theme park", () => {
    expect(parkStayMinutes(place("osm:w370342656", 9), [])).toBeUndefined();
  });
});

describe("getsDayFirst (#729)", () => {
  it("is 香港海洋公園, not other parks", () => {
    expect(getsDayFirst("osm:r3676813")).toBe(true);
    expect(getsDayFirst("osm:w1")).toBe(false);
  });
});
