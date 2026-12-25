import { describe, expect, it, vi } from "vitest";
import {
  applyChangePlan,
  buildChangePlan,
  mergePlanDays,
  paidEditCount,
  pickCount,
  type Picker,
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

  it("keeps steps that need a pick, checked now and picked on confirm", () => {
    const plan = built([
      { action: "replace_stop", dayNumber: 1, stopNumber: 1, request: "" },
      { action: "suggest_stops", dayNumber: 2, request: "室內" },
      {
        action: "replace_meal",
        dayNumber: 1,
        mealType: "lunch",
        request: "拉麵",
      },
      { action: "remove_stop", dayNumber: 1, stopNumber: 3 },
    ]);
    expect(plan.params.steps.map((s) => s.action)).toEqual([
      "replace_stop",
      "suggest_stops",
      "replace_meal",
      "remove_stop",
    ]);
    expect(pickCount(plan.params)).toBe(3);
    // A booked stop can't be swapped, here as with the button.
    expect(
      buildChangePlan(days(), [
        { action: "replace_stop", dayNumber: 2, stopNumber: 2, request: "" },
      ]).ok,
    ).toBe(false);
  });
});

const noPicks: Picker = async () => {
  throw new Error("this plan has nothing to pick");
};

describe("applyChangePlan", () => {
  const plan = () =>
    built([
      { action: "remove_stop", dayNumber: 1, stopNumber: 2 },
      { action: "remove_meal", dayNumber: 1, mealType: "dinner" },
      { action: "restore_meal", dayNumber: 2, mealType: "dinner" },
      { action: "move_stop", dayNumber: 2, stopNumber: 1, toPosition: 2 },
    ]).params;

  it("applies every step, keeps the removed stops for the trash and lists days to recalculate", async () => {
    const applied = await applyChangePlan(days(), plan(), noPicks);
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

  it("is stale when a touched day changed since the proposal", async () => {
    const changed = days();
    changed[0].stops.reverse();
    expect(await applyChangePlan(changed, plan(), noPicks)).toEqual({
      ok: false,
      problem: "行程在提案之後改過了",
      stale: true,
    });
    expect(await applyChangePlan(days().slice(0, 1), plan(), noPicks)).toEqual({
      ok: false,
      problem: "這一天已經不在行程裡",
      stale: true,
    });
  });

  it("ignores what the page rewrites in the background, such as transport lines", async () => {
    const enriched = days();
    Object.assign(enriched[0].stops[0], {
      transport: { mode: "walk", minutes: 5 },
      lat: 35.6,
    });
    expect((await applyChangePlan(enriched, plan(), noPicks)).ok).toBe(true);
  });

  it("leaves the trip it was given untouched", async () => {
    const original = days();
    await applyChangePlan(original, plan(), noPicks);
    expect(original).toEqual(days());
  });
});

describe("applyChangePlan with picks", () => {
  const plan = () =>
    built([
      { action: "replace_stop", dayNumber: 1, stopNumber: 1, request: "" },
      { action: "suggest_stops", dayNumber: 1, request: null },
      {
        action: "replace_meal",
        dayNumber: 2,
        mealType: "dinner",
        request: "拉麵",
      },
      { action: "remove_stop", dayNumber: 1, stopNumber: 2 },
    ]).params;
  const place = (name: string) => ({
    name,
    description: "d",
    duration_minutes: 45,
    placeId: `p-${name}`,
    lat: 35,
    lng: 139,
    address: "addr",
    rating: 4.2,
    photoName: "photo",
    isCurrent: false,
    plannedElsewhere: "第3天午餐",
  });

  it("picks each step against the trip the steps before it left, and marks what it picked", async () => {
    const seen: string[][] = [];
    const pick: Picker = vi.fn(async (step, now) => {
      seen.push(
        ids(
          now.find((d: Record<string, unknown>) => d.id === step.params.dayId)!,
        ),
      );
      return { ok: true as const, item: place(step.action) };
    });
    const applied = await applyChangePlan(days(), plan(), pick);
    if (!applied.ok) throw new Error(applied.problem);
    expect(pick).toHaveBeenCalledTimes(3);
    // The suggestion sees the swap before it; the meal its own day.
    expect(seen).toEqual([
      ["a", "b", "c"],
      ["a", "b", "c"],
      ["x", "y"],
    ]);

    const stops = applied.days[0].stops as Record<string, unknown>[];
    expect(stops).toHaveLength(3);
    const [first, second, added] = stops;
    expect(first).toMatchObject({
      id: "a",
      placeId: "p-replace_stop",
      autoPicked: true,
      duration_minutes: 45,
    });
    // Positions count without the added stop: 「第2站」 was b, so c stays.
    expect(second.id).toBe("c");
    expect(added).toMatchObject({
      placeId: "p-suggest_stops",
      autoPicked: true,
      orderIndex: 3,
    });
    const dinner = (
      applied.days[1].meals as Record<string, Record<string, unknown>>
    ).dinner;
    expect(dinner).toMatchObject({
      placeId: "p-replace_meal",
      autoPicked: true,
    });
    // The picker's list labels aren't the place's.
    expect(dinner).not.toHaveProperty("isCurrent");
    expect(dinner).not.toHaveProperty("plannedElsewhere");
    // Day 2 had skipped its dinner: picking one brings it back.
    expect(applied.days[1].skippedMeals).toEqual([]);
    expect(applied.recalculateDayIds).toEqual(["d1"]);
  });

  it("fails, not stale, when a pick finds nothing", async () => {
    const pick: Picker = async () => ({
      ok: false,
      problem: "第1天附近找不到可以換的景點",
    });
    expect(await applyChangePlan(days(), plan(), pick)).toEqual({
      ok: false,
      problem: "第1天附近找不到可以換的景點",
      stale: false,
    });
  });
});

describe("mergePlanDays", () => {
  const params = () =>
    built([{ action: "remove_stop", dayNumber: 1, stopNumber: 1 }]).params;

  it("keeps what other days became while picking, and puts in the touched ones", () => {
    const planned = days();
    planned[0].stops.shift();
    const fresh = days();
    Object.assign(fresh[1], { theme: "enriched meanwhile" });
    const merged = mergePlanDays(fresh, planned, params())!;
    expect(ids(merged[0])).toEqual(["b", "c"]);
    expect(merged[1]).toMatchObject({ theme: "enriched meanwhile" });
  });

  it("refuses when a touched day changed while picking", () => {
    const fresh = days();
    fresh[0].stops.pop();
    expect(mergePlanDays(fresh, days(), params())).toBeNull();
  });
});

describe("buildChangePlan with a route change", () => {
  // 東京 c1–c2 (c2 to 京都), 京都 c3–c4 (c4 to 大阪), 大阪 c5–c6 (c6 flies home).
  const trip = () => [
    {
      id: "c1",
      day: 1,
      waypointCity: "東京",
      stops: [
        { id: "t1", duration_minutes: 60 },
        { id: "t2", duration_minutes: 60 },
      ],
    },
    {
      id: "c2",
      day: 2,
      waypointCity: "東京",
      isTransitDay: true,
      transitTo: "京都",
      stops: [{ id: "ride", duration_minutes: 60 }],
    },
    {
      id: "c3",
      day: 3,
      waypointCity: "京都",
      stops: [{ id: "k1", duration_minutes: 60 }],
    },
    {
      id: "c4",
      day: 4,
      waypointCity: "京都",
      isTransitDay: true,
      transitTo: "大阪",
      stops: [],
    },
    {
      id: "c5",
      day: 5,
      waypointCity: "大阪",
      stops: [
        { id: "o1", duration_minutes: 60 },
        { id: "o2", duration_minutes: 60 },
      ],
    },
    { id: "c6", day: 6, waypointCity: "大阪", stops: [] },
  ];
  const dropKyoto = {
    cities: [
      { name: "東京", days: 2, isNew: false, firstDay: 1 },
      { name: "大阪", days: 2, isNew: false, firstDay: 5 },
    ],
    config: {},
  };

  it("joins day steps on days the rebuild keeps as they are, with the route and every day's baseline", () => {
    const plan = buildChangePlan(
      trip(),
      [{ action: "remove_stop", dayNumber: 5, stopNumber: 1 }],
      dropKyoto,
    );
    if (!plan.ok) throw new Error(plan.problem);
    expect(plan.params.steps).toMatchObject([
      { action: "remove_stop", params: { dayId: "c5", stopId: "o1" } },
    ]);
    expect(plan.params.cities).toEqual(dropKyoto.cities);
    expect(plan.params.cityPreview?.find((c) => c.removed)).toMatchObject({
      name: "京都",
      removedDayNumbers: [3, 4],
    });
    expect(Object.keys(plan.params.baseline)).toEqual([
      "c1",
      "c2",
      "c3",
      "c4",
      "c5",
      "c6",
    ]);
    expect(paidEditCount(plan.params)).toBe(1);
  });

  it("refuses a day step on a day the route change removes or re-plans", () => {
    // Day 3 is 京都's, which goes; day 2 is the ride, re-planned towards 大阪.
    for (const dayNumber of [3, 2]) {
      const plan = buildChangePlan(
        trip(),
        [{ action: "remove_stop", dayNumber, stopNumber: 1 }],
        dropKyoto,
      );
      expect(plan).toMatchObject({ ok: false });
      expect(!plan.ok && plan.problem).toContain(
        "會因為城市的修改重新產生或移除",
      );
    }
  });

  it("refuses the whole plan when the route can't be built, saying so", () => {
    const plan = buildChangePlan(trip(), [], {
      cities: [
        { name: "東京", days: 2, isNew: false, firstDay: 1 },
        { name: "札幌", days: 2, isNew: false },
      ],
      config: {},
    });
    expect(plan).toMatchObject({ ok: false });
    expect(!plan.ok && plan.problem).toMatch(/^城市的修改：/);
  });

  it("counts a pick and the route change as paid edits", () => {
    const plan = buildChangePlan(
      trip(),
      [{ action: "replace_stop", dayNumber: 1, stopNumber: 1, request: "" }],
      dropKyoto,
    );
    if (!plan.ok) throw new Error(plan.problem);
    expect(pickCount(plan.params)).toBe(1);
    expect(paidEditCount(plan.params)).toBe(2);
  });
});
