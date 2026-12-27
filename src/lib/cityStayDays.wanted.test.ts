import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import type { PackagedPlace } from "@/lib/osm/placeFile";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";
import type { TripPreferences } from "@/lib/schemas";

// No cache has anything, and writes go nowhere.
vi.mock("@/lib/db", () => {
  const table = new Proxy({}, { get: () => async () => null });
  return { prisma: new Proxy({}, { get: () => table }), j: (v: unknown) => v };
});

const { buildStayDays, stayContextOf } = await import("@/lib/cityStayDays");
const { createOsmPlaceSource } = await import("@/lib/osm/osmPlaceSource");
const { estimateTravelTimeSource } =
  await import("@/lib/estimateTravelTimeSource");
const { runWithTripSources } = await import("@/lib/requestSourceContext");

const KM_PER_DEGREE_LAT = 111.2;
const KM_PER_DEGREE_LNG = 90.3;
/** A sight `east` and `north` km from 東京's center. */
const sight = (
  id: string,
  east: number,
  north: number,
  more: Partial<PackagedPlace> = {},
): PackagedPlace => ({
  id,
  name: `想去${id}`,
  lat: TOKYO.lat + north / KM_PER_DEGREE_LAT,
  lng: TOKYO.lng + east / KM_PER_DEGREE_LNG,
  categories: ["sights"],
  kind: { tourism: "attraction" },
  ...more,
});

beforeEach(() => {
  vi.stubEnv("MOCK_AI", "1");
  vi.stubEnv("CLIMATE_LOOKUPS", "off");
});
afterEach(() => vi.unstubAllEnvs());

type Stop = { placeId?: string; name?: string };

/** 東京 for `count` days from Monday 2027-04-12, with these places wanted. */
async function stay(
  wanted: PackagedPlace[],
  {
    count = 3,
    others = [],
    preferences,
    firstDayStartMinute,
    leaveGaps,
  }: {
    count?: number;
    /** On the map, not asked for. */
    others?: PackagedPlace[];
    preferences?: TripPreferences;
    firstDayStartMinute?: number;
    leaveGaps?: boolean;
  } = {},
) {
  const file = syntheticJapanFile();
  file.places.push(...wanted, ...others);
  const place = createOsmPlaceSource([file]);
  const ctx = stayContextOf({
    preferences,
    preferenceIntent: NEUTRAL_PREFERENCE_INTENT,
    mealPreferences: {},
    budget: undefined,
    currency: "JPY",
    model: "m",
    departureDate: "2027-04-12",
    returnDate: "2027-04-20",
    routeCityNames: ["東京"],
    leaveGaps,
  });
  const { days, wantedLeft } = await runWithTripSources(
    { place, travel: estimateTravelTimeSource },
    async () => {
      const named = await place.placesNamed!(wanted.map((w) => w.name));
      return buildStayDays(
        {
          cityName: "東京",
          count,
          firstDayNumber: 1,
          accommodation: undefined,
          mealsByDay: Array.from({ length: count }, () => ({})),
          usedPlaceIds: new Set(),
          firstThemeIndex: 0,
          firstDayStartMinute,
          wanted: wanted.map((w) => named.get(w.name)![0]),
        },
        ctx,
      );
    },
  );
  const ids = days.map((d) =>
    (d.stops as Stop[]).flatMap((s) => s.placeId?.replace("osm:", "") ?? []),
  );
  return {
    ids,
    days,
    left: Object.fromEntries(
      [...wantedLeft].map(([id, reason]) => [id.replace("osm:", ""), reason]),
    ),
    dayOf: (id: string) => ids.findIndex((d) => d.includes(id)),
  };
}

describe("buildStayDays with wanted places (ADR-0056)", () => {
  it("plans them all, those near each other on one day, and fills the rest", async () => {
    const wanted = [
      sight("n9101", 9, 0),
      sight("n9102", -9, 0),
      sight("n9103", 9, 1),
      sight("n9104", -9, 1),
      sight("n9105", 0, 9),
    ];
    const { ids, left, dayOf } = await stay(wanted, { count: 4 });
    expect(left).toEqual({});
    for (const w of wanted)
      expect(ids.flat().filter((id) => id === w.id)).toHaveLength(1);
    expect(dayOf("n9101")).toBe(dayOf("n9103"));
    expect(dayOf("n9102")).toBe(dayOf("n9104"));
    expect(ids.every((d) => d.length > 0)).toBe(true);
    expect(ids.flat().length).toBeGreaterThan(wanted.length);
  });

  it("takes two districts on one day, which the product itself doesn't", async () => {
    const district = {
      categories: ["districts"] as PackagedPlace["categories"],
      kind: { place: "quarter" },
      score: 9,
    };
    const { left, dayOf } = await stay(
      [sight("n9101", 1, 0, district), sight("n9102", 1, 1, district)],
      { count: 1 },
    );
    expect(left).toEqual({});
    expect(dayOf("n9101")).toBe(0);
    expect(dayOf("n9102")).toBe(0);
  });

  it("gives one out of town a day of its own, with what's around it, and plans no other day trip", async () => {
    const { ids, days, left, dayOf } = await stay(
      [sight("n9101", 25, 0), sight("n9102", 1, 0)],
      {
        count: 4,
        others: [
          sight("n9103", 25, 1, { score: 7 }),
          // What the product would have gone to itself.
          sight("n9104", 0, 25, { score: 10 }),
        ],
      },
    );
    const out = days[dayOf("n9101")];
    expect(left).toEqual({});
    expect(ids[dayOf("n9101")]).toEqual(["n9101", "n9103"]);
    expect(out.theme).toBe("東京 一日遊：想去n9101");
    expect(out.isLocked).toBe(true);
    expect(dayOf("n9102")).not.toBe(dayOf("n9101"));
    expect(dayOf("n9104")).toBe(-1);
  });

  it("goes out of town twice for two directions", async () => {
    const { days, left } = await stay([
      sight("n9101", 25, 0),
      sight("n9102", -25, 0),
    ]);
    expect(left).toEqual({});
    expect(days.filter((d) => String(d.theme).includes("一日遊"))).toHaveLength(
      2,
    );
  });

  it("keeps the product's own day trip off the days they take", async () => {
    const { dayOf, left } = await stay([sight("n9101", 1, 0)], {
      others: [sight("n9104", 0, 25, { score: 10 })],
    });
    expect(left).toEqual({});
    expect(dayOf("n9104")).toBeGreaterThan(0);
    expect(dayOf("n9101")).not.toBe(dayOf("n9104"));
  });

  it("isn't given up for the city's best known sight", async () => {
    const { dayOf, left } = await stay([sight("n9101", 9, 0)], {
      count: 1,
      others: [sight("n9105", -9, 0, { score: 10 })],
    });
    expect(left).toEqual({});
    expect(dayOf("n9101")).toBe(0);
  });

  it("says why one has no day: closed on all of them, or no time", async () => {
    const { left, ids } = await stay(
      [
        sight("n9101", 1, 0, { tags: { opening_hours: "Su 09:00-17:00" } }),
        // Out of town, on the afternoon the traveler arrives.
        sight("n9102", 25, 0),
      ],
      { count: 1, firstDayStartMinute: 14 * 60 },
    );
    expect(left).toEqual({ n9101: "closed", n9102: "no_room" });
    expect(ids.flat()).not.toContain("n9102");
  });

  it("puts an evening-only one after dinner, not among the day's sights", async () => {
    const { days, dayOf, left } = await stay(
      [
        sight("n9101", 1, 0, {
          score: 9,
          night: true,
        }),
      ],
      { count: 2 },
    );
    expect(left).toEqual({});
    const stop = (days[dayOf("n9101")].stops as Record<string, unknown>[]).at(
      -1,
    );
    expect(stop).toMatchObject({
      placeId: "osm:n9101",
      time_of_day: "evening",
    });
  });

  it("plans none of them twice when they change days", async () => {
    // Moving one off a day once let the next back in there, and moved it too.
    const short = { tags: { opening_hours: "10:00-16:00" } };
    const park = { kind: { leisure: "park" } };
    const { ids } = await stay(
      [
        sight("n9300", -1.4, -4, park),
        sight("n9301", 2.1, 1.3),
        sight("n9302", -4.7, 1.8),
        sight("n9303", 7.1, -0.4),
        sight("n9304", -0.9, -0.3, park),
        sight("n9305", 4.7, 6.3, { ...park, ...short }),
        sight("n9306", -1.9, 11.2, { kind: { tourism: "museum" }, ...short }),
        sight("n9307", 5.9, 0.9, park),
      ],
      {
        count: 4,
        others: [
          sight("n9900", 3, 3, { score: 10 }),
          sight("n9901", -8, 3, { score: 10 }),
          sight("n9902", 0, 25, { score: 10 }),
        ],
      },
    );
    expect(new Set(ids.flat()).size).toBe(ids.flat().length);
  });

  it("accounts for every one when there are far more than fit", async () => {
    const wanted = Array.from({ length: 24 }, (_, i) =>
      sight(`n92${10 + i}`, ((i * 7) % 23) - 11, ((i * 5) % 19) - 9),
    );
    const { ids, left } = await stay(wanted, { count: 2 });
    for (const w of wanted)
      expect(
        ids.flat().filter((id) => id === w.id).length +
          (left[w.id] === undefined ? 0 : 1),
      ).toBe(1);
    // Nothing the traveler didn't ask for while some of theirs wait.
    const planned = ids.flat().filter((id) => id.startsWith("n92"));
    expect(planned.length).toBeGreaterThanOrEqual(6);
  });
});

describe("buildStayDays with a wanted theme park (#651)", () => {
  const themePark = (more: Partial<PackagedPlace> = {}) =>
    sight("n9101", 9, 0, {
      kind: { tourism: "theme_park" },
      score: 5,
      ...more,
    });

  it.each([true, false])(
    "gives it the whole day, however near the city (leaveGaps: %s)",
    async (leaveGaps) => {
      const { ids, days, left, dayOf } = await stay(
        [themePark(), sight("n9102", 9, 1)],
        {
          count: 3,
          leaveGaps,
          // Worth a stop, but no better known than most.
          others: [sight("n9103", 9, 0.3, { score: 7 })],
        },
      );
      const day = days[dayOf("n9101")];
      expect(left).toEqual({});
      expect(ids[dayOf("n9101")]).toEqual(["n9101"]);
      expect(day.isLocked).toBe(true);
      const [stop] = day.stops as Record<string, unknown>[];
      expect(stop.description).toBe("整天待在樂園裡");
      expect(stop.duration_minutes).toBeGreaterThan(6 * 60);
      expect(dayOf("n9102")).toBeGreaterThanOrEqual(0);
    },
  );

  it("keeps one beside a better known sight a stop among others", async () => {
    const { days, left, dayOf } = await stay(
      [themePark(), sight("n9102", 9, 1)],
      { count: 3, others: [sight("n9103", 9, 0.5, { score: 10 })] },
    );
    expect(left).toEqual({});
    expect(dayOf("n9101")).toBe(dayOf("n9102"));
    expect(days[dayOf("n9101")].isLocked).toBeUndefined();
  });

  it("isn't made a stop by a famous sight less known than itself, or another park", async () => {
    const { ids, dayOf } = await stay([themePark({ score: 10 })], {
      count: 3,
      others: [
        sight("n9103", 9, 0.3, { score: 9 }),
        sight("n9104", 9, 0.4, {
          kind: { tourism: "theme_park" },
          score: 10,
          sitelinks: 60,
        }),
      ],
    });
    expect(ids[dayOf("n9101")]).toEqual(["n9101"]);
  });

  it("is a stop rather than left out when no whole day is free", async () => {
    const { left, dayOf } = await stay([themePark()], {
      count: 1,
      firstDayStartMinute: 11 * 60,
    });
    expect(left).toEqual({});
    expect(dayOf("n9101")).toBe(0);
  });
});

describe("buildStayDays with the gaps left empty (留白, ADR-0056)", () => {
  const eager: TripPreferences = {
    interests: ["culture", "shopping", "film"],
    shoppingWants: ["家電"],
  };

  it("plans the wanted places and nothing else, on whichever days", async () => {
    const wanted = [
      sight("n9101", 1, 0),
      sight("n9102", 9, 0),
      // Out of town: a day trip, without the famous sight beside it.
      sight("n9103", 25, 0),
    ];
    const { ids, days, left, dayOf } = await stay(wanted, {
      count: 5,
      preferences: eager,
      leaveGaps: true,
      others: [
        sight("n9104", 25, 1, { score: 7 }),
        sight("n9105", 0, 25, { score: 10 }),
        sight("n9106", 1, 1, { score: 10 }),
        sight("n9107", 0, 1, { score: 9, night: true }),
      ],
    });
    expect(left).toEqual({});
    expect(ids.flat().sort()).toEqual(["n9101", "n9102", "n9103"]);
    expect(ids).toHaveLength(5);
    expect(days[dayOf("n9103")].theme).toBe("東京 一日遊：想去n9103");
    for (const day of days) expect(day.meals).toEqual({});
  });

  it("starts the day later for a place not open first thing", async () => {
    const late = (hours: string) => ({ tags: { opening_hours: hours } });
    const { left, days } = await stay(
      [
        sight("n9101", 1, 0, late("10:00-16:00")),
        sight("n9102", -9, 0, late("13:00-18:00")),
      ],
      { count: 2, leaveGaps: true },
    );
    expect(left).toEqual({});
    expect(days.flatMap((d) => d.stops as unknown[])).toHaveLength(2);
  });

  it.each([true, false])(
    "leaves a day its place can't be on empty, or fills it (leaveGaps: %s)",
    async (leaveGaps) => {
      // Arriving at 14:00, after the only place wanted has shut.
      const { ids, left } = await stay(
        [sight("n9101", 1, 0, { tags: { opening_hours: "07:30-10:30" } })],
        {
          count: 2,
          leaveGaps,
          firstDayStartMinute: 14 * 60,
          others: [
            sight("n9105", 1, 1, { score: 10 }),
            sight("n9106", 0, 1, { score: 10 }),
          ],
        },
      );
      const others = ids.flat().filter((id) => id !== "n9101");
      expect(ids[0]).not.toContain("n9101");
      if (leaveGaps) {
        expect(ids[0]).toEqual([]);
        expect(others).toEqual([]);
      } else expect(ids.every((d) => d.length > 0)).toBe(true);
      // On the second day, or listed; never lost.
      expect(ids[1].includes("n9101") !== (left.n9101 !== undefined)).toBe(
        true,
      );
    },
  );

  it("gives empty days when nothing is wanted", async () => {
    const { ids, days } = await stay([], {
      count: 3,
      preferences: eager,
      leaveGaps: true,
    });
    expect(ids).toEqual([[], [], []]);
    expect(days.map((d) => d.theme)).toEqual(Array(3).fill("東京 探索"));
  });

  it("keeps the booked events and meals, and adds no dinner near a show", async () => {
    const { days } = await stay([sight("n9101", 1, 0)], {
      count: 2,
      leaveGaps: true,
      preferences: {
        fixedEvents: [
          {
            type: "concert",
            date: "2027-04-12",
            startTime: "19:00",
            venueName: "テスト名所1",
          },
          {
            type: "reservation",
            date: "2027-04-13",
            startTime: "12:00",
            venueName: "テスト食堂1",
          },
        ],
      },
    });
    const events = days.map((d) =>
      (d.stops as Record<string, unknown>[]).filter((s) => s.fixedEvent),
    );
    expect(events.map((e) => e.length)).toEqual([1, 0]);
    expect(days[0].meals).toEqual({});
    expect(Object.keys(days[1].meals as object)).toEqual(["lunch"]);
    expect(days.flatMap((d) => d.stops as unknown[]).length).toBe(2);
  });
});
