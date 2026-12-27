import { describe, expect, it } from "vitest";
import {
  assignWantedPlaces,
  type WantedDay,
  type WantedStop,
} from "@/lib/scheduler/assignWantedPlaces";

const CENTER = { lat: 35, lng: 135 };
const KM_PER_DEGREE_LAT = 111.2;
const KM_PER_DEGREE_LNG = 91.1;
const options = { center: CENTER, outskirtsKm: 15, apartKm: 5 };

type Named = WantedStop & { id: string };
/** A place `east` and `north` km from the center. */
const at = (
  id: string,
  east: number,
  north: number,
  openingHours?: string,
): Named => ({
  id,
  lat: CENTER.lat + north / KM_PER_DEGREE_LAT,
  lng: CENTER.lng + east / KM_PER_DEGREE_LNG,
  ...(openingHours ? { openingHours } : {}),
});
// 2026-06-01 is a Monday.
const day = (n: number, more: Partial<WantedDay> = {}): WantedDay => ({
  date: `2026-06-0${n}`,
  capacity: 3,
  outingCapacity: 3,
  ...more,
});
const assign = (places: Named[], days: WantedDay[]) => {
  const { days: byDay, left } = assignWantedPlaces(places, days, options);
  return {
    days: byDay.map((d) => d.places.map((p) => p.id)),
    outings: byDay.flatMap((d, i) => (d.outing ? [i] : [])),
    left: left.map((l) => [l.place.id, l.reason]),
  };
};

describe("assignWantedPlaces — in town", () => {
  it("puts places near each other on one day, whatever order they came in", () => {
    const { days, left } = assign(
      [
        at("east1", 8, 0),
        at("west1", -8, 0),
        at("east2", 8, 1),
        at("west2", -8, 1),
      ],
      [day(1), day(2)],
    );
    expect(days.map((d) => d.join()).sort()).toEqual([
      "east1,east2",
      "west1,west2",
    ]);
    expect(left).toEqual([]);
  });

  it("takes places across town on one day when there is no other", () => {
    const { days, left } = assign(
      [at("east", 8, 0), at("west", -8, 0)],
      [day(1)],
    );
    expect(days).toEqual([["east", "west"]]);
    expect(left).toEqual([]);
  });

  it("keeps a place off the day it's closed", () => {
    const { days } = assign(
      [at("a", 1, 0, "Tu-Su 09:00-17:00"), at("b", 1, 1, "Mo 09:00-17:00")],
      [day(1), day(2)],
    );
    expect(days).toEqual([["b"], ["a"]]);
  });

  it("says a place closed on every day is, and puts one with unreadable hours anywhere", () => {
    const { days, left } = assign(
      [at("a", 1, 0, "We 09:00-17:00"), at("b", 1, 1, "ask at the gate")],
      [day(1), day(2)],
    );
    expect(days.flat()).toEqual(["b"]);
    expect(left).toEqual([["a", "closed"]]);
  });

  it("makes room for one open on a single day by moving another", () => {
    const one = { capacity: 1 };
    const { days, left } = assign(
      [at("any", 1, 0), at("monday", 1, 1, "Mo 09:00-17:00")],
      [day(1, one), day(2, one)],
    );
    expect(days).toEqual([["monday"], ["any"]]);
    expect(left).toEqual([]);
  });

  it("fits as many as the days hold, leaving out the one that costs most travel", () => {
    const { days, left } = assign(
      [at("far", 12, 0), at("a", 1, 0), at("b", 0, 1)],
      [day(1, { capacity: 2 })],
    );
    expect(days).toEqual([["a", "b"]]);
    expect(left).toEqual([["far", "no_room"]]);
  });

  it("keeps the first given when the travel is the same", () => {
    const { days, left } = assign(
      [at("first", 1, 0), at("second", 1, 0)],
      [day(1, { capacity: 1 })],
    );
    expect(days).toEqual([["first"]]);
    expect(left).toEqual([["second", "no_room"]]);
  });
});

describe("assignWantedPlaces — out of town", () => {
  it("gives one a day of its own, with the others near it", () => {
    const { days, outings, left } = assign(
      [
        at("town", 1, 0),
        at("out", 25, 0),
        at("nearOut", 25, 3),
        // Within the city's reach, but nearer the day out than the center.
        at("edge", 14.5, 0),
        at("outEdge", 16, 0),
      ],
      [day(1), day(2), day(3)],
    );
    const dayOf = (id: string) => days.findIndex((d) => d.includes(id));
    expect(left).toEqual([]);
    expect(dayOf("nearOut")).toBe(dayOf("out"));
    expect(dayOf("edge")).toBe(dayOf("outEdge"));
    expect(days[dayOf("town")]).toEqual(["town"]);
    expect(outings).toHaveLength(2);
    expect(outings).not.toContain(dayOf("town"));
  });

  it("gives two in different directions a day each", () => {
    const { days, outings } = assign(
      [at("east", 25, 0), at("west", -25, 0), at("town", 1, 0)],
      [day(1), day(2), day(3)],
    );
    expect(days.map((d) => d.length)).toEqual([1, 1, 1]);
    expect(outings).toHaveLength(2);
  });

  it("leaves one out when there aren't days for both", () => {
    const { days, left } = assign(
      [at("far", 30, 0), at("near", -20, 0), at("town", 1, 0)],
      [day(1), day(2)],
    );
    expect(days.flat().sort()).toEqual(["near", "town"]);
    expect(left).toEqual([["far", "no_room"]]);
  });

  it("never gives up more places in town for one than it adds", () => {
    const { days, outings, left } = assign(
      [at("out", 25, 0), at("a", 1, 0), at("b", 0, 1)],
      [day(1)],
    );
    expect(days).toEqual([["a", "b"]]);
    expect(outings).toEqual([]);
    expect(left).toEqual([["out", "no_room"]]);
  });

  it("goes only on a day that can be spent out of town, and is open", () => {
    const { outings, days } = assign(
      [at("out", 25, 0, "Mo,We 09:00-17:00")],
      [day(1, { outingCapacity: 0 }), day(2), day(3)],
    );
    expect(days).toEqual([[], [], ["out"]]);
    expect(outings).toEqual([2]);
  });

  it("moves a day out when another place can only go on its day", () => {
    const { days, left } = assign(
      [at("any", 20, 0), at("monday", -25, 0, "Mo 09:00-17:00")],
      [day(1), day(2)],
    );
    expect(days).toEqual([["monday"], ["any"]]);
    expect(left).toEqual([]);
  });

  it("takes no more on a day out than it has time for", () => {
    const { days, left } = assign(
      [at("a", 25, 0), at("b", 25, 1), at("c", 25, 2)],
      [day(1, { outingCapacity: 2 })],
    );
    expect(days[0]).toEqual(["a", "b"]);
    expect(left).toEqual([["c", "no_room"]]);
  });
});

describe("assignWantedPlaces — any trip", () => {
  it("accounts for every place once, and gives the same days each time", () => {
    const places = Array.from({ length: 30 }, (_, i) =>
      at(`p${i}`, ((i * 17) % 53) - 26, ((i * 29) % 47) - 23),
    );
    const days = Array.from({ length: 6 }, (_, i) => day(i + 1));
    const result = assign(places, days);
    expect(assign(places, days)).toEqual(result);
    expect(
      [...result.days.flat(), ...result.left.map(([id]) => id)].sort(),
    ).toEqual(places.map((p) => p.id).sort());
  });

  it("leaves everything out without a day, and nothing without a place", () => {
    expect(assign([at("a", 1, 0)], []).left).toEqual([["a", "no_room"]]);
    expect(assign([], [day(1)])).toEqual({ days: [[]], outings: [], left: [] });
  });
});

describe("assignWantedPlaces — a place that takes the whole day", () => {
  const assignWith = (places: Named[], days: WantedDay[], park: Named) => {
    const { days: byDay, left } = assignWantedPlaces(places, days, {
      ...options,
      wholeDay: new Set([park]),
    });
    return {
      days: byDay.map((d) => d.places.map((p) => p.id)),
      left: left.map((l) => [l.place.id, l.reason]),
    };
  };
  const park = at("park", 8, 0);

  it("has a day to itself, though others are right by it", () => {
    const { days, left } = assignWith(
      [at("a", 8, 1), park, at("b", 9, 0)],
      [day(1), day(2)],
      park,
    );
    expect(left).toEqual([]);
    expect(days.map((d) => d.join()).sort()).toEqual(["a,b", "park"]);
  });

  it("doesn't join a day out of town near it", () => {
    const edge = at("edge", 14, 0);
    const { days } = assignWith(
      [at("out", 17, 0), edge],
      [day(1), day(2)],
      edge,
    );
    expect(days.map((d) => d.join()).sort()).toEqual(["edge", "out"]);
  });

  it("gets its day even when that leaves more of the others out", () => {
    const { days, left } = assignWith(
      [at("a", 1, 0), at("b", 2, 0), park],
      [day(1)],
      park,
    );
    expect(days).toEqual([["park"]]);
    expect(left).toEqual([
      ["a", "no_room"],
      ["b", "no_room"],
    ]);
  });

  it("isn't on a day that can't be spent whole", () => {
    const { left } = assignWith([park], [day(1, { outingCapacity: 0 })], park);
    expect(left).toEqual([["park", "no_room"]]);
  });
});
