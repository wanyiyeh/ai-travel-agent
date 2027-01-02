import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import type { PlaceCandidate } from "@/lib/placeSource";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";

// No cache has anything, and writes go nowhere.
vi.mock("@/lib/db", () => {
  const table = new Proxy({}, { get: () => async () => null });
  return { prisma: new Proxy({}, { get: () => table }), j: (v: unknown) => v };
});
let highlight: PlaceCandidate;
let atNight = false;
vi.mock("@/lib/seasonalHighlights", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seasonalHighlights")>()),
  findSeasonalDay: async () => ({
    label: "賞櫻",
    highlights: [{ place: highlight, night: atNight, note: "四月最美" }],
  }),
}));

const { buildStayDays, stayContextOf } = await import("@/lib/cityStayDays");
const { createOsmPlaceSource } = await import("@/lib/osm/osmPlaceSource");
const { estimateTravelTimeSource } =
  await import("@/lib/estimateTravelTimeSource");
const { runWithTripSources } = await import("@/lib/requestSourceContext");

beforeEach(() => {
  vi.stubEnv("MOCK_AI", "1");
  vi.stubEnv("CLIMATE_LOOKUPS", "off");
});
afterEach(() => vi.unstubAllEnvs());

type Stay = {
  openingHours?: string;
  /** How far the seasonal place is from the city center. */
  km?: number;
  night?: boolean;
  count?: number;
  /** Day 1 is the arrival day. */
  firstDayNumber?: number;
  otherWholeDays?: number;
  google?: boolean;
};

async function daysWith({
  openingHours = "Mo-Su 08:00-20:00",
  km = 0,
  night = false,
  count = 1,
  firstDayNumber = 2,
  otherWholeDays,
  google = false,
}: Stay) {
  atNight = night;
  highlight = {
    name: "花園",
    placeId: "osm:n9001",
    lat: TOKYO.lat + km / 111,
    lng: TOKYO.lng,
    address: "",
    types: ["tourist_attraction"],
    openingHours,
  };
  const ctx = stayContextOf({
    preferences: undefined,
    preferenceIntent: NEUTRAL_PREFERENCE_INTENT,
    mealPreferences: {},
    budget: undefined,
    currency: "JPY",
    model: "m",
    departureDate: "2027-04-12",
    returnDate: "2027-04-16",
    routeCityNames: ["東京"],
  });
  const osm = createOsmPlaceSource([syntheticJapanFile()]);
  const { days } = await runWithTripSources(
    {
      place: google ? { ...osm, name: "google" } : osm,
      travel: estimateTravelTimeSource,
    },
    () =>
      buildStayDays(
        {
          cityName: "東京",
          count,
          firstDayNumber,
          accommodation: undefined,
          mealsByDay: Array.from({ length: count }, () => ({})),
          usedPlaceIds: new Set(),
          firstThemeIndex: 0,
          otherWholeDays,
        },
        ctx,
      ),
  );
  return days.map((d) => ({
    theme: String(d.theme),
    stops: (d.stops as { placeId?: string }[]).map((s) => s.placeId),
  }));
}

const seasonalDaysOf = async (stay: Stay) =>
  (await daysWith(stay)).filter(
    (d) => d.theme.includes("季節限定") && d.stops.includes("osm:n9001"),
  ).length;

// #780: 愛丁堡's 「季節限定：花海賞景」 had no garden on it.
it("calls a day 季節限定 only with a seasonal place on it", async () => {
  expect((await daysWith({})).map((d) => d.theme)).toEqual([
    "東京 季節限定：賞櫻",
  ]);
  const [closed] = await daysWith({ openingHours: "Mo-Su 06:00-07:00" });
  expect(closed.theme).not.toContain("季節限定");
});

// #797: 倫敦's only whole day went to 邱園, 西敏寺 and 大笨鐘 left out.
describe("a seasonal place far from the city center", () => {
  const KEW_KM = 12;
  const BOTANIC_GARDEN_KM = 1.8;

  it.each([
    ["the stay's only day", { count: 1 }],
    ["the day after arriving", { count: 2, firstDayNumber: 1 }],
  ])("doesn't take %s", async (_, stay) => {
    const days = await daysWith({ ...stay, km: KEW_KM });
    for (const day of days) {
      expect(day.theme).not.toContain("季節限定");
      expect(day.stops).not.toContain("osm:n9001");
    }
    expect(days.at(-1)?.stops.length).toBeGreaterThan(1);
  });

  it.each<[string, Stay]>([
    ["near the center", { km: BOTANIC_GARDEN_KM }],
    ["with another whole day", { km: KEW_KM, count: 2 }],
    ["with a whole day kept", { km: KEW_KM, otherWholeDays: 1 }],
    ["on a Google trip", { km: KEW_KM, google: true }],
    ["in the evening", { km: KEW_KM, night: true }],
  ])("still has its day %s", async (_, stay) => {
    expect(await seasonalDaysOf(stay)).toBe(1);
  });
});
