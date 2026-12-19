import { findNearestStation } from "@/lib/fetchCityRestaurants";
import { snapToGrid } from "@/lib/geo";
import { resolveDayCoords } from "@/lib/itineraryGen";
import { cityToIata } from "@/lib/iataCity";
import { getIataCoords } from "@/lib/airportIndex";
import {
  estimateLodgingCostPerNight,
  estimateLodgingCostRange,
} from "@/lib/priceLevelCost";
import { findDayIndex } from "@/lib/itineraryDays";
import {
  findSwapLodging,
  nearStationOrder,
  swapLodgingRulesOf,
} from "@/lib/swapLodging";
import { TripPreferencesSchema } from "@/lib/schemas";
import type { CandidateFailure } from "@/lib/mealCandidates";
import type { AccommodationCandidate } from "@/types/itinerary";
import type { PlaceSource } from "@/lib/placeSource";
import { osmFieldsOf } from "@/lib/placeStorage";

// The 換一家 picker's candidates for a day's lodging (swapLodging.ts). Used
// by the picker's route and by a chat change plan's auto-pick (#414). No
// database writes.

// Google's formattedAddress is typically "<street>, <district/city>, <region>
// <postal>, <country>" — the 2nd segment is the closest approximation of a
// short "area" label we can derive without another API call.
function deriveArea(address: string): string {
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts[1] ?? parts[0] ?? address;
}

// The 換一家 picker's search center is the day's own stops, which differ
// every day — snapped to a ~1km grid (geo.ts snapToGrid) so nearby days share
// one cached pool. A 2-3km radius barely changes when the center moves <=~550m.
const PICKER_SEARCH_GRID_DEG = 0.01;

export interface LodgingCandidatesInput {
  days: Record<string, unknown>[];
  dayId: string;
  config: unknown;
  placeSource: PlaceSource | undefined;
}

export type LodgingCandidates = {
  ok: true;
  candidates: AccommodationCandidate[];
  /** The list holds only stays that take dogs. */
  petFriendlyOnly: boolean;
};

/** The day's current lodging first (when it has a name), then the others. */
export async function findLodgingCandidates({
  days,
  dayId,
  config: rawConfig,
  placeSource,
}: LodgingCandidatesInput): Promise<LodgingCandidates | CandidateFailure> {
  const dayIndex = findDayIndex(days, dayId);

  if (dayIndex === -1) {
    return { ok: false, status: 404, error: "Day not found" };
  }

  const day = days[dayIndex];
  const currentAccommodation = day.accommodation as
    Record<string, unknown> | undefined;

  const config = rawConfig as {
    flightInfo?: { arrivalCity?: string };
    preferences?: unknown;
    currency?: string;
  };
  // The trip's form choices: budget, and the companions' and hot-spring lodging rules (swapLodging.ts).
  const preferences = TripPreferencesSchema.safeParse(config.preferences).data;
  const budget = preferences?.budget;
  const rules = swapLodgingRulesOf(preferences);

  if (!placeSource) {
    return { ok: false, status: 503, error: "住宿搜尋功能未設定" };
  }

  // Transit days sleep in transitTo that night, not around the day's own
  // stop (the departure-side transit stop) — search accommodation there.
  const transitTo =
    typeof day.transitTo === "string" ? day.transitTo : undefined;
  const transitToIata =
    day.isTransitDay && transitTo ? cityToIata(transitTo) : undefined;
  const coords =
    (transitToIata ? getIataCoords(transitToIata) : null) ??
    resolveDayCoords(days, day, config.flightInfo?.arrivalCity);

  if (!coords) {
    return {
      ok: false,
      status: 422,
      error: "無法定位這天的住宿搜尋範圍，請先為景點補上地點資料",
    };
  }

  // Pro fields only: lodging tiers by type and brand, not price (plan/form-preference-wiring.md 1.3, 1c-2).
  const hotels = await findSwapLodging(
    snapToGrid(coords, PICKER_SEARCH_GRID_DEG),
    placeSource,
    budget,
    rules,
  );

  const currentPlaceId =
    typeof currentAccommodation?.placeId === "string"
      ? currentAccommodation.placeId
      : undefined;
  const currentName =
    typeof currentAccommodation?.name === "string"
      ? currentAccommodation.name
      : undefined;
  const normalize = (s: string) => s.toLowerCase().trim();

  const filteredHotels = hotels.filter(
    (h) =>
      h.placeId !== currentPlaceId &&
      (!currentName || normalize(h.name) !== normalize(currentName)),
  );

  // One Nearby Search per candidate to find its closest station — kept to
  // the filtered list (not the raw `hotels`) so we don't spend calls on
  // entries that get dropped anyway.
  const nearestStations = await Promise.all(
    filteredHotels.map((h) =>
      findNearestStation({ lat: h.lat, lng: h.lng }, placeSource),
    ),
  );

  // Google's name as it comes (zh-TW where Google has one, else the local
  // script): rewriting it with the model is ruled out (ADR-0008).
  const found: AccommodationCandidate[] = filteredHotels.map((h, i) => {
    const estimatedCost = estimateLodgingCostPerNight(
      config.currency,
      h.priceLevel,
    );
    const costRange = estimateLodgingCostRange(config.currency, h.priceLevel);
    return {
      name: h.name,
      area: deriveArea(h.address),
      placeId: h.placeId,
      lat: h.lat,
      lng: h.lng,
      address: h.address,
      rating: h.rating ?? null,
      priceLevel: h.priceLevel ?? null,
      ...(estimatedCost !== undefined ? { estimated_cost: estimatedCost } : {}),
      ...(costRange !== undefined
        ? {
            estimated_cost_low: costRange[0],
            estimated_cost_high: costRange[1],
          }
        : {}),
      nearestStation: nearestStations[i],
      photoName: h.photoName ?? null,
      ...osmFieldsOf(h),
    };
  });
  const newCandidates = rules.solo ? nearStationOrder(found) : found;

  // Surface the day's existing accommodation as the first candidate so
  // picking it again (i.e. "keep what I had") costs nothing extra.
  const candidates: AccommodationCandidate[] = currentName
    ? [
        {
          name: currentName,
          area:
            typeof currentAccommodation?.area === "string"
              ? currentAccommodation.area
              : "",
          placeId: currentPlaceId,
          lat:
            typeof currentAccommodation?.lat === "number"
              ? currentAccommodation.lat
              : undefined,
          lng:
            typeof currentAccommodation?.lng === "number"
              ? currentAccommodation.lng
              : undefined,
          address:
            typeof currentAccommodation?.address === "string"
              ? currentAccommodation.address
              : undefined,
          rating:
            typeof currentAccommodation?.rating === "number"
              ? currentAccommodation.rating
              : null,
          estimated_cost:
            typeof currentAccommodation?.estimated_cost === "number"
              ? currentAccommodation.estimated_cost
              : undefined,
          estimated_cost_low:
            typeof currentAccommodation?.estimated_cost_low === "number"
              ? currentAccommodation.estimated_cost_low
              : undefined,
          estimated_cost_high:
            typeof currentAccommodation?.estimated_cost_high === "number"
              ? currentAccommodation.estimated_cost_high
              : undefined,
          photoName:
            typeof currentAccommodation?.photoName === "string"
              ? currentAccommodation.photoName
              : null,
          isCurrent: true,
        },
        ...newCandidates,
      ]
    : newCandidates;

  return { ok: true, candidates, petFriendlyOnly: rules.pets };
}
