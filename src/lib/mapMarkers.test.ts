import { describe, expect, it } from "vitest";
import type { Day, Meal, Stop } from "@/types/itinerary";
import {
  buildDayRoutes,
  collectMapMarkers,
  groupMapPlaces,
} from "./mapMarkers";

const stop = (id: string, lat?: number, extra: Partial<Stop> = {}): Stop => ({
  id,
  name: id,
  description: `about ${id}`,
  duration_minutes: 60,
  ...(lat ? { lat, lng: 100 + lat } : {}),
  ...extra,
});
const meal = (name: string, lat?: number): Meal => ({
  name,
  ...(lat ? { lat, lng: 100 + lat } : {}),
});
const day = (extra: Partial<Day>): Day => ({
  id: "d1",
  day: 1,
  stops: [],
  ...extra,
});

/** Each day's route as latitudes, which stand for the places here. */
const routes = (days: Day[]) => {
  const { stops, meals } = collectMapMarkers(days);
  return buildDayRoutes(
    stops,
    meals,
    days.map((d) => d.mealPositions),
  ).map((r) => [r.dayIndex, r.path.map((p) => p.lat)]);
};

describe("collectMapMarkers", () => {
  it("numbers stops by the whole day when one has no coordinates", () => {
    const { stops, unlocatedStops } = collectMapMarkers([
      day({ stops: [stop("a", 1), stop("b"), stop("c", 3)] }),
    ]);
    expect(stops.map((s) => [s.id, s.stopIndex])).toEqual([
      ["a", 0],
      ["c", 2],
    ]);
    expect(unlocatedStops).toEqual([
      {
        id: "b",
        name: "b",
        description: "about b",
        dayIndex: 0,
        stopIndex: 1,
        timeOfDay: undefined,
        dinnerBefore: false,
      },
    ]);
  });

  it("keeps meals and the stay of a day whose stops have no coordinates", () => {
    const markers = collectMapMarkers([
      day({
        stops: [stop("a")],
        meals: { lunch: meal("noodles", 5), dinner: meal("no spot") },
        accommodation: { area: "淺草", lat: 6, lng: 106, placeId: "osm:n1" },
      }),
    ]);
    expect(markers.stops).toEqual([]);
    expect(markers.meals.map((m) => [m.mealType, m.name])).toEqual([
      ["lunch", "noodles"],
    ]);
    expect(markers.accommodations).toMatchObject([
      { dayId: "d1", name: "淺草", area: "淺草", placeId: "osm:n1" },
    ]);
  });

  it("leaves out what isn't saved yet", () => {
    const markers = collectMapMarkers([
      day({
        id: undefined,
        stops: [stop("a", 1, { id: undefined })],
        meals: { lunch: meal("noodles", 5) },
        accommodation: { area: "淺草", lat: 6, lng: 106 },
      }),
    ]);
    expect(markers).toEqual({
      stops: [],
      unlocatedStops: [],
      accommodations: [],
      meals: [],
    });
  });
});

describe("buildDayRoutes", () => {
  const meals = {
    breakfast: meal("B", 10),
    lunch: meal("L", 11),
    dinner: meal("D", 12),
  };

  it("weaves meals between the stops, one route per day", () => {
    const stops = [
      stop("a", 1, { time_of_day: "morning" }),
      stop("b", 2, { time_of_day: "afternoon" }),
    ];
    expect(
      routes([
        day({ stops, meals }),
        day({ id: "d2", stops: [stop("c", 3), stop("d", 4)] }),
      ]),
    ).toEqual([
      [0, [10, 1, 11, 2, 12]],
      [1, [3, 4]],
    ]);
  });

  it("puts a dragged meal where the traveler left it, counting stops not on the map", () => {
    const stops = [stop("a", 1), stop("b"), stop("c", 3), stop("d", 4)];
    expect(
      routes([
        day({
          stops,
          meals: { lunch: meals.lunch },
          mealPositions: { lunch: 2 },
        }),
      ]),
    ).toEqual([[0, [1, 11, 3, 4]]]);
  });

  it("has dinner before an evening show", () => {
    const show = stop("show", 2, {
      time_of_day: "evening",
      fixedEvent: { type: "concert", startTime: "19:00" } as Stop["fixedEvent"],
    });
    expect(
      routes([
        day({ stops: [stop("a", 1), show], meals: { dinner: meals.dinner } }),
      ]),
    ).toEqual([[0, [1, 12, 2]]]);
  });

  it("draws nothing for a day with a single place", () => {
    expect(routes([day({ stops: [stop("a", 1)] })])).toEqual([]);
  });
});

describe("groupMapPlaces", () => {
  const hotel = { name: "Hotel", area: "淺草", lat: 9, lng: 109 };
  const summary = (days: Day[]) =>
    groupMapPlaces(collectMapMarkers(days)).map((p) =>
      p.items.map((i) => `${i.kind}:${i.name}`),
    );

  it("merges the nights at one hotel into one item", () => {
    const places = groupMapPlaces(
      collectMapMarkers([
        day({ accommodation: hotel }),
        day({ id: "d2", accommodation: hotel }),
      ]),
    );
    expect(places).toHaveLength(1);
    expect(places[0].items).toMatchObject([
      { kind: "stay", name: "Hotel", dayIndices: [0, 1] },
    ]);
  });

  it("puts places at the same spot under one marker, the stop first", () => {
    expect(
      summary([
        day({
          stops: [stop("museum", 9), stop("park", 2)],
          meals: { lunch: meal("cafe", 9) },
          accommodation: hotel,
        }),
      ]),
    ).toEqual([["stop:museum", "meal:cafe", "stay:Hotel"], ["stop:park"]]);
  });
});
