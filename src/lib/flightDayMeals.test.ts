import { describe, expect, it } from "vitest";
import {
  mealsAfterLeaving,
  mealsBeforeArrival,
  withoutMeals,
} from "@/lib/flightDayMeals";

const at = (hour: number, minute = 0) => hour * 60 + minute;

describe("mealsBeforeArrival", () => {
  it("has no breakfast or lunch when the city is reached at 14:00", () => {
    expect([...mealsBeforeArrival(at(14))]).toEqual(["breakfast", "lunch"]);
  });

  it("keeps a lunch had a little late", () => {
    expect([...mealsBeforeArrival(at(13))]).toEqual(["breakfast"]);
  });

  it("keeps a late riser's brunch", () => {
    expect([...mealsBeforeArrival(at(11), at(11))]).toEqual([]);
  });

  it("leaves nothing for an arrival at midnight", () => {
    expect(mealsBeforeArrival(at(24, 30)).size).toBe(5);
  });
});

describe("mealsAfterLeaving", () => {
  it("has no snack or dinner when leaving the city at 15:30", () => {
    expect([...mealsAfterLeaving(at(15, 30))]).toEqual([
      "snack",
      "dinner",
      "nightcap",
    ]);
  });

  it("keeps dinner before a late-night flight", () => {
    expect(mealsAfterLeaving(at(20, 30)).has("dinner")).toBe(false);
  });
});

describe("withoutMeals", () => {
  it("leaves the missed slots out", () => {
    expect(
      withoutMeals({ breakfast: 1, lunch: 2 }, new Set(["breakfast"] as const)),
    ).toEqual({ lunch: 2 });
    expect(withoutMeals(undefined, new Set())).toEqual({});
  });
});
