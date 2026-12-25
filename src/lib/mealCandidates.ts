import {
  fetchLuxuryRestaurants,
  fetchNearbyPlaceCandidates,
  getMealPlaceTypes,
  searchTextCandidates,
} from "@/lib/fetchCityRestaurants";
import {
  DRINKS,
  DRINK_MIN_RATING,
  barsFirst,
  interleave,
  selectDrinkPlaces,
  type DrinkKey,
} from "@/lib/drinkPlaces";
import { snapToGrid } from "@/lib/geo";
import { resolveDayCoords } from "@/lib/itineraryGen";
import { estimateSlotCost } from "@/lib/priceLevelCost";
import { isFoodPlace } from "@/lib/foodPlace";
import { fitsMealSlot } from "@/lib/cafeMealSlots";
import { dietRequiredTypes, excludeByDiet } from "@/lib/dietaryFilter";
import { TripPreferencesSchema } from "@/lib/schemas";
import { plannedLabel, plannedSlotsByPlace } from "@/lib/mealRepeats";
import { getTwdRates } from "@/lib/exchangeRate";
import {
  estimateFromPriceRange,
  isPriceFloor,
  rankMainMealsByBudget,
} from "@/lib/mealBudget";
import { findDayIndex } from "@/lib/itineraryDays";
import type { MealCandidate, MealType } from "@/types/itinerary";
import type { PlaceSource } from "@/lib/placeSource";
import { osmFieldsOf } from "@/lib/placeStorage";
import { matchWantedMeals } from "@/lib/osm/wantedMeals";

// The 換一家 picker's candidates for one meal slot, found with the same
// searches as generation (fetchCityRestaurants.ts). Used by the picker's
// route and by a chat change plan's auto-pick (#414). No database writes.

// How many fresh candidates the picker shows.
const PICKER_SIZE = 10;

// The 換一家 picker's search center is the day's own stops, which differ
// every day — snapped to a ~1km grid (geo.ts snapToGrid) so nearby days share
// one cached pool. A 2-3km radius barely changes when the center moves <=~550m.
const PICKER_SEARCH_GRID_DEG = 0.01;

// What an OpenStreetMap trip searches for a request (ADR-0048): every kind
// of place to eat around, in memory and free, then matched in code.
const WANTED_OSM_RADIUS_M = 3000;
const WANTED_OSM_POOL_SIZE = 5000;
const WANTED_OSM_TYPES = [
  "restaurant",
  "fast_food_restaurant",
  "cafe",
  "bakery",
  "ice_cream_shop",
  "bar",
  "pub",
  "japanese_izakaya_restaurant",
];

export type CandidateFailure = { ok: false; status: number; error: string };

export interface MealCandidatesInput {
  days: Record<string, unknown>[];
  dayId: string;
  mealType: MealType;
  config: unknown;
  /** The traveler's own words for what to eat, searched as text and listed first. */
  wanted?: string;
  placeSource: PlaceSource | undefined;
}

/** The slot's current meal first (when it has a name), then up to PICKER_SIZE others. */
export async function findMealCandidates({
  days,
  dayId,
  mealType,
  config: rawConfig,
  wanted,
  placeSource,
}: MealCandidatesInput): Promise<
  { ok: true; candidates: MealCandidate[] } | CandidateFailure
> {
  const dayIndex = findDayIndex(days, dayId);

  if (dayIndex === -1) {
    return { ok: false, status: 404, error: "Day not found" };
  }

  const day = days[dayIndex];
  const meals = day.meals as
    Record<string, Record<string, unknown>> | undefined;
  const currentMeal = meals?.[mealType];

  const config = rawConfig as {
    flightInfo?: { arrivalCity?: string };
    preferences?: { budget?: "budget" | "moderate" | "luxury" };
    currency?: string;
  };
  const budget = config.preferences?.budget;

  if (!placeSource) {
    return { ok: false, status: 503, error: "餐廳搜尋功能未設定" };
  }

  const coords = resolveDayCoords(days, day, config.flightInfo?.arrivalCity);

  if (!coords) {
    return {
      ok: false,
      status: 422,
      error: "無法定位這天的餐廳搜尋範圍，請先為景點補上地點資料",
    };
  }

  const types = getMealPlaceTypes(mealType, budget);
  // Only lunch/dinner needs price fields (budget ranking reads
  // priceRange); breakfast/snack/小酌 have no budget cap (plan/form-preference-wiring.md 1c-2).
  const isMainMeal = mealType === "lunch" || mealType === "dinner";
  const tier = isMainMeal ? "price" : "basic";

  // Form-chosen restrictions only — the free-text parse isn't stored with
  // the itinerary (plan/form-preference-wiring.md 1d).
  const diet =
    TripPreferencesSchema.shape.dietaryRestrictions.safeParse(
      (config.preferences as { dietaryRestrictions?: unknown } | undefined)
        ?.dietaryRestrictions,
    ).data ?? [];
  // Vegetarian/vegan/halal lunch & dinner: restaurants of exactly that type first.
  const dietTypes = isMainMeal ? dietRequiredTypes(diet) : [];
  const center = snapToGrid(coords, PICKER_SEARCH_GRID_DEG);

  // A coffee/tea traveler's snack: their drink places first, same search as
  // generation (drinkPlaces.ts), then ordinary cafés so the list isn't short.
  const drinks =
    TripPreferencesSchema.shape.drinks.safeParse(
      (config.preferences as { drinks?: unknown } | undefined)?.drinks,
    ).data ?? [];
  const snackDrinks =
    mealType === "snack"
      ? drinks.filter((d): d is DrinkKey => d !== "alcohol")
      : [];
  const searchDrink = async (drink: DrinkKey) =>
    selectDrinkPlaces(
      (
        await searchTextCandidates(
          DRINKS[drink].query,
          center,
          placeSource,
          2000,
          undefined,
          {
            minRating: DRINK_MIN_RATING,
          },
        )
      ).filter(isFoodPlace),
      drink,
    );

  // The parts of the request each matching OSM place isn't known to meet.
  const unmetRequest = new Map<string, string[]>();
  const searchWanted = async (request: string) => {
    if (placeSource.name !== "osm")
      return (
        await searchTextCandidates(request, center, placeSource, 2000)
      ).filter(isFoodPlace);
    const around = await placeSource.nearby({
      coords: center,
      types: WANTED_OSM_TYPES,
      radiusM: WANTED_OSM_RADIUS_M,
      maxCount: WANTED_OSM_POOL_SIZE,
      detail: "basic",
      match: "any",
    });
    const matches = matchWantedMeals(
      excludeByDiet(around ?? [], diet).filter((p) =>
        fitsMealSlot(p, mealType),
      ),
      request,
    ).slice(0, PICKER_SIZE);
    for (const m of matches) unmetRequest.set(m.place.placeId, m.unmet);
    return matches.map((m) => m.place);
  };

  // Pull the full cached pool (same cost as 10 — see NEARBY_FETCH_COUNT) so
  // dropping non-food places still leaves up to 10 to show.
  const [wantedPool, pool, dietPool, luxuryPool, ...drinkPools] =
    await Promise.all([
      wanted ? searchWanted(wanted) : Promise.resolve([]),
      // 小酌 matches on the main type only — see TypeMatch.
      fetchNearbyPlaceCandidates(
        center,
        placeSource,
        types,
        2000,
        20,
        tier,
        mealType === "nightcap" ? "primary" : "any",
      ),
      dietTypes.length > 0
        ? fetchNearbyPlaceCandidates(
            center,
            placeSource,
            dietTypes,
            2000,
            20,
            tier,
          )
        : Promise.resolve([]),
      // The popularity-ranked pool has few expensive places; see fetchLuxuryRestaurants.
      isMainMeal && budget === "luxury"
        ? fetchLuxuryRestaurants(center, placeSource, 2000)
        : Promise.resolve([]),
      ...snackDrinks.map(searchDrink),
    ]);
  const seen = new Set<string>();
  const merged = [
    ...wantedPool,
    ...interleave(drinkPools),
    ...dietPool,
    ...luxuryPool,
    ...pool,
  ].filter((p) => !seen.has(p.placeId) && seen.add(p.placeId));
  // Breakfast and snack share one café search; keep what suits this slot.
  const fitting = excludeByDiet(merged, diet).filter((p) =>
    fitsMealSlot(p, mealType),
  );
  // The traveler picks here, so izakaya just come after the bars.
  const foodPlaces = mealType === "nightcap" ? barsFirst(fitting) : fitting;
  // Lunch/dinner: in-budget restaurants first (plan/form-preference-wiring.md 1.3).
  const ranked =
    isMainMeal && budget
      ? rankMainMealsByBudget(
          foodPlaces,
          budget,
          config.currency,
          await getTwdRates(),
          PICKER_SIZE,
        )
      : foodPlaces;
  const places = ranked.slice(0, PICKER_SIZE);

  const currentPlaceId =
    typeof currentMeal?.placeId === "string" ? currentMeal.placeId : undefined;
  const currentName =
    typeof currentMeal?.name === "string" ? currentMeal.name : undefined;
  const normalize = (s: string) => s.toLowerCase().trim();

  const filteredPlaces = places.filter(
    (p) =>
      p.placeId !== currentPlaceId &&
      (!currentName || normalize(p.name) !== normalize(currentName)),
  );

  // Google's name as it comes (zh-TW where Google has one, else the local
  // script): rewriting it with the model is ruled out (ADR-0008).
  // Places already planned for another meal of this trip are labelled and
  // moved to the end, so swapping out a repeat doesn't just land on another.
  // Labelled rather than dropped: candidates can be scarce, and some
  // travelers do want to go back somewhere.
  const dayNumber = typeof day.day === "number" ? day.day : dayIndex + 1;
  const plannedElsewhere = plannedSlotsByPlace(days, {
    day: dayNumber,
    mealType,
  });
  const newCandidates: MealCandidate[] = filteredPlaces
    .map((p) => {
      const planned = plannedElsewhere.get(p.placeId);
      return {
        name: p.name,
        placeId: p.placeId,
        lat: p.lat,
        lng: p.lng,
        address: p.address,
        rating: p.rating ?? null,
        estimated_cost:
          estimateFromPriceRange(p.priceRange, config.currency) ??
          estimateSlotCost(config.currency, mealType, p.priceLevel),
        ...(isPriceFloor(p.priceRange, config.currency)
          ? { estimated_cost_from: true as const }
          : {}),
        photoName: p.photoName ?? null,
        ...osmFieldsOf(p),
        ...(planned ? { plannedElsewhere: plannedLabel(planned) } : {}),
        ...(unmetRequest.has(p.placeId)
          ? { unmetRequest: unmetRequest.get(p.placeId) }
          : {}),
      };
    })
    .sort(
      (a, b) =>
        Number(Boolean(a.plannedElsewhere)) -
        Number(Boolean(b.plannedElsewhere)),
    );

  // Surface the day's existing meal as the first candidate so picking it
  // again (i.e. "keep what I had") costs nothing extra.
  const candidates: MealCandidate[] = currentName
    ? [
        {
          name: currentName,
          description:
            typeof currentMeal?.description === "string"
              ? currentMeal.description
              : undefined,
          estimated_cost:
            typeof currentMeal?.estimated_cost === "number"
              ? currentMeal.estimated_cost
              : undefined,
          ...(currentMeal?.estimated_cost_from === true
            ? { estimated_cost_from: true as const }
            : {}),
          placeId: currentPlaceId,
          lat:
            typeof currentMeal?.lat === "number" ? currentMeal.lat : undefined,
          lng:
            typeof currentMeal?.lng === "number" ? currentMeal.lng : undefined,
          address:
            typeof currentMeal?.address === "string"
              ? currentMeal.address
              : undefined,
          rating:
            typeof currentMeal?.rating === "number" ? currentMeal.rating : null,
          photoName:
            typeof currentMeal?.photoName === "string"
              ? currentMeal.photoName
              : null,
          isCurrent: true,
        },
        ...newCandidates,
      ]
    : newCandidates;

  return { ok: true, candidates };
}
