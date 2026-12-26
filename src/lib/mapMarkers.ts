// What an itinerary map draws, worked out from the trip's days: the markers
// and each day's route. Knows nothing about the map library, so the Google
// map and the OpenStreetMap one share it (ADR-0049).

import { MEAL_TYPES, type Day, type MealType } from "@/types/itinerary";
import {
  buildDayTimeline,
  type MealPositions,
  type TimeOfDay,
} from "@/lib/dayTimeline";
import { isDinnerBeforeStop } from "@/lib/fixedEvents";

/** What a marker's details show and link to, besides the name. */
interface PlaceFacts {
  placeId?: string;
  /** The name as signed locally; OpenStreetMap places only. */
  originalName?: string;
  description?: string;
  address?: string;
  rating?: number | null;
}

/** A stop with no coordinates yet: everything its marker needs but the spot. */
export interface UnlocatedMapStop {
  id: string;
  name: string;
  description: string;
  dayIndex: number;
  /** Index among all of the day's stops, including those not on the map. */
  stopIndex: number;
  timeOfDay?: TimeOfDay;
  /** An evening show: dinner comes right before it in the day's route (fixedEvents.ts). */
  dinnerBefore?: boolean;
}

export interface MapStop extends UnlocatedMapStop, PlaceFacts {
  description: string;
  lat: number;
  lng: number;
}

export interface MapAccommodation extends PlaceFacts {
  dayId: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  dayIndex: number;
}

export interface MapMeal extends PlaceFacts {
  dayId: string;
  mealType: MealType;
  name: string;
  lat: number;
  lng: number;
  dayIndex: number;
}

export interface MapMarkers {
  stops: MapStop[];
  /** Stops left off the map for want of coordinates. */
  unlocatedStops: UnlocatedMapStop[];
  accommodations: MapAccommodation[];
  meals: MapMeal[];
}

function factsOf({
  placeId,
  originalName,
  description,
  address,
  rating,
}: PlaceFacts): PlaceFacts {
  return {
    placeId,
    originalName,
    description,
    address: address ?? undefined,
    rating,
  };
}

/** The trip's markers. Items not saved yet (no id) are left out. */
export function collectMapMarkers(days: readonly Day[]): MapMarkers {
  const markers: MapMarkers = {
    stops: [],
    unlocatedStops: [],
    accommodations: [],
    meals: [],
  };

  days.forEach((day, dayIndex) => {
    day.stops.forEach((stop, stopIndex) => {
      if (!stop.id) return;
      const base: UnlocatedMapStop = {
        id: stop.id,
        name: stop.name,
        description: stop.description,
        dayIndex,
        stopIndex,
        timeOfDay: stop.time_of_day,
        dinnerBefore: isDinnerBeforeStop(stop),
      };
      if (stop.lat && stop.lng) {
        markers.stops.push({
          ...base,
          lat: stop.lat,
          lng: stop.lng,
          ...factsOf(stop),
          description: stop.description,
        });
      } else {
        markers.unlocatedStops.push(base);
      }
    });

    if (!day.id) return;

    for (const mealType of MEAL_TYPES) {
      const meal = day.meals?.[mealType];
      if (!meal?.lat || !meal.lng) continue;
      markers.meals.push({
        dayId: day.id,
        mealType,
        name: meal.name,
        lat: meal.lat,
        lng: meal.lng,
        ...factsOf(meal),
        dayIndex,
      });
    }

    const stay = day.accommodation;
    if (stay?.lat && stay.lng) {
      markers.accommodations.push({
        dayId: day.id,
        name: stay.name ?? stay.area,
        area: stay.area,
        lat: stay.lat,
        lng: stay.lng,
        ...factsOf(stay),
        dayIndex,
      });
    }
  });

  return markers;
}

export interface DayRoute {
  dayIndex: number;
  /** In visiting order, meals woven in as the day card shows them. */
  path: { lat: number; lng: number }[];
}

/** One route per day that has at least two places to connect. */
export function buildDayRoutes(
  stops: readonly MapStop[],
  meals: readonly MapMeal[],
  /** Where the traveler dragged each day's meals, by day index (ADR-0010). */
  mealPositionsByDay: readonly (MealPositions | undefined)[],
): DayRoute[] {
  const dayIndices = new Set(
    [...stops, ...meals].map((place) => place.dayIndex),
  );

  return [...dayIndices].flatMap((dayIndex) => {
    const dayStops = stops
      .filter((s) => s.dayIndex === dayIndex)
      .sort((a, b) => a.stopIndex - b.stopIndex);
    const dayMeals: Partial<Record<MealType, MapMeal>> = Object.fromEntries(
      meals.filter((m) => m.dayIndex === dayIndex).map((m) => [m.mealType, m]),
    );
    // Stops with no coordinates aren't on the map, so positions count by
    // each stop's index in the whole day, not in this list.
    const path = buildDayTimeline(
      dayStops,
      dayMeals,
      (s) => s.timeOfDay,
      (s) => Boolean(s.dinnerBefore),
      { positions: mealPositionsByDay[dayIndex], indexOf: (s) => s.stopIndex },
    ).map((item) => {
      const { lat, lng } = item.kind === "stop" ? item.stop : item.meal;
      return { lat, lng };
    });
    return path.length < 2 ? [] : [{ dayIndex, path }];
  });
}

export type MapPlaceItem =
  | ({ kind: "stop" } & MapStop)
  | ({ kind: "meal" } & MapMeal)
  /** `dayIndices`: every night spent there. */
  | ({ kind: "stay"; dayIndices: number[] } & MapAccommodation);

/** Everything the trip has at one spot, drawn as one marker. */
export interface MapPlace {
  key: string;
  lat: number;
  lng: number;
  items: MapPlaceItem[];
}

/**
 * One marker per spot, day by day and stops first, so that nothing hides
 * under another marker at the same coordinates: a hotel kept for several
 * nights is one item, a restaurant inside a sight shares its marker.
 */
export function groupMapPlaces({
  stops,
  meals,
  accommodations,
}: Pick<MapMarkers, "stops" | "meals" | "accommodations">): MapPlace[] {
  const places = new Map<string, MapPlace>();
  const placeAt = (lat: number, lng: number) => {
    // Five decimals is about a meter.
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    const place = places.get(key) ?? { key, lat, lng, items: [] };
    places.set(key, place);
    return place;
  };

  const items: MapPlaceItem[] = [
    ...stops.map((s) => ({ kind: "stop" as const, ...s })),
    ...meals.map((m) => ({ kind: "meal" as const, ...m })),
    ...accommodations.map((a) => ({
      kind: "stay" as const,
      dayIndices: [a.dayIndex],
      ...a,
    })),
  ];
  // sort is stable: within a day, stops, then meals, then the stay.
  for (const item of items.sort((a, b) => a.dayIndex - b.dayIndex)) {
    const place = placeAt(item.lat, item.lng);
    const sameStay =
      item.kind === "stay"
        ? place.items.find((i) => i.kind === "stay" && i.name === item.name)
        : undefined;
    if (sameStay?.kind === "stay") sameStay.dayIndices.push(item.dayIndex);
    else place.items.push(item);
  }
  return [...places.values()];
}
