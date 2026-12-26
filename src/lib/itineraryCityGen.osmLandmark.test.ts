import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  NearbyQuery,
  PlaceCandidate,
  PlaceSource,
} from "@/lib/placeSource";
import { haversineKm } from "@/lib/geo";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";

// ADR-0049 (#593): on an OSM trip the city's best known sight takes over the
// stay's weakest day when the stay left it out, a day out that far allows for
// the way there and back, and its lunch is out there too.

const LODGING = { lat: 36.75, lng: 139.6 };
const KM = 0.009; // degrees of latitude
const at = (km: number) => ({ lat: LODGING.lat + km * KM, lng: LODGING.lng });

vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async () => LODGING,
  sightAreasFor: () => undefined,
}));
// Full replacement: the real module pulls in @/lib/db.
vi.mock("@/lib/distanceMatrix", async () => ({
  ...(await import("@/lib/geo")),
  ...(await import("@/lib/travelMode")),
  getDistancesForStopPairs: async (stops: unknown[]) =>
    stops.slice(1).map(() => null),
  describeTransport: () => "",
}));
let source: PlaceSource;
vi.mock("@/lib/requestSources", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/requestSources")>()),
  requestPlaceSource: () => source,
  requestPlaceSourceAssumingKey: () => source,
}));
const skeletonHours = vi.fn();
vi.mock("@/lib/scheduler/buildDaySkeleton", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/lib/scheduler/buildDaySkeleton")>();
  return {
    ...real,
    buildDaySkeleton: (
      ...args: Parameters<typeof real.buildDaySkeleton>
    ): ReturnType<typeof real.buildDaySkeleton> => {
      skeletonHours(args[1].dayStartMinute, args[1].dayEndMinute);
      return real.buildDaySkeleton(...args);
    },
  };
});

const { generateThemedDayStops, SIGHTSEEING_DAY_END_MINUTE, dayStartFor } =
  await import("./itineraryCityGen");
const { lunchNearSights } = await import("./lunchNearSights");
const { estimateTransit } = await import("./transitEstimate");

function place(
  name: string,
  km: number,
  fame: number,
  extra: Partial<PlaceCandidate> = {},
): PlaceCandidate {
  return {
    name,
    placeId: `osm:${name}`,
    ...at(km),
    address: "",
    types: ["tourist_attraction"],
    fame,
    ...extra,
  };
}

const TOWN = [
  "Mill",
  "Bridge",
  "Clock",
  "Garden",
  "Tower",
  "Hall",
  "Pond",
  "Gate",
].map((name, i) => place(name, 0.2 + i * 0.1, 5 - i * 0.1));
const landmark = (extra: Partial<PlaceCandidate> = {}) =>
  place("Shrine", 8, 10, extra);
const NEAR_SHRINE = [place("Pagoda", 8.3, 4), place("Cedars", 8.6, 4)];

const nearby = vi.fn();
function useSource(name: "osm" | "google", places: PlaceCandidate[]) {
  // By popularity within the radius, as both sources answer.
  nearby.mockImplementation(async (q: NearbyQuery) =>
    places
      .filter(
        (p) =>
          p.types?.some((t) => q.types.includes(t)) &&
          haversineKm(q.coords.lat, q.coords.lng, p.lat, p.lng) * 1000 <=
            q.radiusM,
      )
      .slice(0, q.maxCount),
  );
  source = {
    name,
    nearby,
    searchText: async () => [],
  } as unknown as PlaceSource;
}

const MONDAY = "2027-01-18";
async function plan(
  days: number,
  {
    locked = [] as string[],
    ownTitleDays = new Set<number>(),
    interests = [] as string[],
  } = {},
) {
  const result = await generateThemedDayStops(
    "日光",
    days,
    "JPY",
    locked,
    undefined,
    {
      ...NEUTRAL_PREFERENCE_INTENT,
      interestBoost: interests as never,
    },
    undefined,
    LODGING,
    0,
    [],
    [],
    [],
    ownTitleDays,
    Array.from({ length: days }, (_, i) => `2027-01-${18 + i}`),
  );
  return {
    ...result,
    names: result.stopsByDay.map((stops) => stops.map((s) => s.name)),
  };
}

beforeEach(() => {
  nearby.mockReset();
  skeletonHours.mockReset();
});

describe("the city's best known sight on an OSM trip", () => {
  it("takes the day when it was left out, with the sights around it", async () => {
    useSource("osm", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const { names, farSightsByDay } = await plan(1);
    expect(names[0]).toContain("Shrine");
    expect(names[0].length).toBeGreaterThan(1);
    for (const name of names[0])
      expect(["Shrine", "Pagoda", "Cedars"]).toContain(name);
    expect(farSightsByDay?.[0]).toHaveLength(names[0].length);
  });

  it("takes only the weakest day, leaving the other as it was", async () => {
    useSource("osm", TOWN);
    const before = (await plan(2)).names;
    useSource("osm", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const after = (await plan(2)).names;
    expect(after.filter((day) => day.includes("Shrine"))).toHaveLength(1);
    expect(after[0]).toEqual(before[0]);
  });

  it("goes in on a themed day too, which then drops the theme", async () => {
    useSource("osm", [
      landmark({ types: ["tourist_attraction", "shinto_shrine"] }),
      ...TOWN.map((p) => ({ ...p, types: ["tourist_attraction", "park"] })),
      ...NEAR_SHRINE,
    ]);
    const { names, themeByDay } = await plan(1, { interests: ["nature"] });
    expect(names[0]).toContain("Shrine");
    expect(themeByDay).toEqual([undefined]);
  });

  it("changes nothing when it isn't much more famous", async () => {
    useSource("osm", [place("Shrine", 8, 6.5), ...TOWN, ...NEAR_SHRINE]);
    expect((await plan(1)).names[0]).not.toContain("Shrine");
  });

  it("changes nothing when it's closed that day", async () => {
    useSource("osm", [
      landmark({ openingHours: "Tu-Su 09:00-17:00; Mo off" }),
      ...TOWN,
      ...NEAR_SHRINE,
    ]);
    const { names, farSightsByDay } = await plan(1);
    expect(names[0]).not.toContain("Shrine");
    expect(farSightsByDay).toEqual([undefined]);
  });

  it("changes nothing when it would be the day's only stop", async () => {
    useSource("osm", [landmark(), ...TOWN]);
    expect((await plan(1)).names[0]).not.toContain("Shrine");
  });

  it("changes nothing when it's already on the trip", async () => {
    const second = place("Falls", 8.2, 9);
    useSource("osm", [landmark(), second, ...TOWN, ...NEAR_SHRINE]);
    const { names } = await plan(1, { locked: ["osm:Shrine"] });
    expect(names[0]).not.toContain("Falls");
  });

  it("leaves a day planned around something else alone", async () => {
    useSource("osm", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const { names } = await plan(1, { ownTitleDays: new Set([0]) });
    expect(names[0]).not.toContain("Shrine");
  });
});

describe("a day far from the lodging", () => {
  it("starts later and ends earlier, by the way there and back", async () => {
    useSource("osm", [landmark(), ...NEAR_SHRINE]);
    const { names } = await plan(1);
    expect(names[0]).toContain("Shrine");
    const [start, end] = skeletonHours.mock.lastCall!;
    const out = estimateTransit(8).durationSeconds / 60;
    expect(start).toBe(dayStartFor(NEUTRAL_PREFERENCE_INTENT) + out);
    expect(end).toBeLessThanOrEqual(SIGHTSEEING_DAY_END_MINUTE - out);
  });

  it("keeps the usual hours near the lodging", async () => {
    useSource("osm", TOWN);
    await plan(1);
    expect(skeletonHours.mock.calls).toEqual([
      [dayStartFor(NEUTRAL_PREFERENCE_INTENT), SIGHTSEEING_DAY_END_MINUTE],
    ]);
  });
});

describe("a Google trip", () => {
  it("is planned as before: no landmark day, no allowance, no extra search", async () => {
    useSource("google", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const { names, farSightsByDay } = await plan(1);
    expect(names[0]).not.toContain("Shrine");
    expect(farSightsByDay).toEqual([undefined]);
    expect(nearby).toHaveBeenCalledTimes(1);
    expect(skeletonHours.mock.calls).toEqual([
      [dayStartFor(NEUTRAL_PREFERENCE_INTENT), SIGHTSEEING_DAY_END_MINUTE],
    ]);
  });
});

describe("lunchNearSights", () => {
  const food = (name: string, km: number, extra = {}) =>
    place(name, km, 0, { types: ["restaurant"], fame: undefined, ...extra });
  const sights = [at(8), at(11)];
  const context = {
    currency: "JPY",
    date: MONDAY,
    usedPlaceIds: new Set<string>(),
  };

  it("picks a restaurant by the first sight that has one", async () => {
    useSource("osm", [food("Town", 0), food("By the falls", 11.2)]);
    expect((await lunchNearSights(sights, context))?.name).toBe("By the falls");
  });

  it("passes over one closed for lunch and one already on the trip", async () => {
    useSource("osm", [
      food("Shut", 8, { openingHours: "Tu-Su 11:00-15:00; Mo off" }),
      food("Used", 8.1),
      food("Open", 8.2),
    ]);
    const lunch = await lunchNearSights(sights, {
      ...context,
      usedPlaceIds: new Set(["osm:Used"]),
    });
    expect(lunch).toMatchObject({ name: "Open", placeId: "osm:Open" });
  });

  it("finds nothing when there's none nearby, so the day keeps its lunch", async () => {
    useSource("osm", [food("Town", 0)]);
    expect(await lunchNearSights(sights, context)).toBeUndefined();
  });

  it("sends no search on a Google trip", async () => {
    useSource("google", [food("Near", 8)]);
    expect(await lunchNearSights(sights, context)).toBeUndefined();
    expect(nearby).not.toHaveBeenCalled();
  });
});
