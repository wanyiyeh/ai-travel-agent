import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";

// No cache has anything, and writes go nowhere.
vi.mock("@/lib/db", () => {
  const table = new Proxy({}, { get: () => async () => null });
  return { prisma: new Proxy({}, { get: () => table }), j: (v: unknown) => v };
});

const { buildStayDays, stayContextOf } = await import("@/lib/cityStayDays");
const { findLandmarkDayTrip, landmarkTripEvents } =
  await import("@/lib/landmarkDayTrips");
const { createOsmPlaceSource } = await import("@/lib/osm/osmPlaceSource");
const { estimateTravelTimeSource } =
  await import("@/lib/estimateTravelTimeSource");
const { runWithTripSources } = await import("@/lib/requestSourceContext");

const KM_PER_DEGREE_LAT = 111.2;
const at = (id: string, km: number): PlaceCandidate => ({
  placeId: id,
  name: id,
  lat: TOKYO.lat + km / KM_PER_DEGREE_LAT,
  lng: TOKYO.lng,
  address: "",
  types: ["tourist_attraction"],
});

const sourceOf = (landmarks: PlaceCandidate[], around: PlaceCandidate[] = []) =>
  ({
    name: "osm",
    landmarksOutside: async () => landmarks,
    nearby: async () => around,
  }) as unknown as PlaceSource;

const claimer = (used: string[] = []) => {
  const taken = new Set(used);
  return (id: string) => !taken.has(id) && Boolean(taken.add(id));
};
const anything = async () => true;

describe("findLandmarkDayTrip (ADR-0055)", () => {
  it("adds up to 2 sights around the landmark, in order, all near each other", async () => {
    const trip = await findLandmarkDayTrip(
      TOKYO,
      sourceOf(
        [at("main", 25)],
        [at("main", 25), at("a", 28), at("b", 22), at("c", 26), at("d", 27)],
      ),
      anything,
      claimer(),
    );
    // b is within reach of the landmark, but 6 km from a.
    expect(trip?.sights.map((s) => s.placeId)).toEqual(["main", "a", "c"]);
    expect(trip?.town).toBe("main");
    expect(trip?.km).toBeCloseTo(25, 0);
  });

  it("goes on to the next landmark when one is on the trip or turned down", async () => {
    const trip = await findLandmarkDayTrip(
      TOKYO,
      sourceOf([at("used", 20), at("closed", 22), at("open", 24)]),
      async (p) => p.placeId !== "closed",
      claimer(["used"]),
    );
    expect(trip?.sights.map((s) => s.placeId)).toEqual(["open"]);
  });

  it("gives two cities planned at the same time different days out", async () => {
    const claim = claimer();
    const plan = () =>
      findLandmarkDayTrip(TOKYO, sourceOf([at("one", 20)]), anything, claim);
    const trips = await Promise.all([plan(), plan()]);
    expect(trips.filter(Boolean)).toHaveLength(1);
  });

  it("asks a Google trip's source for nothing", async () => {
    const nearby = vi.fn();
    const google = { name: "google", nearby } as unknown as PlaceSource;
    expect(
      await findLandmarkDayTrip(TOKYO, google, anything, claimer()),
    ).toBeUndefined();
    expect(nearby).not.toHaveBeenCalled();
  });
});

describe("landmarkTripEvents", () => {
  it("fills the day with one long visit when the landmark stands alone", () => {
    const [event, ...rest] = landmarkTripEvents(
      { town: "main", km: 25, sights: [at("main", 25)] },
      "東京",
      540,
      1080,
      "rail",
    );
    expect(rest).toEqual([]);
    expect(event.block).toEqual({ startMinute: 540, endMinute: 1080 });
    expect(event.stop?.duration_minutes).toBeGreaterThan(120);
  });
});

describe("buildStayDays with a landmark out of town", () => {
  beforeEach(() => {
    vi.stubEnv("MOCK_AI", "1");
    vi.stubEnv("CLIMATE_LOOKUPS", "off");
  });
  afterEach(() => vi.unstubAllEnvs());

  async function placeIdsByDay(
    count: number,
    extra: { openingHours?: string },
  ) {
    const file = syntheticJapanFile();
    const { lat, lng } = at("", 25);
    file.places.push({
      id: "n9001",
      name: "頂級景點",
      lat,
      lng,
      categories: ["sights"],
      kind: { tourism: "attraction" },
      score: 10,
      ...(extra.openingHours
        ? { tags: { opening_hours: extra.openingHours } }
        : {}),
    });
    const ctx = stayContextOf({
      preferences: undefined,
      preferenceIntent: NEUTRAL_PREFERENCE_INTENT,
      mealPreferences: {},
      budget: undefined,
      currency: "JPY",
      model: "m",
      departureDate: "2027-04-12",
      returnDate: "2027-04-17",
      routeCityNames: ["東京"],
    });
    const { days } = await runWithTripSources(
      {
        place: createOsmPlaceSource([file]),
        travel: estimateTravelTimeSource,
      },
      () =>
        buildStayDays(
          {
            cityName: "東京",
            count,
            firstDayNumber: 1,
            accommodation: undefined,
            mealsByDay: Array.from({ length: count }, () => ({})),
            usedPlaceIds: new Set(),
            firstThemeIndex: 0,
          },
          ctx,
        ),
    );
    return days.map((d) =>
      (d.stops as { placeId?: string }[]).map((s) => s.placeId),
    );
  }

  it("spends one day of a 3-day stay there, and nowhere else that day", async () => {
    const byDay = await placeIdsByDay(3, {});
    expect(byDay[1]).toEqual(["osm:n9001"]);
    expect(byDay.flat().filter((id) => id === "osm:n9001")).toHaveLength(1);
  });

  it("leaves a 2-day stay's half day alone", async () => {
    expect((await placeIdsByDay(2, {})).flat()).not.toContain("osm:n9001");
  });

  it("doesn't go on a day it's closed", async () => {
    // The day out is 2027-04-13, a Tuesday.
    const byDay = await placeIdsByDay(3, {
      openingHours: "We-Mo 09:00-17:00; Tu off",
    });
    expect(byDay.flat()).not.toContain("osm:n9001");
  });
});
