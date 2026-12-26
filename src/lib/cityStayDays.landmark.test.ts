import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";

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
/** A point this far north of 東京's center. */
const north = (km: number) => ({
  lat: TOKYO.lat + km / KM_PER_DEGREE_LAT,
  lng: TOKYO.lng,
});

beforeEach(() => {
  vi.stubEnv("MOCK_AI", "1");
  vi.stubEnv("CLIMATE_LOOKUPS", "off");
});
afterEach(() => vi.unstubAllEnvs());

/** How often each landmark is planned when both cities are built at once, as 重新規劃 does. */
async function timesPlanned(landmarks: { id: string; km: number }[]) {
  const file = syntheticJapanFile();
  // Two scored cities 50 km apart, the landmarks about halfway.
  file.cities.push({
    id: "r3",
    place: "city",
    name: "鎌倉市",
    zh: "鎌倉市",
    ...north(50),
  });
  for (const { id, km } of landmarks)
    file.places.push({
      id,
      name: id,
      ...north(km),
      categories: ["sights"],
      kind: { tourism: "attraction" },
      score: 10,
    });
  const ctx = stayContextOf({
    preferences: undefined,
    preferenceIntent: NEUTRAL_PREFERENCE_INTENT,
    mealPreferences: {},
    budget: undefined,
    currency: "JPY",
    model: "m",
    departureDate: "2027-04-12",
    returnDate: "2027-04-18",
    routeCityNames: ["東京", "鎌倉"],
  });
  const plan = (cityName: string, firstDayNumber: number) =>
    buildStayDays(
      {
        cityName,
        count: 3,
        firstDayNumber,
        accommodation: undefined,
        mealsByDay: [{}, {}, {}],
        usedPlaceIds: new Set(),
        firstThemeIndex: 0,
      },
      ctx,
    );
  const stays = await runWithTripSources(
    {
      place: createOsmPlaceSource([file]),
      travel: estimateTravelTimeSource,
    },
    () => Promise.all([plan("東京", 1), plan("鎌倉", 4)]),
  );
  const ids = stays.flatMap(({ days }) =>
    days.flatMap((d) =>
      (d.stops as { placeId?: string }[]).map((s) => s.placeId),
    ),
  );
  return landmarks.map(
    ({ id }) => ids.filter((placeId) => placeId === `osm:${id}`).length,
  );
}

it("sends only one of two cities planned at once to a landmark they share", async () => {
  expect(await timesPlanned([{ id: "n9001", km: 25 }])).toEqual([1]);
});

it("sends the other city to the next landmark when there is one", async () => {
  // Too far apart to be on the same day out.
  expect(
    await timesPlanned([
      { id: "n9001", km: 21 },
      { id: "n9002", km: 29 },
    ]),
  ).toEqual([1, 1]);
});
