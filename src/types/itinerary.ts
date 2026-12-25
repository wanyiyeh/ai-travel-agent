// Shared TypeScript types for Itinerary data structures

import type { FixedEventInfo } from "@/lib/fixedEvents";
import type { EnrichFailure } from "@/lib/enrichFailure";
import type { MealPositions } from "@/lib/dayTimeline";
import type { OsmPlaceFields } from "@/lib/placeStorage";

// OSM places also carry their original name and details-card fields (#479).
export type Stop = OsmPlaceFields & {
  /** Picked by a chat change plan on confirm; the page offers a swap (ADR-0016). */
  autoPicked?: boolean;
  id?: string;
  name: string;
  district?: string;
  description: string;
  duration_minutes: number;
  time_of_day?: "morning" | "afternoon" | "evening";
  transport_from_prev?: string;
  estimated_cost?: number;
  placeId?: string;
  lat?: number;
  lng?: number;
  /** ISO time the coordinates were fetched; purged after 30 days (ADR-0006). */
  coordsFetchedAt?: string;
  address?: string;
  rating?: number | null;
  photoName?: string | null;
  suspicious?: boolean;
  suspiciousReason?: string;
  // Last failed Text Search attempt — enrich routes skip re-querying while
  // it's recent and the query is unchanged (see lib/enrichFailure.ts).
  enrichFailure?: EnrichFailure;
  /** Set on a 固定行程 (lib/fixedEvents.ts): pinned, with its booked time, and no 換一個. */
  fixedEvent?: FixedEventInfo;
  /** A transit day's ride between cities (lib/transitStop.ts): a leg, not a place. */
  kind?: "transit";
};

export type Accommodation = OsmPlaceFields & {
  /** Picked by a chat change plan on confirm; the page offers a swap (ADR-0016). */
  autoPicked?: boolean;
  // Only set once a real candidate is picked — freshly-generated accommodation
  // only has area + reason (see AccommodationSchema in schemas.ts).
  name?: string;
  area: string;
  reason?: string;
  /** An OpenStreetMap stay's packaged description (ADR-0026); Google stays have none. */
  description?: string;
  placeId?: string;
  lat?: number;
  lng?: number;
  /** ISO time the coordinates were fetched; purged after 30 days (ADR-0006). */
  coordsFetchedAt?: string;
  address?: string;
  rating?: number | null;
  priceLevel?: number | null;
  estimated_cost?: number;
  estimated_cost_low?: number;
  estimated_cost_high?: number;
  nearestStation?: { name: string; distanceMeters: number } | null;
  photoName?: string | null;
  // Last failed Text Search attempt — enrich routes skip re-querying while
  // it's recent and the query is unchanged (see lib/enrichFailure.ts).
  enrichFailure?: EnrichFailure;
  // No stay to suggest (no pet-friendly lodging nearby): enrich leaves it alone.
  noneFound?: true;
};

// Candidates always come from a real Google Places result, so unlike the
// freshly-generated Accommodation (area + reason only), name is guaranteed.
export type AccommodationCandidate = Omit<Accommodation, "name"> & {
  name: string;
  isCurrent?: boolean;
};

export type Meal = OsmPlaceFields & {
  /** Picked by a chat change plan on confirm; the page offers a swap (ADR-0016). */
  autoPicked?: boolean;
  name: string;
  description?: string;
  estimated_cost?: number;
  /** estimated_cost is a floor (Google's "NT$2,000+"): shown as 「NT$2,000 起」. */
  estimated_cost_from?: true;
  placeId?: string;
  lat?: number;
  lng?: number;
  /** ISO time the coordinates were fetched; purged after 30 days (ADR-0006). */
  coordsFetchedAt?: string;
  address?: string;
  rating?: number | null;
  photoName?: string | null;
  // Last failed Text Search attempt — enrich routes skip re-querying while
  // it's recent and the query is unchanged (see lib/enrichFailure.ts).
  enrichFailure?: EnrichFailure;
  /** Set on a reservation (固定行程) standing in for this meal: no 換一家. */
  fixedEvent?: FixedEventInfo;
};

export type DayMeals = {
  breakfast?: Meal;
  lunch?: Meal;
  dinner?: Meal;
  snack?: Meal;
  /** 小酌 after dinner — only when the traveler picked 酒 (drinkPlaces.ts). */
  nightcap?: Meal;
};

export type MealCandidate = Meal & {
  isCurrent?: boolean;
  /** Set when this place is already planned for another meal of the trip, e.g. "第 3 天晚餐已安排". */
  plannedElsewhere?: string;
  /**
   * Set when an OpenStreetMap place fits what the traveler asked for: the
   * parts of the request its data can't confirm, empty when all of it fits.
   */
  unmetRequest?: string[];
};

export const MEAL_TYPES = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "nightcap",
] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export function isMealType(value: string): value is MealType {
  return (MEAL_TYPES as readonly string[]).includes(value);
}

export type StopCandidate = OsmPlaceFields & {
  name: string;
  description: string;
  duration_minutes: number;
  placeId?: string;
  lat?: number;
  lng?: number;
  /** ISO time the coordinates were fetched; purged after 30 days (ADR-0006). */
  coordsFetchedAt?: string;
  address?: string;
  rating?: number | null;
  photoName?: string | null;
  suspicious?: boolean;
  suspiciousReason?: string;
};

export type Day = {
  id?: string;
  day: number;
  theme?: string;
  stops: Stop[];
  accommodation?: Accommodation | null;
  meals?: DayMeals;
  isTransitDay?: boolean;
  transitTo?: string;
  waypointCity?: string;
  // A locked day's `stops` holds exactly one full-day attraction; guarded
  // against regeneration/trimming/reordering by every day-mutating route.
  isLocked?: boolean;
  // 「日落約 16:30・這個月常下雨，記得帶傘」, from last year's weather (dayConditions.ts).
  weatherNote?: string;
  // A day trip's town or a seasonal day's theme, to find tours for (tourLinks.ts).
  tourKeyword?: string;
  // Where the traveler dragged lunch, snack and dinner: stops before each (dayTimeline.ts, ADR-0010).
  mealPositions?: MealPositions;
  // Meals the traveler deleted: no empty slot is shown for them (skippedMeals.ts, ADR-0010).
  skippedMeals?: MealType[];
};

export type Itinerary = {
  title: string;
  currency?: string;
  days: Day[];
};

export type StopWithId = Stop & {
  id: string;
  orderIndex: number;
};

export type DayWithId = Omit<Day, "stops"> & {
  id: string;
  stops: StopWithId[];
};

export type ItineraryWithId = Omit<Itinerary, "days"> & {
  id: string;
  days: DayWithId[];
};

export type ItineraryResponse = {
  success: boolean;
  id: string;
  data: Itinerary;
};

export function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}分鐘`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) {
    return `${hours}小時`;
  }
  return `${hours}小時${mins}分鐘`;
}
