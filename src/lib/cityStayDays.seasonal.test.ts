import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import type { PlaceCandidate } from "@/lib/placeSource";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";

// No cache has anything, and writes go nowhere.
vi.mock("@/lib/db", () => {
  const table = new Proxy({}, { get: () => async () => null });
  return { prisma: new Proxy({}, { get: () => table }), j: (v: unknown) => v };
});
let highlight: PlaceCandidate;
vi.mock("@/lib/seasonalHighlights", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seasonalHighlights")>()),
  findSeasonalDay: async () => ({
    label: "賞櫻",
    highlights: [{ place: highlight, night: false, note: "四月最美" }],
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

async function themesWith(openingHours: string) {
  highlight = {
    name: "花園",
    placeId: "osm:n9001",
    ...TOKYO,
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
    returnDate: "2027-04-14",
    routeCityNames: ["東京"],
  });
  const { days } = await runWithTripSources(
    {
      place: createOsmPlaceSource([syntheticJapanFile()]),
      travel: estimateTravelTimeSource,
    },
    () =>
      buildStayDays(
        {
          cityName: "東京",
          count: 1,
          firstDayNumber: 1,
          accommodation: undefined,
          mealsByDay: [{}],
          usedPlaceIds: new Set(),
          firstThemeIndex: 0,
        },
        ctx,
      ),
  );
  return days.map((d) => String(d.theme));
}

// #780: 愛丁堡's 「季節限定：花海賞景」 had no garden on it.
it("calls a day 季節限定 only with a seasonal place on it", async () => {
  expect(await themesWith("Mo-Su 08:00-20:00")).toEqual([
    "東京 季節限定：賞櫻",
  ]);
  expect((await themesWith("Mo-Su 06:00-07:00"))[0]).not.toContain("季節限定");
});
