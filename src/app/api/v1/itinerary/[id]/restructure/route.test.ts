import { beforeEach, describe, expect, it, vi } from "vitest";
import { signInAs } from "@tests/setup/mockAuth";

const findFirst = vi.fn();

// Only the validation paths are exercised here, which return before any
// LLM work or quota charge.
const chargeMock = vi.fn();
vi.mock("@/lib/quota", () => ({
  chargePaidEdit: (...args: unknown[]) => chargeMock(...args),
}));
const updateMock = vi.fn();
const trashMock = vi.fn();
vi.mock("@/lib/db", () => ({
  prisma: {
    itinerary: {
      findFirst: (...args: unknown[]) => findFirst(...args),
      update: (...args: unknown[]) => updateMock(...args),
    },
    deletedDay: { createMany: (...args: unknown[]) => trashMock(...args) },
    // getActor checks the signed-in user still exists (#225).
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => ({
        id: where.id,
      }),
    },
    $transaction: async () => [],
  },
  j: (v: unknown) => v,
}));
// The generation pieces, for the apply path.
const stayDaysMock = vi.fn();
vi.mock("@/lib/cityStayDays", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cityStayDays")>()),
  buildStayDays: (...args: unknown[]) => stayDaysMock(...args),
}));
const lunchCalls: { stops: string[]; date?: string }[] = [];
vi.mock("@/lib/lunchNearSights", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/lunchNearSights")>()),
  withLunchNearSights: async (
    stops: { name: string }[],
    meals: Record<string, unknown>,
    context: { date?: string },
  ) => {
    lunchCalls.push({ stops: stops.map((s) => s.name), date: context.date });
    return { ...meals, lunch: { name: "By the sights" } };
  },
}));
type MealOptions = {
  extraDays?: number;
  usedPlaceIds?: Iterable<string>;
  firstDate?: string;
  extraDates?: Array<string | undefined>;
};
const mealCalls: { city: string; options?: MealOptions }[] = [];
// Each new transit day's route and date (its 10th argument).
const transitCalls: { from: string; to: string; date?: string }[] = [];
vi.mock("@/lib/itineraryCityGen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/itineraryCityGen")>()),
  generateTransitDayStops: async (
    from: string,
    to: string,
    ...rest: unknown[]
  ) => {
    transitCalls.push({ from, to, date: rest[7] as string | undefined });
    return [];
  },
  generateMealsAndAccommodation: async (
    city: string,
    nights: number,
    _c: unknown,
    _b: unknown,
    _p: unknown,
    options?: MealOptions,
  ) => {
    mealCalls.push({ city, options });
    return {
      accommodation: { name: "Hotel" },
      mealsByDay: Array.from({ length: nights }, () => ({})),
      ...(options?.extraDays
        ? {
            extraMealsByDay: Array.from(
              { length: options.extraDays },
              (_, i) => ({
                breakfast: { name: `${city} breakfast${i || ""}` },
                lunch: { name: `${city} lunch${i || ""}` },
              }),
            ),
          }
        : {}),
    };
  },
}));
vi.mock("@/lib/preferenceIntent", () => ({
  parsePreferenceIntent: async () => ({
    pace: null,
    startTimePreference: null,
    interestBoost: [],
    dietaryRestrictions: [],
    avoid: [],
  }),
}));

const { POST } = await import("./route");
const { computeStructuralDayIds, groupExistingDays, relinkCities } =
  await import("@/lib/restructureCities");

function restructure(cities: unknown[]) {
  return POST(
    new Request("http://test/api", {
      method: "POST",
      body: JSON.stringify({ cities }),
    }),
    { params: Promise.resolve({ id: "itin-1" }) },
  );
}

const city = (targetDays: number) => ({
  name: "京都",
  isNew: true,
  targetDays,
});

beforeEach(() => {
  findFirst.mockReset();
  signInAs({ id: "u1", email: "u1@example.com" });
  findFirst.mockResolvedValue(null);
});

describe("restructure input limits", () => {
  it("passes validation for a trip within the limits", async () => {
    const res = await restructure([city(14), city(14)]);
    // Gets as far as the itinerary lookup (mocked as not found).
    expect(res.status).toBe(404);
    expect(findFirst).toHaveBeenCalled();
  });

  it("rejects a city over the per-city day cap", async () => {
    const res = await restructure([city(15)]);
    expect(res.status).toBe(400);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("rejects a trip whose cities add up to more than the trip cap", async () => {
    const res = await restructure([city(14), city(14), city(3)]);
    expect(res.status).toBe(400);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("rejects an oversized city name", async () => {
    const res = await restructure([{ ...city(2), name: "a".repeat(201) }]);
    expect(res.status).toBe(400);
  });
});

describe("restructure keeps a booked event's day", () => {
  const concert = {
    type: "concert",
    date: "2026-11-12",
    startTime: "18:00",
    venueName: "東京巨蛋",
  };
  const concertStop = {
    name: "東京巨蛋",
    fixedEvent: {
      type: "concert",
      startTime: "18:00",
      endTime: "21:00",
      arriveBy: "17:00",
    },
  };

  beforeEach(() => {
    chargeMock.mockReset();
    findFirst.mockResolvedValue({
      id: "itin-1",
      userId: "u1",
      config: { preferences: { fixedEvents: [concert] } },
      days: [
        { id: "d1", day: 1, waypointCity: "東京", stops: [{ name: "淺草寺" }] },
        {
          id: "d2",
          day: 2,
          waypointCity: "東京",
          stops: [{ name: "上野公園" }, concertStop],
        },
        { id: "d3", day: 3, waypointCity: "東京", stops: [] },
      ],
    });
  });

  it("refuses to drop it, without charging the edit", async () => {
    const res = await restructure([
      { name: "東京", isNew: false, targetDays: 2, keepDayIds: ["d1", "d3"] },
    ]);

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      "第 2 天有固定行程（演唱會 11/12），不能移除",
    );
    expect(chargeMock).not.toHaveBeenCalled();
  });
});

describe("restructure plans new days like a fresh trip", () => {
  const concert = {
    type: "concert",
    date: "2026-11-12",
    startTime: "18:00",
    venueName: "東京巨蛋",
  };
  const concertStop = {
    name: "東京巨蛋",
    fixedEvent: { type: "concert", startTime: "18:00", endTime: "21:00" },
  };

  beforeEach(() => {
    chargeMock.mockReset();
    stayDaysMock.mockReset();
    stayDaysMock.mockImplementation(
      async (input: { cityName: string; count: number }) => ({
        days: Array.from({ length: input.count }, () => ({
          id: crypto.randomUUID(),
          theme: `${input.cityName} 文化巡禮`,
          stops: [],
        })),
        themedDays: input.count,
      }),
    );
    // 東京 11/11-11/13: day 2 has the concert, day 3 is the last.
    findFirst.mockResolvedValue({
      id: "itin-1",
      userId: "u1",
      config: {
        currency: "JPY",
        flightInfo: {
          departureDate: "2026-11-11",
          returnDate: "2026-11-13",
          arrivalCity: "NRT",
        },
        preferences: { fixedEvents: [concert], interests: ["culture"] },
      },
      days: [
        {
          id: "d1",
          day: 1,
          waypointCity: "東京",
          stops: [{ name: "淺草寺", placeId: "p-asakusa" }],
        },
        { id: "d2", day: 2, waypointCity: "東京", stops: [concertStop] },
        { id: "d3", day: 3, waypointCity: "東京", stops: [] },
      ],
    });
  });

  it("dates each new day by where it lands, and doesn't book the kept concert twice", async () => {
    // The day flying home now counts toward 大阪, the last city (#420): 東京
    // is 3 days (two kept, one new), 大阪 3 (transit, a new day, d3).
    const res = await restructure([
      {
        name: "東京",
        isNew: false,
        targetDays: 3,
        keepDayIds: ["d1", "d2", "d3"],
      },
      { name: "大阪", isNew: true, targetDays: 3 },
    ]);
    expect(res.status).toBe(200);

    const calls = stayDaysMock.mock.calls.map(([input]) => input);
    const tokyo = calls.find((c) => c.cityName === "東京");
    const osaka = calls.find((c) => c.cityName === "大阪");
    // 東京's new day follows its two kept sightseeing days, so 大阪 starts on
    // day 4: its transit day, then day 5.
    expect(tokyo).toMatchObject({ count: 1, firstDayNumber: 3 });
    expect([...tokyo.usedPlaceIds]).toContain("p-asakusa");
    expect(osaka).toMatchObject({ count: 1, firstDayNumber: 5 });

    const saved = updateMock.mock.calls.length
      ? updateMock.mock.calls[0][0].data.days
      : undefined;
    expect(saved?.map((d: { theme?: string }) => d.theme)).toEqual([
      undefined, // d1, kept as it was
      undefined, // d2, the concert
      "東京 文化巡禮",
      "移動日：前往大阪",
      "大阪 文化巡禮",
      undefined, // d3, the return day, now last
    ]);

    const ctx = stayDaysMock.mock.calls[0][1];
    expect(ctx.eventsOn(2)).toEqual([]); // on kept day 2 already
    expect(ctx.departureDate).toBe("2026-11-11");
  });

  // #797: a far seasonal place only loses its day when the stay has no other whole one.
  it("says how many whole days the city keeps, without the arrival day and days out", async () => {
    const wholeDaysKept = async () => {
      stayDaysMock.mockClear();
      const res = await restructure([
        {
          name: "東京",
          isNew: false,
          targetDays: 4,
          keepDayIds: ["d1", "d2", "d3"],
        },
      ]);
      expect(res.status).toBe(200);
      return stayDaysMock.mock.calls[0][0].otherWholeDays ?? 0;
    };
    expect(await wholeDaysKept()).toBe(1);

    const trip = await findFirst();
    trip.days[1].isLocked = true;
    findFirst.mockResolvedValue(trip);
    expect(await wholeDaysKept()).toBe(0);
  });

  // #316: the new days started over from the top of the pool, repeating the kept days' restaurants.
  it("tells the meal picks which restaurants the city's kept days already have, in every block", async () => {
    findFirst.mockResolvedValue({
      id: "itin-1",
      userId: "u1",
      config: {
        currency: "JPY",
        flightInfo: {
          departureDate: "2026-11-11",
          returnDate: "2026-11-13",
          arrivalCity: "NRT",
        },
      },
      days: [
        {
          id: "d1",
          day: 1,
          waypointCity: "東京",
          stops: [],
          meals: {
            lunch: { name: "A", placeId: "p-lunch" },
            dinner: { name: "B", placeId: "p-dinner" },
          },
        },
        {
          id: "d2",
          day: 2,
          waypointCity: "東京",
          stops: [],
          meals: { breakfast: { name: "C", placeId: "p-cafe" }, snack: null },
        },
        { id: "d3", day: 3, waypointCity: "東京", stops: [] },
      ],
    });
    mealCalls.length = 0;

    await restructure([
      { name: "東京", isNew: false, targetDays: 3, keepDayIds: ["d1", "d3"] },
      { name: "大阪", isNew: true, targetDays: 2 },
      { name: "東京", isNew: true, targetDays: 2 },
    ]);

    const used = (i: number) => [
      ...(mealCalls.filter((c) => c.city === "東京")[i]?.options
        ?.usedPlaceIds ?? []),
    ];
    // d2 was dropped, so its café is free to pick again
    expect(used(0).sort()).toEqual(["p-dinner", "p-lunch"]);
    expect(used(1).sort()).toEqual(["p-dinner", "p-lunch"]);
    expect([
      ...(mealCalls.find((c) => c.city === "大阪")?.options?.usedPlaceIds ??
        []),
    ]).toEqual([]);
  });

  // #325: the return day moved to 大阪 still had 東京's places and restaurants.
  it("empties the return day it moves to the new last city, keeping only what the traveler booked", async () => {
    const booked = {
      name: "東京巨蛋",
      fixedEvent: { type: "concert", startTime: "10:00", endTime: "12:00" },
    };
    findFirst.mockResolvedValue({
      id: "itin-1",
      userId: "u1",
      config: {
        currency: "JPY",
        flightInfo: {
          departureDate: "2026-11-11",
          returnDate: "2026-11-12",
          arrivalCity: "NRT",
        },
      },
      days: [
        { id: "d1", day: 1, waypointCity: "東京", stops: [] },
        {
          id: "d2",
          day: 2,
          theme: "返程日",
          waypointCity: "東京",
          stops: [{ placeId: "p-museum", lat: 35.7, lng: 139.7 }, booked],
          meals: {
            breakfast: { placeId: "p-cafe" },
            lunch: { placeId: "p-ramen" },
          },
          mealPositions: { lunch: 1 },
          skippedMeals: ["dinner"],
          weatherNote: "日落約 16:40",
        },
      ],
    });
    updateMock.mockReset();

    await restructure([
      { name: "東京", isNew: false, targetDays: 2, keepDayIds: ["d1", "d2"] },
      { name: "大阪", isNew: true, targetDays: 2 },
    ]);

    const saved = updateMock.mock.calls[0][0].data.days as Record<
      string,
      unknown
    >[];
    expect(saved.at(-1)).toEqual({
      id: "d2",
      day: saved.length,
      theme: "返程日",
      waypointCity: "大阪",
      stops: [booked],
      meals: {},
    });
  });
});

describe("restructure with a new city before an existing one", () => {
  beforeEach(() => {
    chargeMock.mockReset();
    updateMock.mockReset();
    trashMock.mockReset();
    stayDaysMock.mockReset();
    stayDaysMock.mockImplementation(
      async (input: { cityName: string; count: number }) => ({
        days: Array.from({ length: input.count }, () => ({
          id: crypto.randomUUID(),
          theme: `AI ${input.cityName}`,
          stops: [],
        })),
        themedDays: input.count,
      }),
    );
    // 東京 d1 + its day to 京都 (d2); 京都 d3, d4 and the trip's last day d5.
    findFirst.mockResolvedValue({
      id: "itin-1",
      userId: "u1",
      title: "東京京都 5 天",
      config: {
        currency: "JPY",
        flightInfo: {
          departureDate: "2026-11-11",
          returnDate: "2026-11-15",
          arrivalCity: "NRT",
        },
      },
      days: [
        { id: "d1", day: 1, theme: "東京1", waypointCity: "東京", stops: [] },
        {
          id: "d2",
          day: 2,
          theme: "移動日：前往京都",
          isTransitDay: true,
          transitTo: "京都",
          waypointCity: "東京",
          stops: [],
          meals: {
            breakfast: { name: "東京早餐" },
            lunch: { name: "京都午餐" },
            dinner: { name: "京都晚餐" },
          },
        },
        { id: "d3", day: 3, theme: "京都3", waypointCity: "京都", stops: [] },
        { id: "d4", day: 4, theme: "京都4", waypointCity: "京都", stops: [] },
        { id: "d5", day: 5, theme: "返程日", waypointCity: "京都", stops: [] },
      ],
    });
  });

  const themes = () =>
    updateMock.mock.calls[0][0].data.days.map(
      (d: { theme: string }) => d.theme,
    );

  it("keeps every existing day with the day counts the wizard now sends", async () => {
    await restructure([
      { name: "東京", isNew: false, targetDays: 1, keepDayIds: ["d1", "d2"] },
      { name: "名古屋", isNew: true, targetDays: 2 },
      {
        name: "京都",
        isNew: false,
        targetDays: 4,
        keepDayIds: ["d3", "d4", "d5"],
      },
    ]);
    expect(themes()).toEqual([
      "東京1",
      "移動日：前往名古屋",
      "AI 名古屋",
      "移動日：前往京都",
      "京都3",
      "京都4",
      "返程日",
    ]);
    expect(trashMock).not.toHaveBeenCalled();
    // #378: the title's day count follows the trip's.
    expect(updateMock.mock.calls[0][0].data.title).toBe("東京京都 7 天");
  });

  // ADR-0051 (#597)
  it("finds a locked sight's lunch by it, and tells new days what kept days eat", async () => {
    lunchCalls.length = 0;
    const trip = await findFirst();
    trip.days[2].meals = { lunch: { name: "Kept", placeId: "osm:kept" } };
    findFirst.mockResolvedValue(trip);
    await restructure([
      { name: "東京", isNew: false, targetDays: 1, keepDayIds: ["d1", "d2"] },
      {
        name: "名古屋",
        isNew: true,
        targetDays: 3,
        lockedAttractions: [
          { placeId: "osm:castle", name: "名古屋城", lat: 35.18, lng: 136.9 },
        ],
      },
      {
        name: "京都",
        isNew: false,
        targetDays: 4,
        keepDayIds: ["d3", "d4", "d5"],
      },
    ]);
    // 名古屋: the transit day on the 12th, one new day, then the locked one.
    expect(lunchCalls).toEqual([{ stops: ["名古屋城"], date: "2026-11-14" }]);
    const locked = updateMock.mock.calls[0][0].data.days.find(
      (d: { isLocked?: boolean }) => d.isLocked,
    );
    expect(locked.meals.lunch.name).toBe("By the sights");
    expect(stayDaysMock.mock.calls[0][1].tripMeals).toContain("osm:kept");
  });

  // #511: new days were planned undated, so a place closed that day could be picked.
  it("dates the new transit days and 名古屋's meals by where they land", async () => {
    transitCalls.length = 0;
    mealCalls.length = 0;
    await restructure([
      { name: "東京", isNew: false, targetDays: 1, keepDayIds: ["d1", "d2"] },
      { name: "名古屋", isNew: true, targetDays: 2 },
      {
        name: "京都",
        isNew: false,
        targetDays: 4,
        keepDayIds: ["d3", "d4", "d5"],
      },
    ]);
    // Day 2 to 名古屋, day 3 in 名古屋, day 4 to 京都.
    expect(transitCalls).toEqual([
      { from: "東京", to: "名古屋", date: "2026-11-12" },
      { from: "名古屋", to: "京都", date: "2026-11-14" },
    ]);
    expect(mealCalls.find((c) => c.city === "名古屋")?.options).toMatchObject({
      firstDate: "2026-11-13",
      // Arriving on the transit day; breakfast before leaving for 京都.
      extraDates: ["2026-11-12", "2026-11-14"],
    });
  });

  // #290: these transit days used to have no meals at all, not even slots to pick.
  // #295: then no breakfast, and none at all into 京都; the replaced 東京 → 京都 day had them.
  it("gives both new transit days their meals, from the day they replace and 名古屋's picks", async () => {
    await restructure([
      { name: "東京", isNew: false, targetDays: 1, keepDayIds: ["d1", "d2"] },
      { name: "名古屋", isNew: true, targetDays: 2 },
      {
        name: "京都",
        isNew: false,
        targetDays: 4,
        keepDayIds: ["d3", "d4", "d5"],
      },
    ]);
    const days = updateMock.mock.calls[0][0].data.days as {
      theme: string;
      meals?: Record<string, unknown>;
    }[];
    const meals = (theme: string) => days.find((d) => d.theme === theme)?.meals;
    // breakfast still in 東京, from the replaced day; lunch from 名古屋's candidates
    expect(meals("移動日：前往名古屋")).toEqual({
      breakfast: { name: "東京早餐" },
      lunch: { name: "名古屋 lunch" },
    });
    // breakfast from 名古屋's candidates, searched anyway; the rest in 京都, from the replaced day
    expect(meals("移動日：前往京都")).toEqual({
      breakfast: { name: "名古屋 breakfast1" },
      lunch: { name: "京都午餐" },
      dinner: { name: "京都晚餐" },
    });
  });

  it("puts a kept day that no longer fits in the trash rather than losing it", async () => {
    // The old counts: 京都's new transit day leaves no room for d4.
    await restructure([
      { name: "東京", isNew: false, targetDays: 2, keepDayIds: ["d1", "d2"] },
      { name: "名古屋", isNew: true, targetDays: 2 },
      {
        name: "京都",
        isNew: false,
        targetDays: 3,
        keepDayIds: ["d3", "d4", "d5"],
      },
    ]);
    const trashed = trashMock.mock.calls[0][0].data.map(
      (row: { day: { id: string } }) => row.day.id,
    );
    expect(trashed).toEqual(["d4"]); // not d2: a new day to 京都 replaces it
  });
});

describe("restructure with existing cities removed or reordered", () => {
  beforeEach(() => {
    chargeMock.mockReset();
    updateMock.mockReset();
    trashMock.mockReset();
    stayDaysMock.mockReset();
    stayDaysMock.mockImplementation(
      async (input: { cityName: string; count: number }) => ({
        days: Array.from({ length: input.count }, () => ({
          id: crypto.randomUUID(),
          theme: `AI ${input.cityName}`,
          stops: [],
        })),
        themedDays: input.count,
      }),
    );
    // 東京 d1 + d2 to 京都; 京都 d3 + d4 to 大阪; 大阪 d5 and the trip's last day d6.
    const transit = (id: string, day: number, from: string, to: string) => ({
      id,
      day,
      theme: `移動日：前往${to}`,
      isTransitDay: true,
      transitTo: to,
      waypointCity: from,
      stops: [],
    });
    findFirst.mockResolvedValue({
      id: "itin-1",
      userId: "u1",
      config: {
        currency: "JPY",
        flightInfo: {
          departureDate: "2026-11-11",
          returnDate: "2026-11-16",
          arrivalCity: "NRT",
        },
      },
      days: [
        { id: "d1", day: 1, theme: "東京1", waypointCity: "東京", stops: [] },
        transit("d2", 2, "東京", "京都"),
        { id: "d3", day: 3, theme: "京都3", waypointCity: "京都", stops: [] },
        transit("d4", 4, "京都", "大阪"),
        { id: "d5", day: 5, theme: "大阪5", waypointCity: "大阪", stops: [] },
        { id: "d6", day: 6, theme: "返程日", waypointCity: "大阪", stops: [] },
      ],
    });
  });

  const saved = () =>
    updateMock.mock.calls[0][0].data.days as {
      id: string;
      theme: string;
      transitTo?: string;
      waypointCity?: string;
    }[];
  const themes = () => saved().map((d) => d.theme);

  it("sends the day before a removed city on to the next one", async () => {
    await restructure([
      { name: "東京", isNew: false, targetDays: 2, keepDayIds: ["d1", "d2"] },
      { name: "大阪", isNew: false, targetDays: 2, keepDayIds: ["d5", "d6"] },
    ]);
    expect(themes()).toEqual(["東京1", "移動日：前往大阪", "大阪5", "返程日"]);
    expect(saved()[1].transitTo).toBe("大阪");
    const trashed = trashMock.mock.calls[0][0].data.map(
      (row: { day: { id: string } }) => row.day.id,
    );
    expect(trashed).toEqual(["d3", "d4"]);
  });

  it("points every transit day at the city after it when two cities swap", async () => {
    transitCalls.length = 0;
    await restructure([
      { name: "京都", isNew: false, targetDays: 2, keepDayIds: ["d3", "d4"] },
      { name: "東京", isNew: false, targetDays: 2, keepDayIds: ["d1", "d2"] },
      { name: "大阪", isNew: false, targetDays: 2, keepDayIds: ["d5", "d6"] },
    ]);
    expect(themes()).toEqual([
      "京都3",
      "移動日：前往東京",
      "東京1",
      "移動日：前往大阪",
      "大阪5",
      "返程日",
    ]);
    // The refreshed days keep their place: day 2 and day 4 (#511).
    expect(transitCalls).toEqual([
      { from: "京都", to: "東京", date: "2026-11-12" },
      { from: "東京", to: "大阪", date: "2026-11-14" },
    ]);
  });

  it("plans the refreshed transit days undated when the trip has no departure date", async () => {
    const trip = await findFirst.getMockImplementation()?.();
    findFirst.mockResolvedValueOnce({
      ...trip,
      config: { ...trip.config, flightInfo: { arrivalCity: "NRT" } },
    });
    transitCalls.length = 0;
    await restructure([
      { name: "京都", isNew: false, targetDays: 2, keepDayIds: ["d3", "d4"] },
      { name: "東京", isNew: false, targetDays: 2, keepDayIds: ["d1", "d2"] },
      { name: "大阪", isNew: false, targetDays: 2, keepDayIds: ["d5", "d6"] },
    ]);
    expect(transitCalls.map((c) => c.date)).toEqual([undefined, undefined]);
  });

  // #420: the last city moved before another, or removed, broke the route.
  // The request is what the wizard sends for the new order, so its day
  // counts are checked against what the route builds.
  const wizardRequest = (order: string[]) => {
    const lites = [
      { id: "d1", day: 1, waypointCity: "東京", stopCount: 0 },
      {
        id: "d2",
        day: 2,
        waypointCity: "東京",
        stopCount: 0,
        isTransitDay: true,
      },
      { id: "d3", day: 3, waypointCity: "京都", stopCount: 0 },
      {
        id: "d4",
        day: 4,
        waypointCity: "京都",
        stopCount: 0,
        isTransitDay: true,
      },
      { id: "d5", day: 5, waypointCity: "大阪", stopCount: 0 },
      { id: "d6", day: 6, waypointCity: "大阪", stopCount: 0 },
    ];
    const blocks = groupExistingDays(lites, computeStructuralDayIds(lites));
    return relinkCities(
      order.map((name) => blocks.find((b) => b.name === name)!),
    ).map((c) => ({
      name: c.name,
      isNew: false,
      targetDays: c.targetDays,
      keepDayIds: c.existingDayIds.filter((id) => c.keepDayIds.has(id)),
    }));
  };
  const trashed = () =>
    trashMock.mock.calls.length
      ? trashMock.mock.calls[0][0].data.map(
          (row: { day: { id: string } }) => row.day.id,
        )
      : [];

  it("gives the old last city a day to the next one, and closes the trip in the new last city", async () => {
    // 大阪 trades the day flying home for a day to 京都; 京都 trades its day
    // to 大阪 for the day flying home.
    const request = wizardRequest(["東京", "大阪", "京都"]);
    await restructure(request);
    expect(saved()).toHaveLength(
      request.reduce((sum, c) => sum + c.targetDays, 0),
    );
    expect(themes()).toEqual([
      "東京1",
      "移動日：前往大阪",
      "大阪5",
      "移動日：前往京都",
      "京都3",
      "返程日",
    ]);
    expect(saved().map((d) => d.transitTo ?? null)).toEqual([
      null,
      "大阪",
      null,
      "京都",
      null,
      null,
    ]);
    expect(saved()[5]).toMatchObject({ id: "d6", waypointCity: "京都" });
    expect(trashed()).toEqual([]);
  });

  it("keeps the day flying home when the last city is removed", async () => {
    const request = wizardRequest(["東京", "京都"]);
    await restructure(request);
    expect(saved()).toHaveLength(
      request.reduce((sum, c) => sum + c.targetDays, 0),
    );
    expect(themes()).toEqual(["東京1", "移動日：前往京都", "京都3", "返程日"]);
    expect(saved()[3]).toMatchObject({ id: "d6", waypointCity: "京都" });
    expect(trashed()).toEqual(["d5"]);
  });
});

describe("restructure with a city visited twice", () => {
  beforeEach(() => {
    chargeMock.mockReset();
    updateMock.mockReset();
    trashMock.mockReset();
    stayDaysMock.mockReset();
    stayDaysMock.mockImplementation(
      async (input: { cityName: string; count: number }) => ({
        days: Array.from({ length: input.count }, () => ({
          id: crypto.randomUUID(),
          theme: `AI ${input.cityName}`,
          stops: [],
        })),
        themedDays: input.count,
      }),
    );
    const transit = (id: string, day: number, from: string, to: string) => ({
      id,
      day,
      theme: `移動日：前往${to}`,
      isTransitDay: true,
      transitTo: to,
      waypointCity: from,
      stops: [],
    });
    // 東京 d1 + d2 to 京都; 京都 d3 + d4 back to 東京; 東京 d5 and the last day d6.
    findFirst.mockResolvedValue({
      id: "itin-1",
      userId: "u1",
      config: {
        currency: "JPY",
        flightInfo: {
          departureDate: "2026-11-11",
          returnDate: "2026-11-16",
          arrivalCity: "NRT",
        },
      },
      days: [
        { id: "d1", day: 1, theme: "東京1", waypointCity: "東京", stops: [] },
        transit("d2", 2, "東京", "京都"),
        { id: "d3", day: 3, theme: "京都3", waypointCity: "京都", stops: [] },
        transit("d4", 4, "京都", "東京"),
        { id: "d5", day: 5, theme: "東京5", waypointCity: "東京", stops: [] },
        { id: "d6", day: 6, theme: "返程日", waypointCity: "東京", stops: [] },
      ],
    });
  });

  const themes = () =>
    updateMock.mock.calls[0][0].data.days.map(
      (d: { theme: string }) => d.theme,
    );

  it("keeps both stays apart when one of them grows", async () => {
    await restructure([
      { name: "東京", isNew: false, targetDays: 2, keepDayIds: ["d1", "d2"] },
      { name: "京都", isNew: false, targetDays: 2, keepDayIds: ["d3", "d4"] },
      { name: "東京", isNew: false, targetDays: 3, keepDayIds: ["d5", "d6"] },
    ]);
    expect(themes()).toEqual([
      "東京1",
      "移動日：前往京都",
      "京都3",
      "移動日：前往東京",
      "東京5",
      "AI 東京",
      "返程日",
    ]);
    expect(trashMock).not.toHaveBeenCalled();
  });
});
