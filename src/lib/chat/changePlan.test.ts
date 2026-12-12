import { describe, expect, it } from "vitest";
import {
  applyChangePlan,
  buildChangePlan,
  isDirectAction,
} from "@/lib/chat/changePlan";
import type { EditAction } from "@/lib/chat/schemas";

const days = () => [
  {
    id: "d1",
    day: 1,
    stops: [
      { id: "a", duration_minutes: 60 },
      { id: "b", duration_minutes: 60 },
      { id: "c", duration_minutes: 60 },
    ],
    meals: { lunch: { placeId: "m1" }, dinner: { placeId: "m2" } },
    skippedMeals: [],
  },
  {
    id: "d2",
    day: 2,
    stops: [
      { id: "x", duration_minutes: 60 },
      { id: "y", duration_minutes: 60, fixedEvent: { time: "10:00" } },
    ],
    meals: { lunch: { placeId: "m3" } },
    skippedMeals: ["dinner"],
  },
  {
    id: "d3",
    day: 3,
    isLocked: true,
    stops: [{ id: "l", duration_minutes: 480 }],
  },
];

const ids = (day: Record<string, unknown>) =>
  (day.stops as { id: string }[]).map((s) => s.id);

function built(actions: EditAction[]) {
  const plan = buildChangePlan(days(), actions);
  if (!plan.ok) throw new Error(plan.problem);
  return plan;
}

describe("buildChangePlan", () => {
  it("reads each step's positions against the trip the steps before it left", () => {
    // Remove stop 1, then move the new stop 2 (originally c) to the front.
    const plan = built([
      { action: "remove_stop", dayNumber: 1, stopNumber: 1 },
      { action: "move_stop", dayNumber: 1, stopNumber: 2, toPosition: 1 },
    ]);
    expect(plan.params.steps).toEqual([
      {
        action: "remove_stop",
        params: { dayId: "d1", stopId: "a", at: "第1天第1站" },
      },
      {
        action: "move_stop",
        params: { dayId: "d1", stopId: "c", toIndex: 0, at: "第1天第2站" },
      },
    ]);
    expect(ids(plan.days[0])).toEqual(["c", "b"]);
  });

  it("spans days, and records each touched day once", () => {
    const plan = built([
      { action: "remove_meal", dayNumber: 1, mealType: "lunch" },
      { action: "restore_meal", dayNumber: 2, mealType: "dinner" },
      { action: "remove_stop", dayNumber: 1, stopNumber: 3 },
    ]);
    expect(plan.params.steps).toHaveLength(3);
    expect(Object.keys(plan.params.baseline).sort()).toEqual(["d1", "d2"]);
  });

  it("fails the whole plan at the first step that doesn't fit, saying which and why", () => {
    const locked = buildChangePlan(days(), [
      { action: "remove_stop", dayNumber: 1, stopNumber: 1 },
      { action: "remove_stop", dayNumber: 3, stopNumber: 1 },
    ]);
    expect(locked).toEqual({
      ok: false,
      problem: "第2項（第3天第1站）這一天整天鎖定，不能修改",
    });

    // After removing two stops, day 1 has no third one.
    const missing = buildChangePlan(days(), [
      { action: "remove_stop", dayNumber: 1, stopNumber: 1 },
      { action: "remove_stop", dayNumber: 1, stopNumber: 1 },
      { action: "remove_stop", dayNumber: 1, stopNumber: 2 },
    ]);
    expect(missing).toEqual({
      ok: false,
      problem: "第3項（第1天第2站）對不上目前的行程",
    });

    const booked = buildChangePlan(days(), [
      { action: "remove_stop", dayNumber: 2, stopNumber: 2 },
    ]);
    expect(booked.ok).toBe(false);
  });

  it("knows which actions need a pick", () => {
    expect(
      isDirectAction({
        action: "remove_meal",
        dayNumber: 1,
        mealType: "lunch",
      }),
    ).toBe(true);
    expect(
      isDirectAction({ action: "replace_stop", dayNumber: 1, stopNumber: 1 }),
    ).toBe(false);
    expect(
      isDirectAction({ action: "suggest_stops", dayNumber: 1, request: null }),
    ).toBe(false);
  });
});

describe("applyChangePlan", () => {
  const plan = () =>
    built([
      { action: "remove_stop", dayNumber: 1, stopNumber: 2 },
      { action: "remove_meal", dayNumber: 1, mealType: "dinner" },
      { action: "restore_meal", dayNumber: 2, mealType: "dinner" },
      { action: "move_stop", dayNumber: 2, stopNumber: 1, toPosition: 2 },
    ]).params;

  it("applies every step, keeps the removed stops for the trash and lists days to recalculate", () => {
    const applied = applyChangePlan(days(), plan());
    if (!applied.ok) throw new Error(applied.problem);
    expect(ids(applied.days[0])).toEqual(["a", "c"]);
    expect(applied.days[0].skippedMeals).toEqual(["dinner"]);
    expect(ids(applied.days[1])).toEqual(["y", "x"]);
    expect(applied.days[1].skippedMeals).toEqual([]);
    expect(applied.trashed).toEqual([
      {
        dayId: "d1",
        dayNumber: 1,
        originalIndex: 1,
        stop: { id: "b", duration_minutes: 60 },
      },
    ]);
    expect(applied.recalculateDayIds).toEqual(["d1", "d2"]);
    expect(applied.then).toEqual({
      picker: "meal",
      dayId: "d2",
      mealType: "dinner",
      request: null,
    });
  });

  it("is stale when a touched day changed since the proposal", () => {
    const changed = days();
    changed[0].stops.reverse();
    expect(applyChangePlan(changed, plan())).toEqual({
      ok: false,
      problem: "行程在提案之後改過了",
    });
    expect(applyChangePlan(days().slice(0, 1), plan())).toEqual({
      ok: false,
      problem: "這一天已經不在行程裡",
    });
  });

  it("ignores what the page rewrites in the background, such as transport lines", () => {
    const enriched = days();
    Object.assign(enriched[0].stops[0], {
      transport: { mode: "walk", minutes: 5 },
      lat: 35.6,
    });
    expect(applyChangePlan(enriched, plan()).ok).toBe(true);
  });

  it("leaves the trip it was given untouched", () => {
    const original = days();
    applyChangePlan(original, plan());
    expect(original).toEqual(days());
  });
});
