import { describe, expect, it } from "vitest";
import {
  isReplaceableStop,
  stillUnplaced,
  suggestedDay,
  unplacedReason,
  wantedStopOf,
} from "@/lib/unplacedWanted";
import type { Day, Stop } from "@/types/itinerary";

// Story: a wanted place didn't fit the trip (PLAN-017). The page says so,
// and offers the day it would go on best.

const stop = (id: string, lat: number, over: Partial<Stop> = {}): Stop => ({
  id,
  name: id,
  description: "",
  duration_minutes: 60,
  placeId: `osm:n${lat * 100}`,
  lat,
  lng: 139,
  ...over,
});
const day = (n: number, stops: Stop[], over: Partial<Day> = {}): Day =>
  ({ id: `d${n}`, day: n, stops, ...over }) as Day;
const place = {
  placeId: "osm:n1",
  name: "美術館",
  lat: 35,
  lng: 139,
  address: "",
  types: ["museum"],
};

describe("stillUnplaced", () => {
  it("leaves out a place that has since got onto the trip, and keeps names never found", () => {
    const list = [
      { name: "a", reason: "no_room" as const, place },
      { name: "b", reason: "not_found" as const },
    ];
    expect(stillUnplaced(list, [day(1, [])])).toHaveLength(2);
    const planned = [day(1, [stop("s", 35, { placeId: "osm:n1" })])];
    expect(stillUnplaced(list, planned).map((u) => u.name)).toEqual(["b"]);
  });
});

describe("unplacedReason", () => {
  it("names what was found when that isn't what was typed", () => {
    expect(
      unplacedReason({ reason: "off_route", matched: "Studios Ghibli shop" }),
    ).toBe("找到的是「Studios Ghibli shop」，離這趟的城市太遠");
    // Trips saved before the name was kept.
    expect(unplacedReason({ reason: "off_route" })).toBe("離這趟的城市太遠");
  });
});

describe("suggestedDay", () => {
  it("takes the day that goes nearest, and the emptier of two as near", () => {
    const days = [
      day(1, [stop("far", 36)]),
      day(2, [stop("a", 35), stop("b", 35.001)]),
      day(3, [stop("c", 35.01)]),
    ];
    expect(suggestedDay(place, days, undefined)?.id).toBe("d3");
  });

  it("skips a day the place is closed on, unless it's closed on all of them", () => {
    // 2026-11-10 is a Tuesday.
    const days = [day(1, [stop("a", 35)]), day(2, [stop("b", 36)])];
    const closed = (openingHours: string) => ({ ...place, openingHours });
    expect(
      suggestedDay(closed("Mo,We-Su 10:00-17:00"), days, "2026-11-10")?.id,
    ).toBe("d2");
    expect(suggestedDay(closed("Mo 10:00-17:00"), days, "2026-11-10")?.id).toBe(
      "d1",
    );
  });

  it("never offers a day spent whole out of town, and copes with empty days", () => {
    const outing = day(1, [stop("a", 35)], { isLocked: true });
    expect(suggestedDay(place, [outing], undefined)).toBeUndefined();
    expect(suggestedDay(place, [outing, day(2, [])], undefined)?.id).toBe("d2");
  });

  it("goes by where a transit day arrives, not where it leaves from", () => {
    const transit = day(
      1,
      [stop("left", 35), stop("ride", 0, { kind: "transit" }), stop("x", 36)],
      { isTransitDay: true },
    );
    const near = day(2, [stop("b", 35.1), stop("c", 35.1), stop("d", 35.1)]);
    expect(suggestedDay(place, [transit, near], undefined)?.id).toBe("d2");
  });
});

it("doesn't let a ride or a booked event make way", () => {
  const d = day(1, []);
  expect(isReplaceableStop(stop("a", 35), d)).toBe(true);
  expect(isReplaceableStop(stop("a", 35, { kind: "transit" }), d)).toBe(false);
  const booked = { fixedEvent: {} as Stop["fixedEvent"] };
  expect(isReplaceableStop(stop("a", 35, booked), d)).toBe(false);
});

it("gives the stop the place's own details, and a visit as long as the pace", () => {
  const found = {
    ...place,
    originalName: "Museum",
    openingHours: "10:00-17:00",
    placeDescription: "收藏很多。",
  };
  const relaxed = wantedStopOf(found, "relaxed");
  expect(relaxed).toMatchObject({
    placeId: "osm:n1",
    originalName: "Museum",
    openingHours: "10:00-17:00",
    description: "收藏很多。",
  });
  expect(relaxed.duration_minutes).toBeGreaterThan(
    wantedStopOf(found, "intensive").duration_minutes,
  );
});
