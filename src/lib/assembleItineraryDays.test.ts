import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  FlightInfo,
  PreferenceIntent,
  TripPreferences,
} from "@/lib/schemas";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";
import { airportTransferMinutes } from "@/lib/airportTransfer";
import { computeArrivalDayStartMinute } from "@/lib/scheduler/arrivalDayStart";

// Form-fidelity wiring tests: does each field on the home-page form actually
// reach the generator that's supposed to act on it? Every generator is
// mocked, so these only check plumbing, not LLM output quality.
//
// These started as `it.fails` known gaps (docs/process.md 2026-10-03 §6) and
// were flipped to plain `it` as plan/form-preference-wiring.md phase 1 fixed
// each one.

const planTripMock = vi.fn();
const dayStopsMock = vi.fn();
const themeByDayMock = vi.fn();
const coreIdsMock = vi.fn();
const lunchNearMock = vi.fn();
const transitStopsMock = vi.fn();
const departureStopsMock = vi.fn();
const mealsMock = vi.fn();
const parseIntentMock = vi.fn();
const planEventsMock = vi.fn();

vi.mock("@/lib/tripPlan", () => ({
  planTrip: (...args: unknown[]) => planTripMock(...args),
}));
vi.mock("@/lib/preferenceIntent", () => ({
  parsePreferenceIntent: (...args: unknown[]) => parseIntentMock(...args),
}));
vi.mock("@/lib/itineraryCityGen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/itineraryCityGen")>()),
  generateThemedDayStops: async (...args: unknown[]) => ({
    stopsByDay: await dayStopsMock(...args),
    themeByDay: themeByDayMock(...args),
    coreIdsByDay: coreIdsMock(...args),
  }),
  generateTransitDayStops: (...args: unknown[]) => transitStopsMock(...args),
  generateDepartureDayStops: (...args: unknown[]) =>
    departureStopsMock(...args),
  generateMealsAndAccommodation: (...args: unknown[]) => mealsMock(...args),
}));

vi.mock("@/lib/lunchNearSights", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/lunchNearSights")>()),
  withLunchNearSights: async (...args: unknown[]) =>
    (await lunchNearMock(...args)) ?? args[1],
}));
vi.mock("@/lib/fixedEventVenues", () => ({
  planDayEvents: (...args: unknown[]) => planEventsMock(...args),
  restaurantNear: (...args: unknown[]) => restaurantNearMock(...args),
}));
const findRentalMock = vi.fn();
const findSuburbMock = vi.fn();
const inSeasonMock = vi.fn();
const climateMock = vi.fn();
vi.mock("@/lib/climate", () => ({
  isInSeason: (...args: unknown[]) => inSeasonMock(...args),
  getClimate: (...args: unknown[]) => climateMock(...args),
}));
const restaurantNearMock = vi.fn();
vi.mock("@/lib/suburbTrips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/suburbTrips")>()),
  findSuburbPlace: (...args: unknown[]) => findSuburbMock(...args),
}));
vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async () => ({ lat: 35.68, lng: 139.76 }),
}));
vi.mock("@/lib/carRental", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/carRental")>()),
  findCarRental: (...args: unknown[]) => findRentalMock(...args),
}));

const findClassicMock = vi.fn();
vi.mock("@/lib/classicDayTrips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/classicDayTrips")>()),
  findClassicDayTrip: (...args: unknown[]) => findClassicMock(...args),
}));
const nightMarketsMock = vi.fn();
const soakMock = vi.fn();
const campsiteMock = vi.fn();
vi.mock("@/lib/domesticInterests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/domesticInterests")>()),
  findNightMarkets: (...args: unknown[]) => nightMarketsMock(...args),
  findHotSpringSoak: (...args: unknown[]) => soakMock(...args),
  findCampsite: (...args: unknown[]) => campsiteMock(...args),
}));
const findFilmMock = vi.fn();
vi.mock("@/lib/filmLocations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/filmLocations")>()),
  findFilmDay: (...args: unknown[]) => findFilmMock(...args),
}));
const findSeasonalMock = vi.fn();
vi.mock("@/lib/seasonalHighlights", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seasonalHighlights")>()),
  findSeasonalDay: (...args: unknown[]) => findSeasonalMock(...args),
}));

const { assembleItineraryDays } = await import("./assembleItineraryDays");

// 東京 3 days -> transit day -> 大阪 2 days (incl. transit) -> return day.
const flight: FlightInfo = {
  departureCity: "TPE",
  arrivalCity: "NRT",
  returnDepartureCity: "KIX",
  departureDate: "2026-12-01",
  returnDate: "2026-12-06",
  arrivalTime: "15:00",
  returnDepartureTime: "18:30",
};

// Argument positions of the generators' preferenceIntent / budget params.
const DAY_STOPS_BUDGET = 4;
const DAY_STOPS_INTENT = 5;
const DAY_STOPS_FIRST_START = 6;
const DAY_STOPS_LODGING = 7;
const DAY_STOPS_FIRST_THEME = 8;
const DEPARTURE_LODGING = 6;
const TRANSIT_BUDGET = 3;
const TRANSIT_INTENT = 4;
const DEPARTURE_TIME = 2;
const DEPARTURE_BUDGET = 3;
const DEPARTURE_INTENT = 4;
const MEALS_BUDGET = 3;

function run(
  prompt: string | undefined,
  preferences: TripPreferences | undefined,
) {
  return assembleItineraryDays(flight, prompt, preferences, "test-model");
}

// Lands early enough for lunch on day 1; `flight` lands after it (#697).
function runFromMorning(
  prompt: string | undefined,
  preferences: TripPreferences | undefined,
) {
  return assembleItineraryDays(
    { ...flight, arrivalTime: "09:00" },
    prompt,
    preferences,
    "test-model",
  );
}

function intentsPassed(): PreferenceIntent[] {
  const intents = [
    ...dayStopsMock.mock.calls.map((c) => c[DAY_STOPS_INTENT]),
    ...transitStopsMock.mock.calls.map((c) => c[TRANSIT_INTENT]),
    ...departureStopsMock.mock.calls.map((c) => c[DEPARTURE_INTENT]),
  ];
  // Otherwise a loop over this list passes vacuously if nothing was called.
  expect(intents.length).toBeGreaterThan(0);
  return intents;
}

beforeEach(() => {
  vi.clearAllMocks();
  planTripMock.mockResolvedValue({
    title: "東京大阪",
    currency: "JPY",
    cities: [
      { name: "東京", days: 3 },
      { name: "大阪", days: 2 },
    ],
  });
  dayStopsMock.mockImplementation(async (_city: string, count: number) =>
    Array.from({ length: count }, () => []),
  );
  themeByDayMock.mockImplementation((_city: string, count: number) =>
    Array.from({ length: count }, () => undefined),
  );
  transitStopsMock.mockResolvedValue([]);
  departureStopsMock.mockResolvedValue([]);
  mealsMock.mockImplementation(async (_city: string, nights: number) => ({
    accommodation: { name: "Hotel" },
    mealsByDay: Array.from({ length: nights }, () => ({})),
  }));
  parseIntentMock.mockResolvedValue(NEUTRAL_PREFERENCE_INTENT);
  planEventsMock.mockImplementation(async () => ({ fixed: [], meals: {} }));
  // No suburb place or seasonal day unless a test offers one.
  findSuburbMock.mockResolvedValue(undefined);
  findSeasonalMock.mockResolvedValue(undefined);
  findFilmMock.mockResolvedValue(undefined);
  findClassicMock.mockResolvedValue(undefined);
  climateMock.mockResolvedValue(undefined);
  restaurantNearMock.mockResolvedValue(undefined);
});

describe("assembleItineraryDays — transit day", () => {
  it("tells the transit day what was already seen in the city it leaves", async () => {
    dayStopsMock.mockImplementation(async (city: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        city === "東京" ? [{ name: `東京景點${i}`, placeId: `t${i}` }] : [],
      ),
    );

    await run(undefined, undefined);

    expect(transitStopsMock.mock.calls[0][7]).toEqual([
      "東京景點0",
      "東京景點1",
      "東京景點2",
    ]);
  });
});

describe("assembleItineraryDays — form field wiring", () => {
  it("passes the form's pace/budget/interests and free text to planTrip", async () => {
    const prefs: TripPreferences = {
      pace: "intensive",
      budget: "luxury",
      interests: ["food"],
      travelers: 3,
    };
    await run("想多逛美術館", prefs);

    expect(planTripMock).toHaveBeenCalledWith(
      flight,
      "想多逛美術館",
      prefs,
      "test-model",
    );
  });

  it("budget (預算) reaches every attraction, meal and lodging generator", async () => {
    await run(undefined, { budget: "budget" });

    expect(dayStopsMock.mock.calls.map((c) => c[DAY_STOPS_BUDGET])).toEqual([
      "budget",
      "budget",
    ]);
    expect(transitStopsMock.mock.calls[0][TRANSIT_BUDGET]).toBe("budget");
    expect(departureStopsMock.mock.calls[0][DEPARTURE_BUDGET]).toBe("budget");
    expect(mealsMock.mock.calls.map((c) => c[MEALS_BUDGET])).toEqual([
      "budget",
      "budget",
    ]);
  });

  it("arrival time (抵達時間) pushes back only the first city's first day", async () => {
    await run(undefined, undefined);

    // Landing at 成田: immigration, then the ride into 東京 (airportTransfer.ts).
    expect(dayStopsMock.mock.calls[0][DAY_STOPS_FIRST_START]).toBe(
      computeArrivalDayStartMinute(
        15 * 60,
        60 + airportTransferMinutes("NRT")!,
      ),
    );
    expect(dayStopsMock.mock.calls[1][DAY_STOPS_FIRST_START]).toBeUndefined();
  });

  it("return departure time (回程出發時間) reaches the departure-day generator", async () => {
    await run(undefined, undefined);

    expect(departureStopsMock.mock.calls[0][DEPARTURE_TIME]).toBe("18:30");
  });

  it("schedules each city's stops around its chosen lodging", async () => {
    let mealsDone = false;
    mealsMock.mockImplementation(async (_city: string, nights: number) => {
      await Promise.resolve();
      mealsDone = true;
      return {
        accommodation: { name: "Hotel", lat: 35.68, lng: 139.77 },
        mealsByDay: Array.from({ length: nights }, () => ({})),
      };
    });
    dayStopsMock.mockImplementation(async (_city: string, count: number) => {
      // the lodging has to be known before stops can be scored by distance
      expect(mealsDone).toBe(true);
      return Array.from({ length: count }, () => []);
    });

    await run(undefined, undefined);

    for (const call of dayStopsMock.mock.calls)
      expect(call[DAY_STOPS_LODGING]).toEqual({ lat: 35.68, lng: 139.77 });
    expect(departureStopsMock.mock.calls[0][DEPARTURE_LODGING]).toEqual({
      lat: 35.68,
      lng: 139.77,
    });
  });

  it("leaves the lodging location unset when the hotel has no coordinates", async () => {
    await run(undefined, undefined);
    // default mock accommodation is { name: "Hotel" } — generators fall back to the city center
    expect(dayStopsMock.mock.calls[0][DAY_STOPS_LODGING]).toBeUndefined();
  });

  it("a round-trip loop doesn't revisit places from the first stay in the arrival city", async () => {
    planTripMock.mockResolvedValue({
      title: "loop",
      currency: "JPY",
      cities: [
        { name: "東京", days: 2 },
        { name: "鎌倉", days: 2 },
        { name: "東京", days: 1 },
      ],
    });
    dayStopsMock.mockImplementation(async (city: string, count: number) =>
      Array.from({ length: count }, (_, i) => [{ placeId: `${city}-${i}` }]),
    );

    await run(undefined, undefined);

    // calls: 東京 (first stay), 鎌倉 — the final 東京 block is only a transit + departure day
    const lockedForDeparture = departureStopsMock.mock.calls[0][5] as string[];
    expect(lockedForDeparture).toEqual(
      expect.arrayContaining(["東京-0", "東京-1"]),
    );
    // the transit day arriving back in 東京 mustn't repeat them either
    const backToTokyo = transitStopsMock.mock.calls.find(
      (c) => c[1] === "東京",
    )!;
    expect(backToTokyo[5]).toEqual(
      expect.arrayContaining(["東京-0", "東京-1"]),
    );
  });

  // #312: back in 雷克雅維克, day 10 had day 1's restaurants again.
  it("a round-trip loop goes on to meals the first stay in the city didn't have", async () => {
    planTripMock.mockResolvedValue({
      title: "loop",
      currency: "JPY",
      cities: [
        { name: "東京", days: 2 },
        { name: "鎌倉", days: 2 },
        { name: "東京", days: 1 },
      ],
    });

    await run(undefined, undefined);

    // 東京 first: 2 days + the morning leaving; 鎌倉: transit + 1 day + the morning leaving
    expect(mealsMock.mock.calls.map((c) => [c[0], c[5]])).toEqual([
      ["東京", { extraDays: 1, earlierDays: 0, firstDate: "2026-12-01" }],
      ["鎌倉", { extraDays: 1, earlierDays: 0, firstDate: "2026-12-03" }],
      ["東京", { extraDays: 0, earlierDays: 3, firstDate: "2026-12-05" }],
    ]);
  });

  it("gives transit days the meals after arriving, and keeps every other day's meals aligned", async () => {
    mealsMock.mockImplementation(
      async (
        city: string,
        mealDays: number,
        _c: unknown,
        _b: unknown,
        _p: unknown,
        options?: { extraDays?: number },
      ) => ({
        accommodation: { name: `${city} Hotel` },
        mealsByDay: Array.from({ length: mealDays }, (_, i) => ({
          breakfast: `${city}-B${i}`,
          lunch: `${city}-L${i}`,
        })),
        ...(options?.extraDays
          ? {
              extraMealsByDay: [
                { breakfast: `${city}-leaving`, lunch: `${city}-extra` },
              ],
            }
          : {}),
      }),
    );

    const result = await runFromMorning(undefined, undefined);
    const days = result!.days as Array<{
      isTransitDay?: boolean;
      meals?: Record<string, unknown>;
    }>;

    // 東京: 3 sightseeing days. 大阪 (2 days): transit day + 1 sightseeing day + the return day.
    expect(mealsMock.mock.calls.map((c) => [c[0], c[1], c[5]])).toEqual([
      ["東京", 3, { extraDays: 1, earlierDays: 0, firstDate: "2026-12-01" }],
      ["大阪", 3, { extraDays: 0, earlierDays: 0, firstDate: "2026-12-04" }],
    ]);
    expect(days.map((d) => d.meals?.lunch)).toEqual([
      "東京-L0",
      "東京-L1",
      "東京-L2",
      "大阪-L0",
      "大阪-L1",
      "大阪-L2",
    ]);
    const transit = days.find((d) => d.isTransitDay)!;
    // breakfast is still in 東京 that morning (ADR-0009)
    expect(transit.meals).toEqual({
      breakfast: "東京-leaving",
      lunch: "大阪-L0",
    });
  });

  it("pace (步調) reaches the per-day scheduler", async () => {
    await run(undefined, { pace: "intensive" });

    for (const intent of intentsPassed()) expect(intent.pace).toBe("intensive");
  });

  it("interests (興趣) reach the scheduler's interest weighting", async () => {
    await run(undefined, { interests: ["culture", "nature"] });

    for (const intent of intentsPassed()) {
      expect(intent.interestBoost).toEqual(
        expect.arrayContaining(["culture", "nature"]),
      );
    }
  });

  it("free-text prompt is parsed into a PreferenceIntent and used for every day", async () => {
    const parsed: PreferenceIntent = {
      ...NEUTRAL_PREFERENCE_INTENT,
      startTimePreference: "early",
      avoid: ["long_walks"],
    };
    parseIntentMock.mockResolvedValue(parsed);

    await run("早點出門，不想走太多路", undefined);

    expect(parseIntentMock).toHaveBeenCalledWith(
      "早點出門，不想走太多路",
      "test-model",
    );
    for (const intent of intentsPassed()) {
      expect(intent).toMatchObject({
        startTimePreference: "early",
        avoid: ["long_walks"],
      });
    }
  });

  it("dietary restrictions from free text reach the meal generator", async () => {
    parseIntentMock.mockResolvedValue({
      ...NEUTRAL_PREFERENCE_INTENT,
      dietaryRestrictions: ["no_seafood"],
    });

    await run("不吃海鮮", undefined);

    expect(mealsMock).toHaveBeenCalled();
    for (const call of mealsMock.mock.calls) {
      expect(call).toContainEqual(
        expect.objectContaining({ dietaryRestrictions: ["no_seafood"] }),
      );
    }
  });

  it("gives every night a 小酌 except the return day, which ends at the airport", async () => {
    mealsMock.mockImplementation(async (_city: string, nights: number) => ({
      accommodation: { name: "Hotel" },
      mealsByDay: Array.from({ length: nights }, () => ({
        dinner: { name: "D" },
        nightcap: { name: "Bar" },
      })),
    }));

    const result = await run(undefined, { drinks: ["alcohol"] });

    const days = result!.days;
    expect(
      days
        .slice(0, -1)
        .every((d) => (d.meals as { nightcap?: unknown }).nightcap),
    ).toBe(true);
    expect(
      (days[days.length - 1].meals as { nightcap?: unknown }).nightcap,
    ).toBeUndefined();
  });

  it("drinks (飲品) reach the meal generator", async () => {
    await run(undefined, { drinks: ["coffee", "tea"] });

    expect(mealsMock).toHaveBeenCalled();
    for (const call of mealsMock.mock.calls) {
      expect(call).toContainEqual(
        expect.objectContaining({ drinks: ["coffee", "tea"] }),
      );
    }
  });
});

describe("assembleItineraryDays — themed days", () => {
  it("titles a sightseeing day by its theme, and a day without one as 探索", async () => {
    themeByDayMock.mockImplementation((city: string) =>
      city === "東京" ? ["culture", undefined, "nature"] : ["culture"],
    );

    const result = await run(undefined, undefined);

    expect(
      result!.days.filter((d) => !d.isTransitDay).map((d) => d.theme),
    ).toEqual([
      "東京 文化巡禮",
      "東京 探索",
      "東京 自然漫遊",
      "大阪 文化巡禮",
      "返程日",
    ]);
  });

  it("continues the theme rotation from city to city", async () => {
    await run(undefined, undefined);

    // 東京 has 3 sightseeing days, so 大阪's first day is the trip's 4th.
    expect(
      dayStopsMock.mock.calls.map((c) => c[DAY_STOPS_FIRST_THEME]),
    ).toEqual([0, 3]);
  });
});

// 固定行程: each event reaches the day it falls on.
describe("assembleItineraryDays — fixed events", () => {
  const concert = {
    type: "concert" as const,
    date: "2026-12-02",
    startTime: "18:00",
    venueName: "東京巨蛋",
  };
  const lunch = {
    type: "reservation" as const,
    date: "2026-12-03",
    startTime: "12:00",
    venueName: "叙々苑",
  };

  it("plans each event on the trip day its date falls on", async () => {
    await run(undefined, { fixedEvents: [concert, lunch] });

    // Trip starts 12-01: 東京 days 1-3 are 12-01..12-03.
    const tokyoDays = planEventsMock.mock.calls
      .filter((c) => c[1] === "東京")
      .map((c) => c[0]);
    expect(tokyoDays).toEqual([[], [concert], [lunch]]);
  });

  it("hands each sightseeing day's planned events to the scheduler", async () => {
    const block = { startMinute: 18 * 60, endMinute: 21 * 60 };
    planEventsMock.mockImplementation(async (events: unknown[]) => ({
      fixed: events.length ? [{ block, stop: { id: "concert" } }] : [],
      meals: {},
    }));

    await run(undefined, { fixedEvents: [concert] });

    const tokyoCall = dayStopsMock.mock.calls.find((c) => c[0] === "東京")!;
    expect(tokyoCall[9]).toEqual([
      [],
      [{ block, stop: { id: "concert" } }],
      [],
    ]);
  });

  // 2d-2: a show in 大阪 on the day the trip moves there.
  it("hands a transit day's events to the transit-day generator, planned in the city being reached", async () => {
    const osakaShow = {
      type: "show" as const,
      date: "2026-12-04",
      startTime: "19:00",
      venueName: "大阪城ホール",
      city: "大阪",
    };
    const block = { startMinute: 18 * 60 + 30, endMinute: 21 * 60 + 30 };
    planEventsMock.mockImplementation(async (events: unknown[]) => ({
      fixed: events.length ? [{ block, stop: { id: "show" } }] : [],
      meals: {},
    }));

    await run(undefined, { fixedEvents: [osakaShow] });

    expect(planEventsMock).toHaveBeenCalledWith(
      [osakaShow],
      "大阪",
      undefined,
      expect.anything(),
    );
    expect(transitStopsMock.mock.calls[0][6]).toEqual([
      { block, stop: { id: "show" } },
    ]);
  });

  it("plans an event booked on the return date on the last day", async () => {
    // 12-01 to 12-06 is 5 days (12-01..12-05), so 4 to allocate: 東京 3, then
    // 大阪's transit day; day 5 is the return day. (The shared fixture's
    // 東京 3 + 大阪 2 doesn't match these dates.)
    planTripMock.mockResolvedValue({
      title: "t",
      currency: "JPY",
      cities: [
        { name: "東京", days: 3 },
        { name: "大阪", days: 1 },
      ],
    });
    const lastLunch = { ...lunch, date: "2026-12-06" };

    const result = await run(undefined, { fixedEvents: [lastLunch] });

    expect(result!.days).toHaveLength(5);
    const lastCall =
      planEventsMock.mock.calls[planEventsMock.mock.calls.length - 1];
    expect(lastCall[0]).toEqual([lastLunch]);
  });

  it("lets a reservation replace that day's meal", async () => {
    planEventsMock.mockImplementation(
      async (events: Array<{ type: string }>) => ({
        fixed: [],
        meals: events.some((e) => e.type === "reservation")
          ? { lunch: { name: "叙々苑", fixedEvent: { type: "reservation" } } }
          : {},
      }),
    );
    mealsMock.mockImplementation(async (_city: string, nights: number) => ({
      accommodation: { name: "Hotel" },
      mealsByDay: Array.from({ length: nights }, () => ({
        lunch: { name: "Ramen" },
        dinner: { name: "Sushi" },
      })),
    }));

    const result = await run(undefined, { fixedEvents: [lunch] });

    const day3 = result!.days.find((d) => d.day === 3)!;
    expect(day3.meals).toMatchObject({
      lunch: { name: "叙々苑" },
      dinner: { name: "Sushi" },
    });
  });
});

// 自駕 (plan/form-preference-wiring.md 1.7).
describe("assembleItineraryDays — self-drive", () => {
  beforeEach(() => {
    findRentalMock.mockReset();
    findRentalMock.mockImplementation(async (iata: string) => ({
      placeId: iata,
      name: `${iata} Rental`,
      lat: 0,
      lng: 0,
    }));
  });

  it("starts day 1 with picking up the car at the arrival airport's counter", async () => {
    await run(undefined, { transport: "drive" });

    const firstDayEvents = dayStopsMock.mock.calls[0][9][0];
    expect(firstDayEvents[0].stop).toMatchObject({
      name: "機場取車：NRT Rental",
    });
    // Once through immigration; the drive into the city comes after.
    expect(firstDayEvents[0].block.startMinute).toBe(15 * 60 + 60);
  });

  it("returns the car at the departure airport's counter on the last day", async () => {
    await run(undefined, { transport: "drive" });

    const makeReturn = departureStopsMock.mock.calls[0][8] as (
      minute: number,
    ) => Record<string, unknown>;
    expect(makeReturn(13 * 60)).toMatchObject({ name: "機場還車：KIX Rental" });
  });

  it("does none of it for public transport", async () => {
    await run(undefined, { transport: "transit" });

    expect(findRentalMock).not.toHaveBeenCalled();
    expect(departureStopsMock.mock.calls[0][8]).toBeUndefined();
  });
});

// 3b: a day out of the city (suburbTrips.ts). 東京 has 3 sightseeing days in the fixture.
describe("assembleItineraryDays — suburb trips", () => {
  const takao = {
    placeId: "takao",
    name: "高尾山",
    lat: 35.625,
    lng: 139.243,
    address: "",
    types: ["hiking_area"],
  };

  beforeEach(() => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "key");
    findSuburbMock.mockResolvedValue({ place: takao, group: "land" });
    restaurantNearMock.mockResolvedValue({
      name: "Takao Soba",
      placeId: "soba",
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives a self-driver a whole day out on the city's second day, kept as planned", async () => {
    const result = await run(undefined, { transport: "drive" });

    const day2 = result!.days[1];
    expect(day2.theme).toBe("東京 一日遊：高尾山");
    expect(day2.isLocked).toBe(true);
    expect((day2.meals as { lunch: { name: string } }).lunch.name).toBe(
      "Takao Soba",
    );
    const blocks = dayStopsMock.mock.calls[0][9][1].map(
      (e: { block: { endMinute: number } }) => e.block.endMinute,
    );
    expect(blocks).toContain(18 * 60);
  });

  it("spends a whole day in a classic town first, sight by sight, with lunch there", async () => {
    const at = (placeId: string) => ({
      placeId,
      name: placeId,
      lat: 35.23,
      lng: 139.1,
      address: "",
      types: ["tourist_attraction"],
    });
    findClassicMock.mockResolvedValue({
      town: "箱根",
      km: 78,
      sights: [at("箱根神社"), at("大涌谷")],
    });

    const result = await run(undefined, undefined);

    const day2 = result!.days[1];
    expect(day2.theme).toBe("東京 一日遊：箱根");
    expect(day2.isLocked).toBe(true);
    expect(restaurantNearMock.mock.calls[0][2]).toBe("在箱根吃午餐");
    const events = dayStopsMock.mock.calls[0][9][1] as {
      stop: { placeId: string };
      block: { endMinute: number };
    }[];
    expect(events.map((e) => e.stop.placeId)).toEqual(["箱根神社", "大涌谷"]);
    expect(events.at(-1)!.block.endMinute).toBe(18 * 60);
    expect(findSuburbMock).not.toHaveBeenCalled();
    expect(day2.tourKeyword).toBe("箱根"); // KKday/Klook: tours to 箱根
  });

  it("keeps a half day nearby, without looking for a classic town", async () => {
    planTripMock.mockResolvedValue({
      title: "t",
      currency: "JPY",
      cities: [
        { name: "東京", days: 2 },
        { name: "大阪", days: 3 },
      ],
    });

    await run(undefined, undefined);

    // 東京 and 大阪 both get 2 sightseeing days: half days, so no classic search
    expect(findClassicMock).not.toHaveBeenCalled();
  });

  it("looks further for a day trip's lunch, then says to eat out there rather than in town", async () => {
    // 支笏洞爺國立公園: its coordinate is the middle of the park, nothing within 3km
    restaurantNearMock
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ name: "Lakeside Soba", placeId: "soba" });

    const result = await run(undefined, { transport: "drive" });

    expect(restaurantNearMock.mock.calls.map((c) => c[3])).toEqual([
      3000, 10000,
    ]);
    expect(
      (result!.days[1].meals as { lunch: { name: string } }).lunch.name,
    ).toBe("Lakeside Soba");

    restaurantNearMock.mockReset();
    restaurantNearMock.mockResolvedValue(undefined);
    mealsMock.mockImplementation(async (_city: string, nights: number) => ({
      accommodation: { name: "Hotel" },
      mealsByDay: Array.from({ length: nights }, () => ({
        lunch: { name: "City Sushi", placeId: "city" },
      })),
    }));

    const nothingNear = await run(undefined, { transport: "drive" });

    const lunch = (
      nothingNear!.days[1].meals as {
        lunch: { name: string; placeId?: string };
      }
    ).lunch;
    expect(lunch.name).toBe("高尾山附近用餐");
    expect(lunch).not.toHaveProperty("placeId");
  });

  it("checks the season on the day trip's own date", async () => {
    await run(undefined, undefined);

    const accept = findSuburbMock.mock.calls[0][5] as (
      place: unknown,
    ) => Promise<boolean>;
    await accept(takao);
    expect(inSeasonMock).toHaveBeenCalledWith(takao, "2026-12-02"); // 東京's second day
  });

  it("turns down a day trip into another city on the route", async () => {
    await run(undefined, undefined);

    const accept = findSuburbMock.mock.calls[0][5] as (
      place: unknown,
    ) => Promise<boolean>;
    // getCityCenter is mocked to one point for every city, so 大阪's center sits on this place
    expect(await accept({ ...takao, lat: 35.68, lng: 139.76 })).toBe(false);
  });

  it("gives public transport a day trip too, by train", async () => {
    const result = await run(undefined, { transport: "transit" });

    expect(result!.days[1].theme).toBe("東京 一日遊：高尾山");
    expect(findSuburbMock.mock.calls[0][3]).toBe(50);
  });

  it("gives a two-day stay a half day, with the afternoon in the city", async () => {
    planTripMock.mockResolvedValue({
      title: "t",
      currency: "JPY",
      cities: [
        { name: "東京", days: 2 },
        { name: "大阪", days: 3 },
      ],
    });

    const result = await run(undefined, undefined);

    expect(result!.days[1].theme).toBe("東京 半日遊：高尾山");
    expect(result!.days[1]).not.toHaveProperty("isLocked");
    // 大阪 3 days include the transit day: 2 sightseeing days, a half day too — no lunch out of town.
    expect(restaurantNearMock).not.toHaveBeenCalled();
  });

  it("plans nothing out of town when no place fits", async () => {
    findSuburbMock.mockResolvedValue(undefined);

    const result = await run(undefined, { transport: "drive" });

    expect(result!.days.map((d) => d.theme)).not.toContainEqual(
      expect.stringContaining("一日遊"),
    );
  });
});

// 3c-2: a day around the month's seasonal places (seasonalHighlights.ts).
describe("assembleItineraryDays — seasonal day", () => {
  const place = (placeId: string) => ({
    placeId,
    name: placeId,
    lat: 35.7,
    lng: 139.7,
    address: "",
    types: ["park"],
  });
  const ginkgo = place("神宮外苑銀杏並木");
  const rikugien = place("六義園");
  const lights = place("東京中城");

  beforeEach(() => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "key");
    findSeasonalMock.mockResolvedValue({
      label: "賞楓",
      highlights: [
        { place: ginkgo, night: false, note: "通常在 11 月下旬最美" },
        { place: rikugien, night: false, note: "" },
        { place: lights, night: true, note: "冬季點燈" },
      ],
    });
    dayStopsMock.mockImplementation(async (_city: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        i === 1
          ? [{ placeId: "神宮外苑銀杏並木", description: "金黃色的銀杏大道。" }]
          : [],
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("titles the day, keeps its places for that day, and puts the illumination in the evening", async () => {
    const result = await run(undefined, undefined);
    expect(result!.days[1].tourKeyword).toBe("東京 賞楓");

    // the arrival day goes last, so 東京's second day
    expect(result!.days[1].theme).toBe("東京 季節限定：賞楓");
    const [call] = dayStopsMock.mock.calls;
    expect(call[10][1].map((p: { placeId: string }) => p.placeId)).toEqual([
      "神宮外苑銀杏並木",
      "六義園",
    ]);
    expect(
      call[9][1].map((e: { stop: { placeId: string } }) => e.stop.placeId),
    ).toEqual(["東京中城"]);
    expect(findSeasonalMock.mock.calls[0][3]).toBe("2026-12-02");
  });

  it("adds the timing note after the place's own description", async () => {
    const result = await run(undefined, undefined);

    const stops = result!.days[1].stops as { description: string }[];
    expect(stops[0].description).toBe(
      "金黃色的銀杏大道。 通常在 11 月下旬最美",
    );
  });

  it("is skipped when the traveler unticks it", async () => {
    await run(undefined, { seasonalHighlights: false });

    expect(findSeasonalMock).not.toHaveBeenCalled();
  });
});

// 3c-4: each day's sunset, heat and rain (dayConditions.ts).
describe("assembleItineraryDays — sunset and weather", () => {
  // 12月 東京: dark by about 16:30, rain on a third of the days.
  const december = {
    avgMaxTempC: 12,
    avgSnowDepthM: 0,
    rainyDayShare: 0.3,
    sunsetFirstMinute: 988,
    sunsetLastMinute: 993,
  };

  beforeEach(() => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "key");
    climateMock.mockResolvedValue(december);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("passes each sightseeing day's sunset to the scheduler and shows it under the title", async () => {
    const result = await run(undefined, undefined);

    const conditions = dayStopsMock.mock.calls[0][11] as {
      sunsetMinute: number;
      hot: boolean;
      rainy: boolean;
    }[];
    expect(conditions).toHaveLength(3);
    expect(conditions[0]).toEqual({
      sunsetMinute: 988,
      hot: false,
      rainy: false,
      cold: false,
      month: 12,
    }); // 12月 1日
    expect(climateMock.mock.calls[1][2]).toBe("2026-12-02");
    expect(result!.days[0].weatherNote).toBe("日落約 16:28");
  });

  it("bends the transit and return days to the weather too, and shows their sunset", async () => {
    const result = await run(undefined, undefined);

    // 12月 4日 and 6日: the sunset a minute or two later than on the 1st.
    expect(transitStopsMock.mock.calls[0][8]).toMatchObject({
      hot: false,
      rainy: false,
      month: 12,
    });
    expect(departureStopsMock.mock.calls[0][11]).toMatchObject({
      hot: false,
      rainy: false,
      month: 12,
    });
    const transitDay = result!.days.find((d) => d.isTransitDay);
    expect(transitDay?.weatherNote).toMatch(/^日落約 16:2\d$/);
    expect(result!.days.at(-1)?.weatherNote).toMatch(/^日落約 16:\d\d$/);
  });

  it("adds nothing when the weather is unknown", async () => {
    climateMock.mockResolvedValue(undefined);

    const result = await run(undefined, undefined);

    expect(result!.days[0]).not.toHaveProperty("weatherNote");
  });
});

// 影劇追星 (filmLocations.ts): a day at filming locations, on a day of its own.
describe("assembleItineraryDays — film day", () => {
  const at = (placeId: string) => ({
    placeId,
    name: placeId,
    lat: 35.68,
    lng: 139.72,
    address: "",
    types: ["tourist_attraction"],
  });

  beforeEach(() => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "key");
    findFilmMock.mockResolvedValue({
      label: "《你的名字》",
      locations: [
        {
          place: at("須賀神社"),
          work: "你的名字",
          note: "《你的名字》據說曾在這裡取景，出發前可以查證",
        },
        {
          place: at("國立新美術館"),
          work: "你的名字",
          note: "《你的名字》據說曾在這裡取景，出發前可以查證",
        },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("titles the day, keeps its places for it, and passes the titles on", async () => {
    const result = await run(undefined, {
      interests: ["film"],
      filmTitles: ["你的名字"],
    });

    expect(result!.days[1].theme).toBe("東京 影劇朝聖：《你的名字》");
    expect(findFilmMock.mock.calls[0][3]).toEqual(["你的名字"]);
    const reserved = dayStopsMock.mock.calls[0][10][1].map(
      (p: { placeId: string }) => p.placeId,
    );
    expect(reserved).toEqual(["須賀神社", "國立新美術館"]);
  });

  it("takes another day than the seasonal one, and none of its places", async () => {
    findSeasonalMock.mockResolvedValue({
      label: "賞楓",
      highlights: [{ place: at("新宿御苑"), night: false, note: "" }],
    });
    // The seasonal day gets its place, as the scheduler gives it.
    dayStopsMock.mockImplementation(async (_city: string, days: number) =>
      Array.from({ length: days }, () => [at("新宿御苑")]),
    );

    const result = await run(undefined, { interests: ["film"] });

    expect(result!.days[1].theme).toBe("東京 季節限定：賞楓");
    expect(result!.days[2].theme).toBe("東京 影劇朝聖：《你的名字》");
    expect([...(findFilmMock.mock.calls[0][5] as Set<string>)]).toContain(
      "新宿御苑",
    );
  });

  it("is only planned for a traveler who chose 影劇追星", async () => {
    await run(undefined, { interests: ["culture"] });

    expect(findFilmMock).not.toHaveBeenCalled();
  });
});

// 國內 (domesticTrips.ts): 台北 home, 台南 then 高雄, by the traveler's own car.
describe("assembleItineraryDays — 國內", () => {
  const domestic: FlightInfo = {
    tripType: "domestic",
    departureCity: "TW-TPE",
    arrivalCity: "TW-TNN",
    returnDepartureCity: "TW-KHH",
    departureDate: "2026-12-01",
    returnDate: "2026-12-06",
    homeDepartureTime: "08:00",
    homeArrivalTime: "20:00",
    // as withDomesticTimes fills them in, in the route
    arrivalTime: "11:45",
    returnDepartureTime: "16:30",
  };
  const runDomestic = (preferences: TripPreferences | undefined) =>
    assembleItineraryDays(domestic, undefined, preferences, "test-model");

  beforeEach(() => {
    findRentalMock.mockReset();
    planTripMock.mockResolvedValue({
      title: "南台灣",
      currency: "TWD",
      cities: [
        { name: "台南", days: 3 },
        { name: "高雄", days: 2 },
      ],
    });
  });

  it("opens day 1 with the way there and ends the last day with the way home", async () => {
    await runDomestic(undefined);

    const firstDayEvents = dayStopsMock.mock.calls[0][9][0];
    expect(firstDayEvents[0].stop.name).toBe("從台北前往台南");
    expect(firstDayEvents[0].block.startMinute).toBe(8 * 60);
    const lastDayEvents = departureStopsMock.mock.calls[0][7] as {
      stop: { name: string };
    }[];
    expect(lastDayEvents.at(-1)!.stop.name).toBe("從高雄前往台北");
  });

  it("starts sightseeing soon after arriving and stops half an hour before leaving", async () => {
    await runDomestic(undefined);

    expect(dayStopsMock.mock.calls[0][DAY_STOPS_FIRST_START]).toBe(
      11 * 60 + 45 + 15,
    );
    expect(departureStopsMock.mock.calls[0][9]).toBe(30);
  });

  it("drives the traveler's own car: no rental pickup or return", async () => {
    await runDomestic({ transport: "drive" });

    expect(findRentalMock).not.toHaveBeenCalled();
    expect(departureStopsMock.mock.calls[0][8]).toBeUndefined();
    expect(dayStopsMock.mock.calls[0][DAY_STOPS_INTENT]).toMatchObject({
      domestic: true,
      selfDrive: true,
    });
  });
});

// 國內 interests (domesticInterests.ts). 東京 stands in for a city with 3 sightseeing days.
describe("assembleItineraryDays — 夜市, 溫泉, 露營", () => {
  const at = (name: string, types: string[] = ["tourist_attraction"]) => ({
    placeId: name,
    name,
    lat: 35.68,
    lng: 139.76,
    address: "",
    types,
  });

  beforeEach(() => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "key");
    nightMarketsMock.mockReset();
    soakMock.mockReset();
    campsiteMock.mockReset();
    nightMarketsMock.mockImplementation(
      async (_c: unknown, _k: unknown, count: number) =>
        [at("大東夜市"), at("花園夜市")].slice(0, count),
    );
    soakMock.mockResolvedValue(at("關子嶺溫泉公共浴池", ["public_bath"]));
    campsiteMock.mockResolvedValue(at("梅峰露營區", ["campground"]));
    // the fixture flies to 東京, so driving there rents a car
    findRentalMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("has dinner at a night market on the first and last evening of a three-day stay", async () => {
    const result = await run(undefined, { interests: ["night_market"] });

    const dinners = result!.days
      .slice(0, 3)
      .map((d) => (d.meals as { dinner?: { name: string } }).dinner?.name);
    expect(dinners[0]).toBe("大東夜市");
    expect(dinners[2]).toBe("花園夜市");
  });

  it("adds an early-evening soak when the lodging isn't a hot-spring stay", async () => {
    await run(undefined, { interests: ["hot_spring"] });

    const events = (
      dayStopsMock.mock.calls[0][9] as { stop?: { name: string } }[][]
    ).flat();
    expect(events.map((e) => e.stop?.name)).toContain("關子嶺溫泉公共浴池");
  });

  it("skips the soak when the stay is a hot-spring hotel", async () => {
    mealsMock.mockImplementation(async (_city: string, nights: number) => ({
      accommodation: { name: "礁溪老爺酒店溫泉" },
      mealsByDay: Array.from({ length: nights }, () => ({})),
    }));

    await run(undefined, { interests: ["hot_spring"] });

    expect(soakMock).not.toHaveBeenCalled();
  });

  it("camps one night, by car only", async () => {
    const byCar = await run(undefined, {
      interests: ["camping"],
      transport: "drive",
    });
    const stays = byCar!.days.map(
      (d) => (d.accommodation as { name?: string } | undefined)?.name,
    );
    expect(stays.filter((n) => n === "梅峰露營區")).toHaveLength(1);

    campsiteMock.mockClear();
    await run(undefined, { interests: ["camping"], transport: "transit" });
    expect(campsiteMock).not.toHaveBeenCalled();
  });
});

// A loop back to the city it started in (plan/island-trips.md: 南竿 → 北竿 → 南竿).
describe("assembleItineraryDays — back where the loop started", () => {
  it("stays in the same lodging as before, not a new one", async () => {
    planTripMock.mockResolvedValue({
      title: "t",
      currency: "JPY",
      cities: [
        { name: "東京", days: 2 },
        { name: "箱根", days: 2 },
        { name: "東京", days: 1 },
      ],
    });
    const hotels = ["Hotel A", "Ryokan B", "Hotel C"];
    let call = 0;
    mealsMock.mockImplementation(async (_city: string, nights: number) => ({
      accommodation: { name: hotels[call++] },
      mealsByDay: Array.from({ length: nights }, () => ({})),
    }));

    const result = await run(undefined, undefined);

    const stays = result!.days.map(
      (d) => (d.accommodation as { name?: string } | null | undefined)?.name,
    );
    // 東京 2 → 箱根 (transit + 1) → 東京 (transit) → return day
    expect(stays).toEqual([
      "Hotel A",
      "Hotel A",
      "Ryokan B",
      "Ryokan B",
      "Hotel A",
      undefined,
    ]);
  });
});

// The way between the airport and the city (airportTransfer.ts): 成田 is over an hour from 東京.
describe("assembleItineraryDays — to and from the airport", () => {
  it("starts day 1 after immigration and the ride in, and ends the last day for the ride out and check-in", async () => {
    await run(undefined, undefined);

    const inTransfer = airportTransferMinutes("NRT")!;
    expect(dayStopsMock.mock.calls[0][DAY_STOPS_FIRST_START]).toBe(
      15 * 60 + 60 + inTransfer,
    );
    const outTransfer = airportTransferMinutes("KIX")!;
    expect(departureStopsMock.mock.calls[0][9]).toBe(120 + outTransfer);
    expect(departureStopsMock.mock.calls[0][10]).toBe(outTransfer);
  });

  it("picks the car up once through immigration, and drives in after", async () => {
    await run(undefined, { transport: "drive" });

    const inTransfer = airportTransferMinutes("NRT")!;
    expect(dayStopsMock.mock.calls[0][DAY_STOPS_FIRST_START]).toBe(
      15 * 60 + 60 + 45 + inTransfer,
    );
    const pickup = (
      dayStopsMock.mock.calls[0][9] as { block: { startMinute: number } }[][]
    )[0][0];
    expect(pickup.block.startMinute).toBe(15 * 60 + 60);
  });
});

// 市場美食: lunch at the day's market (cityStayDays.ts marketLunch).
describe("assembleItineraryDays — 市場美食 lunch", () => {
  it("has lunch walking round the day's market", async () => {
    themeByDayMock.mockImplementation((_city: string, count: number) =>
      Array.from({ length: count }, (_, i) => (i === 0 ? "food" : undefined)),
    );
    dayStopsMock.mockImplementation(async (_city: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        i === 0
          ? [
              { name: "淺草寺", placeId: "p1" },
              { name: "築地場外市場", placeId: "p2", lat: 35.66, lng: 139.77 },
            ]
          : [],
      ),
    );
    mealsMock.mockImplementation(async (_city: string, nights: number) => ({
      accommodation: { name: "Hotel" },
      mealsByDay: Array.from({ length: nights }, () => ({
        lunch: { name: "Ramen X" },
        dinner: { name: "Sushi Y" },
      })),
    }));

    const result = await runFromMorning(undefined, { interests: ["food"] });

    const meals = result!.days[0].meals as {
      lunch: { name: string; description: string };
      dinner: { name: string };
    };
    expect(meals.lunch).toMatchObject({
      name: "築地場外市場",
      description: "在築地場外市場邊逛邊吃當午餐",
      placeId: "p2",
    });
    expect(meals.dinner.name).toBe("Sushi Y");
    expect(
      (result!.days[1].meals as { lunch: { name: string } }).lunch.name,
    ).toBe("Ramen X");
  });

  it("knows the market by its Google type when the name doesn't say so", async () => {
    themeByDayMock.mockImplementation((_city: string, count: number) =>
      Array.from({ length: count }, (_, i) => (i === 0 ? "food" : undefined)),
    );
    // As scheduled for 東京: a market, by type, though its name says 商店街.
    dayStopsMock.mockImplementation(async (_city: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        i === 0 ? [{ name: "上野阿美橫商店街", placeId: "ameyoko" }] : [],
      ),
    );
    coreIdsMock.mockImplementation((_city: string, count: number) =>
      Array.from({ length: count }, (_, i) => (i === 0 ? ["ameyoko"] : [])),
    );

    const result = await runFromMorning(undefined, { interests: ["food"] });

    expect(
      (result!.days[0].meals as { lunch: { name: string } }).lunch.name,
    ).toBe("上野阿美橫商店街");
    coreIdsMock.mockReset();
  });
});

describe("assembleItineraryDays — lunch by the day's sights (ADR-0051)", () => {
  const lunchOf = (day: Record<string, unknown>) =>
    (day.meals as { lunch?: { name: string } }).lunch?.name;
  const nearLunch = (_stops: unknown, meals: Record<string, unknown>) => ({
    ...meals,
    lunch: { name: "By the sights", placeId: "near" },
  });

  beforeEach(() => {
    mealsMock.mockImplementation(async (city: string, days: number) => ({
      accommodation: { name: "Hotel" },
      mealsByDay: Array.from({ length: days }, (_, i) => ({
        lunch: { name: "In town", placeId: `${city}${i}` },
        nightcap: { name: "Bar", placeId: `bar-${city}${i}` },
      })),
    }));
  });
  afterEach(() => {
    lunchNearMock.mockReset();
    // The file's default: no booked events.
    planEventsMock.mockImplementation(async () => ({ fixed: [], meals: {} }));
  });

  it("covers sightseeing days and the return day, not transit days", async () => {
    lunchNearMock.mockImplementation(async (...args) =>
      nearLunch(...(args as Parameters<typeof nearLunch>)),
    );
    const { days } = (await runFromMorning(undefined, undefined))!;
    expect(days.map((d) => [d.isTransitDay === true, lunchOf(d)])).toEqual(
      days.map((d) =>
        d.isTransitDay === true ? [true, "In town"] : [false, "By the sights"],
      ),
    );
    expect(days.some((d) => d.isTransitDay === true)).toBe(true);
    expect(days.at(-1)).toMatchObject({ theme: "返程日" });
    expect(days.at(-1)!.meals as object).not.toHaveProperty("nightcap");
  });

  it("knows every meal the city has when it looks, dates included", async () => {
    const seen: { date?: string; tripMeals: string[] }[] = [];
    lunchNearMock.mockImplementation(
      async (_stops, _meals, { date }: { date?: string }, tripMeals) => {
        seen.push({ date, tripMeals: [...tripMeals] });
      },
    );
    await runFromMorning(undefined, undefined);
    expect(seen[0].date).toBe("2026-12-01");
    expect(seen[0].tripMeals).toEqual(
      expect.arrayContaining(["東京0", "東京1", "bar-東京0"]),
    );
    expect(seen.at(-1)!.date).toBe("2026-12-06");
    expect(seen.at(-1)!.tripMeals).toContain("東京0");
  });

  it("leaves a lunch the traveler booked", async () => {
    lunchNearMock.mockImplementation(async (...args) =>
      nearLunch(...(args as Parameters<typeof nearLunch>)),
    );
    planEventsMock.mockImplementation(async () => ({
      fixed: [],
      meals: { lunch: { name: "Booked" } },
    }));
    const { days } = (await runFromMorning(undefined, undefined))!;
    expect(days.map(lunchOf)).toEqual(days.map(() => "Booked"));
    expect(lunchNearMock).not.toHaveBeenCalled();
  });
});

// Meals fit round the flights, as the sights do (#697).
describe("assembleItineraryDays — meals on the flight days", () => {
  const slots = (day: Record<string, unknown>) =>
    Object.keys(day.meals as object);
  const generate = (
    times: Pick<FlightInfo, "arrivalTime" | "returnDepartureTime">,
    preferences?: TripPreferences,
  ) =>
    assembleItineraryDays(
      {
        ...flight,
        arrivalCity: "SIN",
        returnDepartureCity: "SIN",
        arrivalTime: undefined,
        returnDepartureTime: undefined,
        ...times,
      },
      undefined,
      preferences,
      "test-model",
    );

  beforeEach(() => {
    findRentalMock.mockResolvedValue(undefined);
    mealsMock.mockImplementation(async (_city: string, days: number) => ({
      accommodation: { name: "Hotel" },
      mealsByDay: Array.from({ length: days }, (_, i) => ({
        breakfast: { name: "B", placeId: `b${i}` },
        lunch: { name: "L", placeId: `l${i}` },
        dinner: { name: "D", placeId: `d${i}` },
        snack: { name: "S", placeId: `s${i}` },
      })),
    }));
    // Finds a lunch whenever it's asked, as by the day's sights.
    lunchNearMock.mockImplementation(
      async (_stops: unknown, meals: Record<string, unknown>) => ({
        ...meals,
        lunch: { name: "By the sights" },
      }),
    );
  });
  afterEach(() => {
    lunchNearMock.mockReset();
    planEventsMock.mockImplementation(async () => ({ fixed: [], meals: {} }));
  });

  it("has only the meals after a 12:30 landing and before an 18:00 flight", async () => {
    const { days } = (await generate({
      arrivalTime: "12:30",
      returnDepartureTime: "18:00",
    }))!;
    expect(slots(days[0]).sort()).toEqual(["dinner", "snack"]);
    expect(slots(days[1]).sort()).toEqual([
      "breakfast",
      "dinner",
      "lunch",
      "snack",
    ]);
    expect(slots(days.at(-1)!).sort()).toEqual(["breakfast", "lunch"]);
  });

  it("keeps lunch after a morning landing and dinner before a late-night flight", async () => {
    const { days } = (await generate({
      arrivalTime: "09:30",
      returnDepartureTime: "23:30",
    }))!;
    expect(slots(days[0])).toContain("lunch");
    expect(slots(days[0])).not.toContain("breakfast");
    expect(slots(days.at(-1)!)).toContain("dinner");
  });

  it("looks for no lunch on a return day that leaves before it", async () => {
    const { days } = (await generate({ returnDepartureTime: "10:00" }))!;
    expect(slots(days.at(-1)!)).toEqual([]);
  });

  it("keeps every meal without flight times", async () => {
    const { days } = (await generate({}))!;
    for (const day of [days[0], days.at(-1)!])
      expect(slots(day).sort()).toEqual([
        "breakfast",
        "dinner",
        "lunch",
        "snack",
      ]);
  });

  it("keeps a meal the traveler booked", async () => {
    planEventsMock.mockImplementation(async () => ({
      fixed: [],
      meals: { lunch: { name: "Booked" }, dinner: { name: "Booked" } },
    }));
    const { days } = (await generate({
      arrivalTime: "12:30",
      returnDepartureTime: "18:00",
    }))!;
    expect(days[0].meals).toMatchObject({ lunch: { name: "Booked" } });
    expect(days.at(-1)!.meals).toMatchObject({ dinner: { name: "Booked" } });
  });

  it("allows for returning the rental car", async () => {
    // Leaves the city at 18:45 by train; with a car to return, before dinner.
    const times = { returnDepartureTime: "21:15" };
    const byTrain = (await generate(times))!;
    const byCar = (await generate(times, { transport: "drive" }))!;
    expect(slots(byTrain.days.at(-1)!)).toContain("dinner");
    expect(slots(byCar.days.at(-1)!)).not.toContain("dinner");
  });
});
