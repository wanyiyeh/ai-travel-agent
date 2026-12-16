import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { prisma, j } from "@/lib/db";
import { signInAs } from "@tests/setup/mockAuth";
import * as mealRoute from "@/app/api/v1/days/[dayId]/meals/[mealType]/regenerate/route";
import * as lodgingRoute from "@/app/api/v1/days/[dayId]/accommodation/regenerate/route";
import * as stopRoute from "@/app/api/v1/days/[dayId]/stop-suggestions/route";

// Story: the three pickers' candidate lists, pinned as they are, so moving
// their logic out of the routes (#414) can't change what a traveler sees.
// Google is mockPlaces.ts (MOCK_PLACES), deterministic for the same query;
// MOCK_AI is off so the routes run their real logic instead of fixtures.

vi.mock("@/lib/exchangeRate", () => ({
  getTwdRates: async () => ({ TWD: 1, JPY: 0.21 }),
}));
// With MOCK_AI off, the stop picker's no-Google fallback would be a real
// Claude call: every case here has Google results, so reaching it is a bug.
vi.mock("@/lib/stopSuggestionFallback", () => ({
  suggestFallbackText: async () => {
    throw new Error("the text fallback must not run in this test");
  },
}));

const stamp = Date.now();
const owner = {
  id: `pc-owner-${stamp}`,
  email: `pc-owner-${stamp}@example.com`,
};
const itineraryId = `pc-trip-${stamp}`;

const startDays = () => [
  {
    id: "d1",
    day: 1,
    waypointCity: "東京",
    stops: [
      {
        id: "s1",
        placeId: "keep-s1",
        duration_minutes: 60,
        lat: 35.7148,
        lng: 139.7967,
      },
      {
        id: "s2",
        placeId: "keep-s2",
        duration_minutes: 90,
        lat: 35.7101,
        lng: 139.8107,
      },
    ],
    meals: { lunch: { placeId: "keep-lunch", lat: 35.712, lng: 139.8 } },
    accommodation: { placeId: "keep-hotel", lat: 35.71, lng: 139.79 },
  },
  {
    id: "d2",
    day: 2,
    waypointCity: "東京",
    isTransitDay: true,
    transitTo: "京都",
    stops: [
      {
        id: "s3",
        placeId: "keep-s3",
        duration_minutes: 60,
        lat: 35.6812,
        lng: 139.7671,
      },
      { id: "t", kind: "transit", name: "搭乘新幹線前往京都" },
      {
        id: "s4",
        placeId: "keep-s4",
        duration_minutes: 60,
        lat: 34.9858,
        lng: 135.7588,
      },
    ],
  },
  // No stops of its own: suggestions borrow a 東京 day's coordinates.
  { id: "d3", day: 3, waypointCity: "東京", stops: [] },
];

async function useConfig(preferences: Record<string, unknown>) {
  await prisma.itinerary.update({
    where: { id: itineraryId },
    data: {
      config: j({
        flightInfo: { arrivalCity: "東京" },
        currency: "JPY",
        preferences,
      }),
    },
  });
}

const post = (body: unknown) =>
  new Request("http://test", {
    method: "POST",
    body: JSON.stringify({ itineraryId, ...(body as object) }),
  });

async function meal(dayId: string, mealType: string, request?: string) {
  const res = await mealRoute.POST(post(request ? { request } : {}), {
    params: Promise.resolve({ dayId, mealType }),
  });
  return { status: res.status, body: await res.json() };
}

async function lodging(dayId: string) {
  const res = await lodgingRoute.POST(post({}), {
    params: Promise.resolve({ dayId }),
  });
  return { status: res.status, body: await res.json() };
}

async function stops(dayId: string, extra: Record<string, unknown> = {}) {
  const res = await stopRoute.POST(post(extra), {
    params: Promise.resolve({ dayId }),
  });
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  vi.stubEnv("MOCK_AI", "");
  vi.stubEnv("MOCK_PLACES", "1");
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "mock-key");
  await prisma.user.create({ data: owner });
  await prisma.itinerary.create({
    data: {
      id: itineraryId,
      userId: owner.id,
      title: "東京",
      config: j({}),
      days: j(startDays()),
    },
  });
});

afterAll(async () => {
  vi.stubEnv("MOCK_AI", "1");
  vi.stubEnv("MOCK_PLACES", "");
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "");
  await prisma.user.deleteMany({ where: { id: owner.id } });
});

beforeEach(async () => {
  signInAs(owner);
  // Each call is a paid edit; keep the day's quota out of the way.
  await prisma.usageEvent.deleteMany({ where: { userId: owner.id } });
});

afterEach(() => vi.clearAllMocks());

describe("meal picker candidates", () => {
  it.each([
    [
      "lunch, moderate budget",
      "d1",
      "lunch",
      { budget: "moderate" },
      undefined,
    ],
    ["dinner with the traveler's wording", "d1", "dinner", {}, "拉麵"],
    ["luxury dinner", "d1", "dinner", { budget: "luxury" }, undefined],
    [
      "vegetarian lunch",
      "d1",
      "lunch",
      { dietaryRestrictions: ["vegetarian"] },
      undefined,
    ],
    ["breakfast", "d1", "breakfast", {}, undefined],
    [
      "coffee traveler's snack",
      "d1",
      "snack",
      { drinks: ["coffee"] },
      undefined,
    ],
    ["nightcap", "d1", "nightcap", { drinks: ["alcohol"] }, undefined],
    ["a transit day's dinner", "d2", "dinner", {}, undefined],
  ])("%s", async (_name, dayId, mealType, preferences, request) => {
    await useConfig(preferences);
    const result = await meal(dayId, mealType, request);
    expect(result.status).toBe(200);
    // mockPlaces.ts has no café or bar types, so the snack and nightcap
    // lists are empty here; the snapshot still pins their searches' outcome.
    if (mealType !== "snack" && mealType !== "nightcap")
      expect(result.body.candidates.length).toBeGreaterThan(0);
    expect(result).toMatchSnapshot();
  });

  it("a day with no stops of its own searches around the trip's city", async () => {
    await useConfig({});
    expect(await meal("d3", "lunch")).toMatchSnapshot();
  });
});

describe("lodging picker candidates", () => {
  it.each([
    ["moderate budget", "d1", { budget: "moderate" }],
    ["solo traveler, near stations first", "d1", { companions: ["solo"] }],
    ["traveling with a dog", "d1", { companions: ["pets"] }],
    [
      "hot spring lover, luxury",
      "d1",
      { budget: "luxury", interests: ["hot_spring"] },
    ],
    ["a transit day sleeps where it goes", "d2", {}],
  ])("%s", async (_name, dayId, preferences) => {
    await useConfig(preferences);
    const result = await lodging(dayId);
    expect(result.status).toBe(200);
    expect(result).toMatchSnapshot();
  });
});

describe("stop picker candidates", () => {
  it.each([
    ["more stops for a day", "d1", {}],
    ["replacing one stop", "d1", { stopId: "s2" }],
    ["a satellite stop after the transit ride", "d2", { stopId: "s4" }],
    ["a day with no stops borrows a sibling's place", "d3", {}],
  ])("%s", async (_name, dayId, extra) => {
    await useConfig({});
    const result = await stops(dayId, extra);
    expect(result.status).toBe(200);
    expect(result).toMatchSnapshot();
  });
});
