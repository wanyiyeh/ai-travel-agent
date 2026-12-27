import {
  fetchNearbyPlaceCandidates,
  getMealPlaceTypes,
  type BudgetLevel,
  type PlaceCandidate,
} from "@/lib/fetchCityRestaurants";
import { fitsMainMeal } from "@/lib/cafeMealSlots";
import { lunchIndexByRule, type TimeOfDay } from "@/lib/dayTimeline";
import { dietRequiredTypes, excludeByDiet } from "@/lib/dietaryFilter";
import { isFoodPlace } from "@/lib/foodPlace";
import { haversineKm } from "@/lib/geo";
import { childFriendlyFirst } from "@/lib/itineraryCityGen";
import {
  MEAL_MINUTE,
  pickMeals,
  specificFoodType,
} from "@/lib/mealLodgingPicks";
import { isOpenAt } from "@/lib/osm/openingHours";
import { requestPlaceSource } from "@/lib/requestSources";
import { forSoloTraveler } from "@/lib/soloTravel";

/** About a 20-minute walk from the sight. */
const LUNCH_RADIUS_M = 1500;
const LUNCH_MAX_COUNT = 20;

type Item = Record<string, unknown>;
type LatLng = { lat: number; lng: number };

export type LunchContext = {
  budget?: BudgetLevel;
  currency: string;
  dietaryRestrictions?: string[];
  kids?: boolean;
  solo?: boolean;
  /** YYYY-MM-DD: a place known to be closed for lunch that day is left out. */
  date?: string;
};

/** The place IDs of the meals on the trip so far, one entry per visit. */
export type TripMeals = string[];

export function addMeals(
  tripMeals: TripMeals,
  mealsByDay: Iterable<unknown>,
): void {
  for (const meals of mealsByDay) {
    if (!meals || typeof meals !== "object") continue;
    for (const meal of Object.values(meals)) {
      const placeId = placeIdOf(meal);
      if (placeId) tripMeals.push(placeId);
    }
  }
}

function placeIdOf(meal: unknown): string | undefined {
  const placeId = (meal as Item | null | undefined)?.placeId;
  return typeof placeId === "string" ? placeId : undefined;
}

/**
 * Where to look for a day's lunch, in order: the stop before it, the stop
 * after it, then the day's others by distance from those. Evening stops are
 * left out: nobody has lunch by tonight's concert.
 */
export function lunchSpots(stops: readonly Item[]): LatLng[] {
  const spots = stops.flatMap((stop, index) =>
    typeof stop.lat === "number" &&
    typeof stop.lng === "number" &&
    stop.time_of_day !== "evening"
      ? [{ lat: stop.lat, lng: stop.lng, index }]
      : [],
  );
  const lunchAt = lunchIndexByRule(
    stops,
    (stop) => stop.time_of_day as TimeOfDay | undefined,
  );
  const before = spots.findLast((s) => s.index < lunchAt);
  const after = spots.find((s) => s.index >= lunchAt);
  const beside = [before, after].filter((s) => s !== undefined);
  const km = (s: LatLng) =>
    Math.min(...beside.map((b) => haversineKm(b.lat, b.lng, s.lat, s.lng)));
  return [
    ...beside,
    ...spots.filter((s) => !beside.includes(s)).sort((a, b) => km(a) - km(b)),
  ].map(({ lat, lng }) => ({ lat, lng }));
}

/**
 * A day's meals with lunch by its sights (ADR-0051) instead of by the
 * lodging, where the stay's meals are picked. The day keeps the lunch it had
 * when no restaurant is near. Never a restaurant or a chain that's already in
 * `tripMeals`, which ends up with the day's final lunch; it must hold the
 * day's meals beforehand (addMeals). OSM trips only, where a search is free;
 * a Google trip sends no request for it. Never throws.
 */
export async function withLunchNearSights(
  stops: readonly Item[],
  meals: Item,
  context: LunchContext,
  tripMeals: TripMeals,
): Promise<Item> {
  if (requestPlaceSource()?.name !== "osm") return meals;
  // The day's own lunch is up for replacement, so it may be picked again,
  // and is free for another day when it isn't.
  const own = placeIdOf(meals.lunch);
  const ownAt = own === undefined ? -1 : tripMeals.indexOf(own);
  if (ownAt >= 0) tripMeals.splice(ownAt, 1);
  const lunch = await findLunch(
    lunchSpots(stops),
    placeIdOf(meals.dinner),
    context,
    tripMeals,
  ).catch(() => undefined);
  const placeId = placeIdOf(lunch) ?? own;
  if (placeId) tripMeals.push(placeId);
  return lunch ? { ...meals, lunch } : meals;
}

async function findLunch(
  spots: readonly LatLng[],
  dinnerId: string | undefined,
  context: LunchContext,
  tripMeals: TripMeals,
): Promise<Item | undefined> {
  const placeSource = requestPlaceSource();
  if (!placeSource || spots.length === 0) return undefined;
  const diet = context.dietaryRestrictions ?? [];
  const dietTypes = dietRequiredTypes(diet);

  const usedIds = new Set(tripMeals);
  const chainOf = (placeId: string) => placeSource.chainOf?.(placeId);
  const usedChains = new Set(tripMeals.map(chainOf));
  const usable = (p: PlaceCandidate) => {
    const chain = chainOf(p.placeId);
    return (
      isFoodPlace(p) &&
      fitsMainMeal(p) &&
      !usedIds.has(p.placeId) &&
      !(chain !== undefined && usedChains.has(chain)) &&
      !(
        context.date !== undefined &&
        isOpenAt(p.openingHours, context.date, MEAL_MINUTE.lunch) === false
      )
    );
  };
  // Dinner was picked to differ from the lunch this one replaces.
  const dinnerType = specificFoodType(
    dinnerId
      ? ((await placeSource.lookup(dinnerId).catch(() => null)) ?? undefined)
      : undefined,
  );

  for (const spot of spots) {
    const search = (types: string[]) =>
      fetchNearbyPlaceCandidates(
        spot,
        placeSource,
        types,
        LUNCH_RADIUS_M,
        LUNCH_MAX_COUNT,
        "basic",
        "any",
        { vegetarianLast: dietTypes.length === 0 },
      );
    // Places for the traveler's diet first, as for the stay's other meals.
    const found = [
      ...(dietTypes.length > 0 ? await search(dietTypes) : []),
      ...(await search(getMealPlaceTypes("lunch", context.budget))),
    ];
    const open = excludeByDiet(found, diet).filter(usable);
    const ranked = context.kids
      ? childFriendlyFirst(open)
      : context.solo
        ? forSoloTraveler(open)
        : open;
    const otherKind = dinnerType
      ? ranked.filter((p) => specificFoodType(p) !== dinnerType)
      : [];
    const main = otherKind.length > 0 ? otherKind : ranked;
    if (main.length === 0) continue;
    const [picked] = pickMeals(
      { breakfast: [], main, snack: [], lodging: [], nightcap: [] },
      1,
      context.currency,
    );
    return picked.lunch as Item | undefined;
  }
  return undefined;
}
