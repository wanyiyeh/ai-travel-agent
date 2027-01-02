import { haversineKm } from "@/lib/distanceMatrix";
import {
  isBudgetLodging,
  isLuxuryLodging,
  rankLodgingByBudget,
} from "@/lib/lodgingTiers";
import { onSearchIsland } from "@/lib/islandGroups";
import { CAFE_MEAL_TYPES } from "@/lib/cafeMealSlots";
import { NIGHTCAP_TYPES } from "@/lib/drinkPlaces";
import type { MealType } from "@/types/itinerary";
import { memoizeSuccessInRequest, peekRequestMemo } from "@/lib/requestMemo";
import type {
  PlaceCandidate,
  PlaceDetail,
  PlaceSource,
  TypeMatch,
} from "@/lib/placeSource";

// The candidate types live with the source interface (placeSource.ts); kept
// importable from here, where most callers already get them.
export type {
  PlaceCandidate,
  PlaceDetail,
  PriceRange,
  TypeMatch,
} from "@/lib/placeSource";
export { cleanPlaceName, PRICE_LEVEL_MAP } from "@/lib/googlePlaceSource";

export type BudgetLevel = "budget" | "moderate" | "luxury";

// Lunch/dinner still centre on `restaurant`, widened per budget so a
// "budget" trip also surfaces fast_food_restaurant and a "luxury" trip
// surfaces fine_dining_restaurant.
const MAIN_MEAL_TYPES_BY_BUDGET: Record<BudgetLevel, string[]> = {
  budget: ["restaurant", "fast_food_restaurant"],
  moderate: ["restaurant"],
  luxury: ["restaurant", "fine_dining_restaurant"],
};

function getMainMealTypes(budget?: BudgetLevel): string[] {
  return budget ? MAIN_MEAL_TYPES_BY_BUDGET[budget] : ["restaurant"];
}

/**
 * Place Types to search for a given meal slot — breakfast and snack share one
 * café search (CAFE_MEAL_TYPES, split locally by cafeMealSlots.ts), lunch/
 * dinner use the budget-aware main-meal types.
 */
export function getMealPlaceTypes(
  mealType: MealType,
  budget?: BudgetLevel,
): string[] {
  if (mealType === "breakfast" || mealType === "snack") return CAFE_MEAL_TYPES;
  if (mealType === "nightcap") return NIGHTCAP_TYPES;
  return getMainMealTypes(budget);
}

// Table A lodging subtypes (see docs/google-places-types.md), picked per budget
// so a "budget" trip surfaces hostels/guest houses instead of resort hotels.
// The tier itself (hostels only, no luxury brands, brand hotels only) comes
// from rankLodgingByBudget in fetchLodgingCandidates — these lists only
// decide what's in the pool. Moderate: B&Bs, guest houses, ~3-star and business
// hotels (Toyoko Inn-style chains are typed "hotel").
const LODGING_TYPES_BY_BUDGET: Record<BudgetLevel, string[]> = {
  // No generic "lodging": ranked by popularity, it filled all 20 Asakusa
  // results with chain hotels and left no hostel or guest house in the pool.
  budget: [
    "hostel",
    "guest_house",
    "bed_and_breakfast",
    "budget_japanese_inn",
    "motel",
  ],
  moderate: ["bed_and_breakfast", "guest_house", "hotel", "lodging"],
  luxury: ["resort_hotel", "hotel", "lodging"],
};

export function getLodgingTypes(budget?: BudgetLevel): string[] {
  return budget
    ? LODGING_TYPES_BY_BUDGET[budget]
    : ["hotel", "resort_hotel", "guest_house", "lodging"];
}

// ~11m precision — coarse enough that a stop's stored lat/lng always rounds
// the same way across requests, without collapsing genuinely distinct anchors.
function roundCoord(n: number): string {
  return n.toFixed(4);
}

// The trailing empty slot used to hold the request's priceLevels; it's kept
// empty (rather than dropped) so pools cached before the filter was removed
// still match. Basic pools add a ":pro" suffix since they lack the price
// fields a "price" caller would need.
function buildCandidatesCacheKey(
  coords: { lat: number; lng: number },
  types: string[],
  radius: number,
  maxCount: number,
  detail: PlaceDetail,
  match: TypeMatch = "any",
): string {
  const sortedTypes = [...types].sort().join(",");
  const base = `${roundCoord(coords.lat)},${roundCoord(coords.lng)}:${radius}:${maxCount}:${sortedTypes}:`;
  const tiered =
    detail === "basic"
      ? `${base}:pro`
      : detail === "kids"
        ? `${base}:kids`
        : detail === "pets"
          ? `${base}:pets`
          : base;
  return match === "primary" ? `${tiered}:primary` : tiered;
}

// Nearby Search bills per request, not per result, so every call fetches
// Google's max and slices locally. Callers asking for different counts
// (e.g. the departure day's few stops vs a sightseeing block's full pool)
// then share one cached pool per coords/types/radius instead of each
// paying for its own.
const NEARBY_FETCH_COUNT = 20;

/**
 * Nearby place search that keeps real geo data (placeId/lat/lng/address).
 * Used to build real, pickable candidate lists (e.g. day stop suggestions,
 * accommodation candidates). `detail` picks what is read about each place
 * and so the billing tier — "basic" unless the caller genuinely needs
 * rating/price data.
 */
export async function fetchNearbyPlaceCandidates(
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
  types: string[],
  radius: number,
  maxCount = 8,
  detail: PlaceDetail = "basic",
  match: TypeMatch = "any",
  options: {
    vegetarianLast?: boolean;
    extraTypes?: boolean;
    activities?: boolean;
  } = {},
): Promise<PlaceCandidate[]> {
  // Google ranks by itself, so there a pool is shared whoever asks.
  const isOsm = placeSource.name === "osm";
  const vegetarianLast = options.vegetarianLast === true && isOsm;
  const extraTypes = options.extraTypes === true && isOsm;
  const activities = options.activities === true && isOsm;
  const keyOf = (d: PlaceDetail) =>
    `nearby:${buildCandidatesCacheKey(coords, types, radius, NEARBY_FETCH_COUNT, d, match)}${vegetarianLast ? ":veglast" : ""}${extraTypes ? ":extra" : ""}${activities ? ":activities" : ""}`;
  // Repeats within the request share one pool (requestMemo.ts); nothing is
  // kept past it (ADR-0004).
  const key = keyOf(detail);
  // A "price" pool has every basic field too, so a basic caller can reuse
  // one this request already paid for.
  const pricePool =
    detail === "basic"
      ? peekRequestMemo<PlaceCandidate[]>(keyOf("price"))
      : undefined;
  // A failed "price" call rejects its memo entry; fall back to a basic search.
  const fromPricePool = pricePool
    ? await pricePool.catch(() => undefined)
    : undefined;
  const candidates =
    fromPricePool ??
    (await memoizeSuccessInRequest(key, () =>
      placeSource.nearby({
        coords,
        types,
        radiusM: radius,
        maxCount: NEARBY_FETCH_COUNT,
        detail,
        match,
        ...(vegetarianLast ? { vegetarianLast } : {}),
        ...(extraTypes ? { extraTypes } : {}),
        ...(activities ? { activities } : {}),
      }),
    )) ??
    [];
  // On 馬祖 or 澎湖, only the island the search is on (islandGroups.ts).
  return onSearchIsland(coords, candidates).slice(0, maxCount);
}

/**
 * Text Search returning a whole candidate list — placesTextSearch.ts only
 * ever keeps the single best match. For what Nearby Search can't express: a
 * place kind with no type ("luxury hotel"), or a price filter — unlike Nearby
 * Search, Text Search applies `priceLevels` server-side. Pro fields unless
 * `detail: "price"` (needed to read prices back). Cached for 30 days in
 * the same table as Nearby pools under a "text:" key.
 */
export async function searchTextCandidates(
  query: string,
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
  radius: number,
  includedType?: string,
  {
    detail = "basic",
    priceLevels,
    minRating,
    asked,
    sightsOnly,
  }: {
    detail?: PlaceDetail;
    priceLevels?: number[];
    minRating?: number;
    /** The traveler gave the name (TextQuery.asked). */
    asked?: true;
    /** Not a station or hotel named after one (TextQuery.sightsOnly). */
    sightsOnly?: true;
  } = {},
): Promise<PlaceCandidate[]> {
  const priceKey = priceLevels ? [...priceLevels].sort().join(",") : "";
  const ratingKey = minRating !== undefined ? `:r${minRating}` : "";
  const memoKey = `text:${query}@${roundCoord(coords.lat)},${roundCoord(coords.lng)}:${radius}:${includedType ?? ""}:${priceKey}:${detail}${ratingKey}${asked ? ":asked" : ""}${sightsOnly ? ":sights" : ""}`;
  const candidates =
    (await memoizeSuccessInRequest(memoKey, () =>
      placeSource.searchText({
        query,
        coords,
        radiusM: radius,
        type: includedType,
        detail,
        priceLevels,
        minRating,
        ...(asked ? { asked } : {}),
        ...(sightsOnly ? { sightsOnly } : {}),
      }),
    )) ?? [];
  return onSearchIsland(coords, candidates);
}

// Below this many budget-tier places, a budget search also brings in regular lodging.
const MIN_BUDGET_LODGING = 3;

// Expensive and very expensive (priceLevel 3 and 4).
const LUXURY_PRICE_LEVELS = [3, 4];

/**
 * Lunch/dinner candidates a luxury trip should see first. The regular
 * "restaurant" Nearby pool is ranked by popularity, so it's mostly ramen and
 * curry (an eval run of a luxury Tokyo trip had 0% of meals in the
 * NT$1,000–2,000 range); ranking can't surface places that aren't in it.
 * Text Search filters by price level server-side, and Enterprise fields bring
 * back the price range used for budget ranking. One call per city, only for
 * the luxury tier, plus one for fine dining by name.
 */
export async function fetchLuxuryRestaurants(
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
  radius: number,
  currency?: string,
): Promise<PlaceCandidate[]> {
  // The price filter alone brought 高雄's 王品 and 鼎王 (NT$400-1,200), none of
  // its fine dining, so a search for that comes first — in Chinese at home.
  // Sparser, so a little wider than the meal searches.
  const [fineDining, pricey] = await Promise.all([
    searchTextCandidates(
      currency === "TWD" ? "高級餐廳" : "fine dining",
      coords,
      placeSource,
      Math.max(radius, FINE_DINING_RADIUS_M),
      "restaurant",
      {
        detail: "price",
      },
    ),
    searchTextCandidates(
      "restaurant",
      coords,
      placeSource,
      radius,
      "restaurant",
      {
        detail: "price",
        priceLevels: LUXURY_PRICE_LEVELS,
      },
    ),
  ]);
  const seen = new Set<string>();
  return [...fineDining, ...pricey].filter(
    (p) => !seen.has(p.placeId) && seen.add(p.placeId),
  );
}

const FINE_DINING_RADIUS_M = 5000;

/**
 * Lodging candidates for a budget tier (plan/form-preference-wiring.md 1.3),
 * shared by itinerary generation and the 換一間 picker. One Pro-tier Nearby
 * search, narrowed to the budget tier locally (rankLodgingByBudget). Luxury only: if the pool has
 * no brand hotel or resort at all, adds a "luxury hotel" Text Search so a
 * city without the big chains still gets its high-end options.
 */
export async function fetchLodgingCandidates(
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
  budget: BudgetLevel | undefined,
  radius: number,
  maxCount: number,
): Promise<PlaceCandidate[]> {
  let pool = await fetchNearbyPlaceCandidates(
    coords,
    placeSource,
    getLodgingTypes(budget),
    radius,
    NEARBY_FETCH_COUNT,
  );
  // A small town may have too few budget places to choose from — then add
  // regular lodging after them rather than offering almost nothing.
  if (
    budget === "budget" &&
    pool.filter(isBudgetLodging).length < MIN_BUDGET_LODGING
  ) {
    const extra = await fetchNearbyPlaceCandidates(
      coords,
      placeSource,
      ["lodging"],
      radius,
      NEARBY_FETCH_COUNT,
    );
    const seen = new Set(pool.map((p) => p.placeId));
    pool = [...pool, ...extra.filter((p) => !seen.has(p.placeId))];
  }
  if (budget === "luxury" && !pool.some(isLuxuryLodging)) {
    const extra = await searchTextCandidates(
      "luxury hotel",
      coords,
      placeSource,
      radius,
      "lodging",
    );
    const seen = new Set(pool.map((p) => p.placeId));
    pool = [...extra.filter((p) => !seen.has(p.placeId)), ...pool];
  }
  return rankLodgingByBudget(pool, budget).slice(0, maxCount);
}

export interface NearestStation {
  name: string;
  distanceMeters: number;
}

// Typical walkable radius from a hotel to a station; beyond this, "nearest
// station" is more misleading than useful, so treat "none found" as no badge
// rather than surfacing a station that's actually far away.
const STATION_SEARCH_RADIUS_METERS = 1500;

/**
 * Nearest subway/train/light-rail station to a point, with straight-line
 * (haversine) distance — not a walking route, so no extra Routes API call.
 * Returns null if none found within STATION_SEARCH_RADIUS_METERS or on error.
 */
export async function findNearestStation(
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
): Promise<NearestStation | null> {
  // A station's name is Google content, so nothing is kept past the request.
  const station = await memoizeSuccessInRequest(
    `station:${roundCoord(coords.lat)},${roundCoord(coords.lng)}`,
    () => findNearestStationUncached(coords, placeSource),
  );
  return station ?? null;
}

async function findNearestStationUncached(
  coords: { lat: number; lng: number },
  source: PlaceSource,
): Promise<NearestStation | null | undefined> {
  const station = await source.nearestStation(
    coords,
    STATION_SEARCH_RADIUS_METERS,
  );
  if (!station) return station;
  return {
    name: station.name,
    distanceMeters: Math.round(
      haversineKm(coords.lat, coords.lng, station.lat, station.lng) * 1000,
    ),
  };
}
