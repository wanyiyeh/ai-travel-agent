import { beforeEach, describe, expect, it, vi } from "vitest";
import { haversineKm } from "@/lib/geo";
import type {
  NearbyQuery,
  PlaceCandidate,
  PlaceSource,
} from "@/lib/placeSource";

// ADR-0051 (#597): an OSM trip's lunches are by the day's sights, around the
// middle of the day's route, and never a restaurant or chain twice.

const at = (km: number) => ({ lat: 35 + km * 0.009, lng: 139 });

let source: PlaceSource;
vi.mock("@/lib/requestSources", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/requestSources")>()),
  requestPlaceSource: () => source,
}));

const { addMeals, lunchSpots, withLunchNearSights } =
  await import("./lunchNearSights");

type TimeOfDay = "morning" | "afternoon" | "evening";
const stop = (km: number, time_of_day: TimeOfDay) => ({
  ...at(km),
  time_of_day,
});
const food = (
  name: string,
  km: number,
  extra: Partial<PlaceCandidate> & { chain?: string } = {},
) => ({
  name,
  placeId: `osm:${name}`,
  ...at(km),
  address: "",
  types: ["restaurant"],
  ...extra,
});

const nearby = vi.fn();
function useSource(name: "osm" | "google", places: ReturnType<typeof food>[]) {
  nearby.mockImplementation(async (q: NearbyQuery) =>
    places.filter(
      (p) =>
        p.types.some((t) => q.types.includes(t)) &&
        haversineKm(q.coords.lat, q.coords.lng, p.lat, p.lng) * 1000 <=
          q.radiusM,
    ),
  );
  const byId = new Map(places.map((p) => [p.placeId, p]));
  source = {
    name,
    nearby,
    lookup: async (id: string) => byId.get(id) ?? null,
    chainOf: (id: string) => byId.get(id)?.chain,
  } as unknown as PlaceSource;
}

const MONDAY = "2027-01-18";
const context = { currency: "JPY", date: MONDAY };
const inTown = { name: "In town", placeId: "osm:In town" };
/** Morning at 8 km, afternoon at 11 and 14 km from the lodging. */
const day = [
  stop(5, "morning"),
  stop(8, "morning"),
  stop(11, "afternoon"),
  stop(14, "afternoon"),
];
async function lunchFor(
  stops: Record<string, unknown>[] = day,
  meals: Record<string, unknown> = { lunch: inTown },
  tripMeals: string[] = [],
) {
  addMeals(tripMeals, [meals]);
  const result = await withLunchNearSights(stops, meals, context, tripMeals);
  return {
    lunch: (result.lunch as { name: string } | undefined)?.name,
    tripMeals,
    result,
  };
}

beforeEach(() => {
  nearby.mockReset();
});

describe("lunchSpots", () => {
  it("starts at the stop before lunch, then the one after, then the nearest", () => {
    expect(lunchSpots(day)).toEqual([at(8), at(11), at(5), at(14)]);
  });

  it("leaves out evening stops and those with no coordinates", () => {
    expect(
      lunchSpots([
        { name: "pickup", time_of_day: "morning" },
        stop(8, "morning"),
        stop(20, "evening"),
      ]),
    ).toEqual([at(8)]);
  });
});

describe("withLunchNearSights", () => {
  it("picks one by the stop before lunch, not the day's first", async () => {
    useSource("osm", [food("First", 5), food("Midday", 8.2)]);
    expect((await lunchFor()).lunch).toBe("Midday");
  });

  it("goes on to the next stop when none is near", async () => {
    useSource("osm", [food("First", 5), food("After", 11.2)]);
    expect((await lunchFor()).lunch).toBe("After");
  });

  it("keeps the lunch it had, and the rest of the day, when none is near", async () => {
    useSource("osm", [food("In town", 0)]);
    const dinner = { name: "Dinner", placeId: "osm:Dinner" };
    const { result, tripMeals } = await lunchFor(day, {
      lunch: inTown,
      dinner,
    });
    expect(result).toEqual({ lunch: inTown, dinner });
    expect([...tripMeals].sort()).toEqual(["osm:Dinner", "osm:In town"]);
  });

  it("may keep a lunch that is by the sights already", async () => {
    useSource("osm", [food("In town", 8)]);
    expect((await lunchFor()).lunch).toBe("In town");
  });

  it("passes over one closed for lunch", async () => {
    useSource("osm", [
      food("Shut", 8, { openingHours: "Tu-Su 11:00-15:00; Mo off" }),
      food("Open", 8.2),
    ]);
    expect((await lunchFor()).lunch).toBe("Open");
  });

  it("takes neither a restaurant nor a chain that's on the trip", async () => {
    useSource("osm", [
      food("Used", 8),
      food("Branch A", 0, { chain: "ichiran" }),
      food("Branch B", 8.1, { chain: "ichiran" }),
      food("New", 8.2),
    ]);
    const { lunch, tripMeals } = await lunchFor(day, { lunch: inTown }, [
      "osm:Used",
      "osm:Branch A",
    ]);
    expect(lunch).toBe("New");
    expect(tripMeals).toEqual(["osm:Used", "osm:Branch A", "osm:New"]);
  });

  it("gives two days by the same sights different lunches", async () => {
    useSource("osm", [food("One", 8), food("Two", 8.1)]);
    const tripMeals: string[] = [];
    const first = await lunchFor(day, { lunch: inTown }, tripMeals);
    const second = await lunchFor(day, { lunch: inTown }, tripMeals);
    expect([first.lunch, second.lunch]).toEqual(["One", "Two"]);
  });

  it("differs in kind from dinner when it can", async () => {
    const ramen = { types: ["ramen_restaurant", "restaurant"] };
    const dinner = food("Dinner", 0, ramen);
    useSource("osm", [dinner, food("Ramen", 8, ramen), food("Soba", 8.2)]);
    expect((await lunchFor(day, { lunch: inTown, dinner })).lunch).toBe("Soba");
    useSource("osm", [dinner, food("Ramen", 8, ramen)]);
    expect((await lunchFor(day, { lunch: inTown, dinner })).lunch).toBe(
      "Ramen",
    );
  });

  it("leaves a day with no sights as it was", async () => {
    useSource("osm", [food("Near", 8)]);
    expect((await lunchFor([])).lunch).toBe("In town");
  });

  it("asks for vegetarian restaurants last, unless the diet needs its own", async () => {
    useSource("osm", []);
    const asked = async (dietaryRestrictions?: string[]) => {
      nearby.mockClear();
      await withLunchNearSights(
        day,
        { lunch: inTown },
        { ...context, dietaryRestrictions },
        [],
      );
      return nearby.mock.calls.map(([q]) => q.vegetarianLast);
    };
    expect(new Set(await asked())).toEqual(new Set([true]));
    expect(new Set(await asked(["no_beef"]))).toEqual(new Set([true]));
    for (const diet of ["vegetarian", "vegan", "halal"])
      expect(new Set(await asked([diet]))).toEqual(new Set([undefined]));
  });

  it("changes nothing on a Google trip and sends no search", async () => {
    useSource("google", [food("Near", 8)]);
    const { lunch, tripMeals } = await lunchFor();
    expect(lunch).toBe("In town");
    expect(tripMeals).toEqual(["osm:In town"]);
    expect(nearby).not.toHaveBeenCalled();
  });
});
