import { haversineKm } from "@/lib/geo";
import { claudeSightScore } from "@/lib/osm/ranking";
import type { PlaceCandidate } from "@/lib/placeSource";

// How long a theme park the product picks itself is given (#700): at the
// usual park stay 新加坡環球影城 was a 2.5-hour stop. One the traveler asked
// for has the whole day instead (wholeDayParks.ts, #651).

export const THEME_PARK_TYPE = "amusement_park";
/** How far from a park a sight is still beside it. */
export const BESIDE_PARK_M = 700;
/** The least famous such a sight may be, Claude's 8 of 10. */
const BESIDE_PARK_MIN_FAME = claudeSightScore(8);

/** Long enough for a park, with time left for one more sight that day. */
export const PARK_STAY_MINUTES = 6 * 60;
/** Claude's 9 of 10: smaller parks are as good as any other stop. */
const LONG_STAY_MIN_FAME = claudeSightScore(9);
/** Tagged as theme parks but no day out: a forest walk and an evening show. */
const NOT_A_LONG_STAY: ReadonlySet<string> = new Set([
  "osm:w370342656", // 榧子林
  "osm:w1268307618", // ภูเก็ตแฟนตาซี
]);

/**
 * Parks that get a day before the sights near the lodging do (#729): 香港海洋公園,
 * 5km from a hotel in 中環, lost its day to lesser sights next to the hotel.
 * By id, so parks elsewhere are planned as before.
 */
const OWN_DAY_FIRST: ReadonlySet<string> = new Set([
  "osm:r3676813", // 香港海洋公園
]);

/** Whether the trip should give this park a day ahead of other sights. */
export function getsDayFirst(placeId: string): boolean {
  return OWN_DAY_FIRST.has(placeId);
}

/** Whether a better known sight is beside the park: 花屋敷 by 淺草寺. */
export function isBesideBetterKnown(
  park: PlaceCandidate,
  places: readonly PlaceCandidate[],
): boolean {
  return places.some(
    (p) =>
      p.placeId !== park.placeId &&
      !p.types?.includes(THEME_PARK_TYPE) &&
      (p.fame ?? 0) >= BESIDE_PARK_MIN_FAME &&
      (p.fame ?? 0) > (park.fame ?? 0) &&
      haversineKm(p.lat, p.lng, park.lat, park.lng) * 1000 <= BESIDE_PARK_M,
  );
}

/**
 * The stay of a well-known park among `pool`; undefined for anything else.
 * Only OSM places carry a fame, so a Google trip is unaffected.
 */
export function parkStayMinutes(
  place: PlaceCandidate,
  pool: readonly PlaceCandidate[],
): number | undefined {
  return place.types?.includes(THEME_PARK_TYPE) &&
    (place.fame ?? 0) >= LONG_STAY_MIN_FAME &&
    !NOT_A_LONG_STAY.has(place.placeId) &&
    !isBesideBetterKnown(place, pool)
    ? PARK_STAY_MINUTES
    : undefined;
}
