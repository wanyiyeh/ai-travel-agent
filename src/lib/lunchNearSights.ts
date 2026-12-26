import {
  fetchNearbyPlaceCandidates,
  getMealPlaceTypes,
  type BudgetLevel,
  type PlaceCandidate,
} from "@/lib/fetchCityRestaurants";
import { fitsMainMeal } from "@/lib/cafeMealSlots";
import { dietRequiredTypes, excludeByDiet } from "@/lib/dietaryFilter";
import { isFoodPlace } from "@/lib/foodPlace";
import { childFriendlyFirst } from "@/lib/itineraryCityGen";
import { MEAL_MINUTE, pickMeals } from "@/lib/mealLodgingPicks";
import { isOpenAt } from "@/lib/osm/openingHours";
import { requestPlaceSource } from "@/lib/requestSources";
import { forSoloTraveler } from "@/lib/soloTravel";

/** About a 20-minute walk from the sight. */
const LUNCH_RADIUS_M = 1500;
const LUNCH_MAX_COUNT = 20;

export type LunchContext = {
  budget?: BudgetLevel;
  currency: string;
  dietaryRestrictions?: string[];
  kids?: boolean;
  solo?: boolean;
  /** YYYY-MM-DD: a place known to be closed for lunch that day is left out. */
  date?: string;
  /** Restaurants the stay already has. */
  usedPlaceIds: ReadonlySet<string>;
};

/**
 * Lunch by the day's sights (ADR-0049), for a day spent far from the lodging,
 * where the stay's meals are picked: around the first sight that has a
 * restaurant near it, in visiting order. Undefined when none has, and the
 * day keeps the lunch it had. OSM trips only, where a search is free; a
 * Google trip sends no request for it.
 */
export async function lunchNearSights(
  sights: readonly { lat: number; lng: number }[],
  context: LunchContext,
): Promise<Record<string, unknown> | undefined> {
  const placeSource = requestPlaceSource();
  if (placeSource?.name !== "osm") return undefined;
  const diet = context.dietaryRestrictions ?? [];
  const dietTypes = dietRequiredTypes(diet);

  const usable = (p: PlaceCandidate) =>
    isFoodPlace(p) &&
    fitsMainMeal(p) &&
    !context.usedPlaceIds.has(p.placeId) &&
    !(
      context.date !== undefined &&
      isOpenAt(p.openingHours, context.date, MEAL_MINUTE.lunch) === false
    );

  for (const { lat, lng } of sights) {
    const search = (types: string[]) =>
      fetchNearbyPlaceCandidates(
        { lat, lng },
        placeSource,
        types,
        LUNCH_RADIUS_M,
        LUNCH_MAX_COUNT,
      );
    // Places for the traveler's diet first, as for the stay's other meals.
    const found = [
      ...(dietTypes.length > 0 ? await search(dietTypes) : []),
      ...(await search(getMealPlaceTypes("lunch", context.budget))),
    ];
    const open = excludeByDiet(found, diet).filter(usable);
    const main = context.kids
      ? childFriendlyFirst(open)
      : context.solo
        ? forSoloTraveler(open)
        : open;
    if (main.length === 0) continue;
    const [meals] = pickMeals(
      { breakfast: [], main, snack: [], lodging: [], nightcap: [] },
      1,
      context.currency,
    );
    return meals.lunch as Record<string, unknown> | undefined;
  }
  return undefined;
}
