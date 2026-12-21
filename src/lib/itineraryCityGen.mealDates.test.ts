import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";

// Which date each picked meal day gets (ADR-0033): places closed then are skipped.

const nearbyMock = vi.fn();
const lodgingMock = vi.fn();
vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async () => ({ lat: 35.01, lng: 135.77 }),
  sightAreasFor: () => undefined,
}));
vi.mock("@/lib/exchangeRate", () => ({
  getTwdRates: async () => ({ TWD: 1, JPY: 0.2 }),
}));
vi.mock("@/lib/fetchCityRestaurants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fetchCityRestaurants")>()),
  fetchNearbyPlaceCandidates: (...args: unknown[]) => nearbyMock(...args),
  fetchLodgingCandidates: (...args: unknown[]) => lodgingMock(...args),
  fetchLuxuryRestaurants: async () => [],
  searchTextCandidates: async () => [],
}));
// Passed through, to see the dates it's given.
const pickMealsSpy = vi.fn();
vi.mock("@/lib/mealLodgingPicks", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/mealLodgingPicks")>();
  return {
    ...actual,
    pickMeals: (...args: Parameters<typeof actual.pickMeals>) => {
      pickMealsSpy(...args);
      return actual.pickMeals(...args);
    },
  };
});

const { generateMealsAndAccommodation } = await import("./itineraryCityGen");

function place(name: string): PlaceCandidate {
  return {
    name,
    placeId: `pid-${name}`,
    lat: 35,
    lng: 135.7,
    address: "addr",
    rating: 4.1,
    priceLevel: 2,
  };
}

const datesPicked = () => pickMealsSpy.mock.calls[0][5];

beforeEach(() => {
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "key");
  pickMealsSpy.mockClear();
  nearbyMock.mockReset();
  nearbyMock.mockResolvedValue([]);
  nearbyMock
    .mockResolvedValueOnce([place("Cafe A")])
    .mockResolvedValueOnce([place("Ramen X")]);
  lodgingMock.mockReset();
  lodgingMock.mockResolvedValue([place("Hotel H")]);
});

describe("generateMealsAndAccommodation — dates", () => {
  it("dates the extra days right after the stay by default", async () => {
    await generateMealsAndAccommodation(
      "京都",
      2,
      "JPY",
      "moderate",
      {},
      {
        extraDays: 1,
        firstDate: "2026-11-12",
      },
    );
    expect(datesPicked()).toEqual(["2026-11-12", "2026-11-13", "2026-11-14"]);
  });

  // #511: 重新規劃 puts the first extra day on the transit day before the stay.
  it("dates the extra days from extraDates when given", async () => {
    await generateMealsAndAccommodation(
      "京都",
      2,
      "JPY",
      "moderate",
      {},
      {
        extraDays: 2,
        firstDate: "2026-11-12",
        extraDates: ["2026-11-11", "2026-11-14"],
      },
    );
    expect(datesPicked()).toEqual([
      "2026-11-12",
      "2026-11-13",
      "2026-11-11",
      "2026-11-14",
    ]);
  });
});
