import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import { fetchNearbyPlaceCandidates } from "@/lib/fetchCityRestaurants";
import type { MealPositions } from "@/lib/dayTimeline";
import type { DayFixedEvents } from "@/lib/fixedEvents";
import { NIGHT_DISTRICT_TYPE } from "@/lib/osm/placeTypes";
import { NIGHT_MARKET_TYPE } from "@/lib/osm/taiwanPlaceTypes";
import { osmFieldsOf } from "@/lib/placeStorage";
import type { PlaceSource } from "@/lib/placeSource";

// ADR-0035 (#518): a district or bar alley that is mainly an evening out
// (新宿ゴールデン街, marked by Claude in the place file) is never one of the
// day's stops (placeCandidatesToStopCandidates leaves it out). One a city
// stay gets is an evening after dinner instead, like an illumination
// (nightHighlightEvent).

/** After dinner (assignTimeSlots' dinner window opens at 18:00), before the last trains. */
export const NIGHT_DISTRICT_START_MINUTE = 20 * 60;
/** A walk round and a drink or two; the sightseeing stay of a district would run past 22:00. */
export const NIGHT_DISTRICT_MINUTES = 90;
/** Night districts are walkable from the city's middle, as its sights are. */
const NIGHT_DISTRICT_RADIUS_M = 10_000;
/** Enough to skip the ones already on the trip. */
const NIGHT_DISTRICT_FETCH = 5;

/**
 * The most popular night district around `center` not on the trip yet.
 * Only an OpenStreetMap source has them: Google has no such type, and is
 * not asked (it would bill a search for nothing). `noNightMarket`: the stay
 * has its night markets (domesticInterests.ts), and one can be mapped twice
 * (嘉義's 文化路).
 */
export async function findNightDistrict(
  center: { lat: number; lng: number },
  placeSource: PlaceSource,
  usedPlaceIds: ReadonlySet<string>,
  noNightMarket = false,
): Promise<PlaceCandidate | undefined> {
  if (placeSource.name !== "osm") return undefined;
  const found = await fetchNearbyPlaceCandidates(
    center,
    placeSource,
    [NIGHT_DISTRICT_TYPE],
    NIGHT_DISTRICT_RADIUS_M,
    NIGHT_DISTRICT_FETCH,
  );
  return found.find(
    (p) =>
      !usedPlaceIds.has(p.placeId) &&
      !(noNightMarket && p.types?.includes(NIGHT_MARKET_TYPE)),
  );
}

/**
 * Which of a stay's days gets the evening out: the last whose evening is
 * free, so it closes the stay. Not a day in `taken` (a night market dinner,
 * the night camping), nor one with an event running past `dayEndMinute`
 * (an illumination, a show, an early-evening soak): one evening a day.
 */
export function nightDistrictDayIndex(
  fixedByDay: readonly DayFixedEvents[],
  dayEndMinute: number,
  taken: ReadonlySet<number>,
): number | undefined {
  for (let i = fixedByDay.length - 1; i >= 0; i--) {
    if (taken.has(i)) continue;
    if (fixedByDay[i].some((e) => e.block.endMinute > dayEndMinute)) continue;
    return i;
  }
  return undefined;
}

/** The evening out as a fixed event; the place's own description when it has one. */
export function nightDistrictEvent(
  place: PlaceCandidate,
): DayFixedEvents[number] {
  return {
    block: {
      startMinute: NIGHT_DISTRICT_START_MINUTE,
      endMinute: NIGHT_DISTRICT_START_MINUTE + NIGHT_DISTRICT_MINUTES,
    },
    stop: {
      id: crypto.randomUUID(),
      placeId: place.placeId,
      name: place.name,
      description: "晚上才熱鬧的地方，晚餐後去逛逛",
      duration_minutes: NIGHT_DISTRICT_MINUTES,
      time_of_day: "evening",
      lat: place.lat,
      lng: place.lng,
      address: place.address,
      rating: place.rating ?? null,
      ...osmFieldsOf(place),
    },
  };
}

/**
 * The day's meals and meal positions with the evening out in: dinner just
 * before it (the timeline would put dinner last, after it, ADR-0010), and no
 * 小酌, which the evening out is. Unchanged when the stop isn't on the day.
 */
export function withEveningOut(
  stops: ReadonlyArray<Record<string, unknown>>,
  meals: Record<string, unknown>,
  placeId: string,
): { meals: Record<string, unknown>; mealPositions?: MealPositions } {
  const index = stops.findIndex((s) => s.placeId === placeId);
  if (index < 0) return { meals };
  const rest = { ...meals };
  delete rest.nightcap;
  return { meals: rest, mealPositions: { dinner: index } };
}
