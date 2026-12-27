import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  NearbyQuery,
  PlaceCandidate,
  PlaceSource,
} from "@/lib/placeSource";

// #578: on an OSM trip breakfast picks from every café around, those open at
// breakfast time first; a Google trip searches exactly as before.

vi.mock("@/lib/exchangeRate", () => ({
  getTwdRates: async () => ({ TWD: 1, JPY: 0.2 }),
}));
vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async () => ({ lat: 35.01, lng: 135.77 }),
  sightAreasFor: () => undefined,
}));
let source: PlaceSource;
vi.mock("@/lib/requestSources", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/requestSources")>()),
  requestPlaceSource: () => source,
}));

const { fetchMealLodgingPools, generateMealsAndAccommodation } =
  await import("./itineraryCityGen");

const MONDAY = "2027-01-18";

function cafe(name: string, openingHours?: string): PlaceCandidate {
  return {
    name,
    placeId: `osm:${name}`,
    lat: 35.01,
    lng: 135.77,
    address: "",
    types: ["cafe"],
    ...(openingHours ? { openingHours } : {}),
  };
}

const nearby = vi.fn();
function useSource(name: "osm" | "google", cafes: PlaceCandidate[]) {
  nearby.mockImplementation(async (q: NearbyQuery) =>
    q.types.includes("cafe") ? cafes.slice(0, q.maxCount) : [],
  );
  source = {
    name,
    nearby,
    searchText: async () => [],
  } as unknown as PlaceSource;
}

type Prefs = NonNullable<Parameters<typeof generateMealsAndAccommodation>[4]>;
const meals = async (days: number, prefs: Prefs = {}) =>
  (
    await generateMealsAndAccommodation(
      "京都",
      days,
      "JPY",
      "moderate",
      prefs,
      {
        firstDate: MONDAY,
      },
    )
  ).mealsByDay as { breakfast?: { name: string }; snack?: { name: string } }[];
const breakfasts = async (days: number) =>
  (await meals(days)).map((d) => d.breakfast?.name);

// More well-known cafés that open late than one search returns.
const lateCafes = Array.from({ length: 30 }, (_, i) =>
  cafe(`Late ${i}`, "10:30-20:00"),
);

beforeEach(() => {
  nearby.mockReset();
});

describe("breakfast on an OSM trip", () => {
  it("picks the cafés open at breakfast, however low they rank", async () => {
    useSource("osm", [
      ...lateCafes,
      cafe("Unknown"),
      cafe("Early A", "07:00-18:00"),
      cafe("Early B", "Mo-Fr 08:00-18:00"),
    ]);
    expect(await breakfasts(2)).toEqual(["Early A", "Early B"]);
  });

  it("takes unknown hours before a café known to be closed", async () => {
    useSource("osm", [
      ...lateCafes,
      cafe("Unknown"),
      cafe("Early", "07:00-18:00"),
    ]);
    expect(await breakfasts(2)).toEqual(["Early", "Unknown"]);
  });

  it("passes over an early café on the day it's closed", async () => {
    useSource("osm", [
      ...lateCafes,
      cafe("Shut Mondays", "Tu-Su 07:00-18:00"),
      cafe("Every day", "07:00-18:00"),
    ]);
    expect(await breakfasts(2)).toEqual(["Every day", "Shut Mondays"]);
  });

  it("still fills breakfast when nothing nearby opens early", async () => {
    useSource("osm", lateCafes);
    const picked = await breakfasts(3);
    expect(picked.every(Boolean)).toBe(true);
    expect(new Set(picked).size).toBe(3);
  });

  it("leaves the early cafés to breakfast when the snack has others", async () => {
    useSource("osm", [
      cafe("Early A", "07:00-18:00"),
      cafe("Early B", "07:00-18:00"),
      ...lateCafes,
    ]);
    const days = await meals(2);
    expect(days.map((d) => d.snack?.name)).toEqual(["Late 0", "Late 1"]);
  });
});

describe("breakfast on an OSM trip with a late start", () => {
  const late: Prefs = { startTimePreference: "late" };

  it("picks a café open by the time they leave, though not at 8:30", async () => {
    useSource("osm", [
      cafe("Opens at noon", "12:00-20:00"),
      cafe("Brunch", "10:30-20:00"),
      cafe("Early", "07:00-18:00"),
    ]);
    expect((await meals(1, late))[0].breakfast?.name).toBe("Brunch");
    expect((await meals(1))[0].breakfast?.name).toBe("Early");
    expect(
      (await meals(1, { startTimePreference: "early" }))[0].breakfast?.name,
    ).toBe("Early");
  });

  it("doesn't pick a café that has shut by then", async () => {
    useSource("osm", [
      cafe("Dawn only", "06:00-10:00"),
      cafe("Brunch", "10:30-20:00"),
    ]);
    expect((await meals(1, late))[0].breakfast?.name).toBe("Brunch");
  });

  it("keeps the snack to well-known cafés, not the few with unknown hours", async () => {
    useSource("osm", [...lateCafes, cafe("Unknown")]);
    const days = await meals(2, late);
    expect(days.map((d) => d.breakfast?.name)).toEqual(["Late 0", "Late 1"]);
    expect(days.map((d) => d.snack?.name)).toEqual(["Late 2", "Late 3"]);
  });
});

describe("breakfast on a Google trip", () => {
  it("sends one café search, for 20 places", async () => {
    useSource("google", lateCafes);
    await breakfasts(2);
    const cafeSearches = nearby.mock.calls
      .map(([q]) => q as NearbyQuery)
      .filter((q) => q.types.includes("cafe"));
    expect(cafeSearches).toHaveLength(1);
    expect(cafeSearches[0]).toMatchObject({ maxCount: 20, detail: "basic" });
  });
});

// #646: only a traveler with no diet of its own kind of restaurant.
describe("an OSM stay's restaurant searches", () => {
  const asked = async (dietaryRestrictions?: string[]) => {
    nearby.mockClear();
    await fetchMealLodgingPools("京都", "moderate", "JPY", 2, {
      dietaryRestrictions,
    });
    return nearby.mock.calls
      .filter(([q]) => q.types.includes("restaurant"))
      .map(([q]) => q.vegetarianLast);
  };

  it("ask for vegetarian ones last, unless the diet needs its own", async () => {
    useSource("osm", []);
    const plain = await asked();
    expect(plain.length).toBeGreaterThan(0);
    expect(new Set(plain)).toEqual(new Set([true]));
    expect(new Set(await asked(["vegetarian"]))).toEqual(new Set([undefined]));
  });
});
