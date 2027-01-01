import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import type { PackagedPlace } from "@/lib/osm/placeFile";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";

// Story (#766): a seaside stay too short for a day out still gets a beach
// when the traveler ticked water activities, and a lake or the like for land.

// No cache has anything, and writes go nowhere.
vi.mock("@/lib/db", () => {
  const table = new Proxy({}, { get: () => async () => null });
  return { prisma: new Proxy({}, { get: () => table }), j: (v: unknown) => v };
});
const climateMock = vi.fn();
vi.mock("@/lib/climate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/climate")>();
  return {
    ...actual,
    getClimate: async () => undefined,
    isInSeason: async (place: { types?: string[] }) => {
      const need = actual.seasonalNeed(place.types);
      return !need || actual.meetsNeed(need, climateMock());
    },
  };
});

const { buildStayDays, noteActivitiesDone, stayContextOf } =
  await import("@/lib/cityStayDays");
const { createOsmPlaceSource } = await import("@/lib/osm/osmPlaceSource");
const { estimateTravelTimeSource } =
  await import("@/lib/estimateTravelTimeSource");
const { runWithTripSources } = await import("@/lib/requestSourceContext");

const KM_PER_DEGREE_LAT = 111.2;
const north = (km: number) => ({
  lat: TOKYO.lat + km / KM_PER_DEGREE_LAT,
  lng: TOKYO.lng,
});
const beach = (
  id: string,
  km: number,
  overrides: Partial<PackagedPlace> = {},
): PackagedPlace => ({
  id,
  name: id,
  ...north(km),
  categories: ["beaches"],
  kind: { natural: "beach" },
  tags: { wikidata: `Q${id.slice(1)}` },
  ...overrides,
});
const lake = (id: string, km: number, overrides: Partial<PackagedPlace> = {}) =>
  beach(id, km, {
    categories: ["lakes"],
    kind: { water: "lake" },
    access: "yes",
    ...overrides,
  });

const summer = { avgMaxTempC: 31, avgSnowDepthM: 0 };
const winter = { avgMaxTempC: 10, avgSnowDepthM: 0 };

beforeEach(() => {
  vi.stubEnv("MOCK_AI", "1");
  climateMock.mockReturnValue(summer);
});
afterEach(() => vi.unstubAllEnvs());

type Options = {
  interests?: string[];
  kids?: boolean;
  /** Sightseeing days of each stay, one after another. */
  stays?: { city?: string; days: number }[];
  /** Plan every stay at once, as 重新規劃 does. */
  atOnce?: boolean;
  /** Places on the trip's kept days. */
  kept?: string[];
  leaveGaps?: boolean;
};

/** The ids of every stop, day by day, of stays planned with these places. */
async function plannedIds(
  places: PackagedPlace[],
  {
    interests = ["water"],
    kids,
    stays = [{ days: 1 }],
    atOnce,
    kept = [],
    leaveGaps,
  }: Options = {},
): Promise<string[][]> {
  const file = syntheticJapanFile();
  file.cities.push({
    id: "r3",
    place: "city",
    name: "鎌倉市",
    zh: "鎌倉市",
    ...north(12),
  });
  file.places.push(...places);
  const ctx = stayContextOf({
    preferences: undefined,
    preferenceIntent: {
      ...NEUTRAL_PREFERENCE_INTENT,
      interestBoost: interests,
      ...(kids ? { kids } : {}),
    },
    mealPreferences: {},
    budget: undefined,
    currency: "JPY",
    model: "m",
    departureDate: "2027-07-12",
    returnDate: "2027-07-18",
    routeCityNames: stays.map((s) => s.city ?? "東京"),
    ...(leaveGaps ? { leaveGaps } : {}),
  });
  const used = new Set<string>();
  const plan = ({ city = "東京", days }: { city?: string; days: number }) =>
    buildStayDays(
      {
        cityName: city,
        count: days,
        firstDayNumber: 2,
        accommodation: undefined,
        mealsByDay: Array.from({ length: days }, () => ({})),
        usedPlaceIds: atOnce ? new Set() : used,
        firstThemeIndex: 0,
      },
      ctx,
    );
  const built = await runWithTripSources(
    { place: createOsmPlaceSource([file]), travel: estimateTravelTimeSource },
    async () => {
      await noteActivitiesDone(
        ctx,
        kept.map((id) => `osm:${id}`),
      );
      if (atOnce) return Promise.all(stays.map(plan));
      const out = [];
      for (const stay of stays) out.push(await plan(stay));
      return out;
    },
  );
  return built.flatMap(({ days }) =>
    days.map((d) =>
      (d.stops as { placeId?: string }[]).map((s) => String(s.placeId)),
    ),
  );
}
const count = (days: string[][], ...ids: string[]) =>
  days.flat().filter((id) => ids.includes(id.replace("osm:", ""))).length;

describe("a stay too short for a day out", () => {
  it("visits a beach nearby for water activities, among the day's other stops", async () => {
    const days = await plannedIds([beach("n9001", 7)]);
    expect(count(days, "n9001")).toBe(1);
    expect(days[0].length).toBeGreaterThan(1);
  });

  it("leaves the trip as it was without the interest", async () => {
    const places = [beach("n9001", 7), lake("n9002", 6)];
    for (const interests of [[], ["culture"], ["food"]])
      expect(await plannedIds(places, { interests })).toEqual(
        await plannedIds([], { interests }),
      );
  });

  it("goes to no beach in winter", async () => {
    climateMock.mockReturnValue(winter);
    expect(count(await plannedIds([beach("n9001", 7)]), "n9001")).toBe(0);
  });

  it("takes no beach without a Wikidata entry (ADR-0073)", async () => {
    const days = await plannedIds([beach("n9001", 7, { tags: {} })]);
    expect(count(days, "n9001")).toBe(0);
  });

  it("visits a lake nearby for land activities, one visitors get to that month", async () => {
    const days = await plannedIds(
      [
        lake("n9001", 5, { access: "unsure" }),
        lake("n9002", 6, { closedMonths: [7] }),
        lake("n9003", 7),
      ],
      { interests: ["land"] },
    );
    expect(count(days, "n9001", "n9002")).toBe(0);
    expect(count(days, "n9003")).toBe(1);
  });

  it("keeps children out of gorges", async () => {
    const gorge = lake("n9001", 5, {
      categories: ["gorges"],
      kind: { natural: "gorge" },
    });
    const interests = ["land"];
    expect(count(await plannedIds([gorge], { interests }), "n9001")).toBe(1);
    expect(
      count(await plannedIds([gorge], { interests, kids: true }), "n9001"),
    ).toBe(0);
  });

  it("adds nothing to a trip that leaves gaps (ADR-0056)", async () => {
    const days = await plannedIds([beach("n9001", 7)], { leaveGaps: true });
    expect(days.flat()).toEqual([]);
  });
});

describe("once a trip", () => {
  it("goes to one beach, though each stay has one nearby", async () => {
    const places = [beach("n9001", 3), beach("n9002", 4)];
    const stays = [{ days: 1 }, { days: 1 }];
    expect(count(await plannedIds(places, { stays }), "n9001", "n9002")).toBe(
      1,
    );
    expect(
      count(
        await plannedIds(places, { stays, atOnce: true }),
        "n9001",
        "n9002",
      ),
    ).toBe(1);
  });

  it("adds none when the stay's day out already is to one", async () => {
    const days = await plannedIds([beach("n9001", 30), beach("n9002", 4)], {
      stays: [{ days: 2 }],
    });
    expect(count(days, "n9001")).toBe(1);
    expect(count(days, "n9002")).toBe(0);
  });

  it("adds none when a kept day has one", async () => {
    const days = await plannedIds([beach("n9001", 3), beach("n9002", 4)], {
      kept: ["n9001"],
    });
    expect(count(days, "n9001", "n9002")).toBe(0);
  });

  it("leaves a beach by another city of the route to that city", async () => {
    const days = await plannedIds([beach("n9001", 11)], {
      stays: [{ days: 1 }, { city: "鎌倉", days: 1 }],
    });
    expect(count(days.slice(0, 1), "n9001")).toBe(0);
    expect(count(days.slice(1), "n9001")).toBe(1);
  });
});
