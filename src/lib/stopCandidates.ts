import { suggestFallbackText } from "@/lib/stopSuggestionFallback";
import { typicalStopMinutes } from "@/lib/scheduler/assignTimeSlots";
import { mapPlaceTypeToCategory } from "@/lib/scheduler/mapPlaceTypeToCategory";
import {
  fetchNearbyPlaceCandidates,
  type PlaceCandidate,
} from "@/lib/fetchCityRestaurants";
import {
  haversineKm,
  centroid,
  SUSPICIOUS_DISTANCE_KM as SUSPICIOUS_KM,
} from "@/lib/distanceMatrix";
import { snapToGrid } from "@/lib/geo";
import { findDayIndex } from "@/lib/itineraryDays";
import { llmModel } from "@/lib/llm";
import type { CandidateFailure } from "@/lib/mealCandidates";
import type { StopCandidate } from "@/types/itinerary";
import type { PlaceSource } from "@/lib/placeSource";
import { osmFieldsOf } from "@/lib/placeStorage";

// The stop pickers' candidates: more stops for a day, or another place for
// one stop (stopId). Google's nearby attractions when the day can be placed,
// else the model's text suggestions (isFallback). Used by the pickers' route
// and by a chat change plan's auto-pick (#414). No database writes.

export interface StopCandidatesInput {
  days: Record<string, unknown>[];
  dayId: string;
  /** The stop being replaced, for the single-stop 換一個 picker. */
  stopId?: string;
  /** More names to keep out of the list. */
  excludeNames?: string[];
  /** Words for the text fallback's prompt; the trip's title when unset. */
  context?: string;
  title: string;
  placeSource: PlaceSource | undefined;
  /** Ask the model for text suggestions when Google has none; off for the chat's auto-pick, which can't use them. */
  textFallback?: boolean;
}

export type StopCandidates = {
  ok: true;
  candidates: StopCandidate[];
  isFallback: boolean;
};

export async function findStopCandidates({
  days,
  dayId,
  stopId,
  excludeNames,
  context,
  title,
  placeSource,
  textFallback = true,
}: StopCandidatesInput): Promise<StopCandidates | CandidateFailure> {
  const dayIndex = findDayIndex(days, dayId);
  if (dayIndex === -1) {
    return { ok: false, status: 404, error: "Day not found" };
  }

  const day = days[dayIndex];
  const stops = (day.stops as Record<string, unknown>[]) ?? [];
  const currentNames = [
    ...stops.map((s) => String(s.name).toLowerCase().trim()),
    ...(excludeNames ?? []).map((n) => n.toLowerCase().trim()),
  ];
  const currentPlaceIds = new Set(stops.map((s) => s.placeId).filter(Boolean));
  const currentCoords = stops
    .filter(
      (s): s is Record<string, unknown> & { lat: number; lng: number } =>
        typeof s.lat === "number" && typeof s.lng === "number",
    )
    .map((s) => ({ lat: s.lat, lng: s.lng }));

  const model = llmModel();
  const tripContext = context ?? title;
  const dayTheme = typeof day.theme === "string" ? day.theme : "";

  // Anchor on the stop actually being replaced when we have one (the
  // single-stop "換一個" picker) so nearby search centers on, e.g., Raszyn
  // rather than wherever the day's first geocoded stop happens to be
  // (which could be a different city entirely on a multi-city day).
  const stopIndex = stopId ? stops.findIndex((s) => s.id === stopId) : -1;
  let anchor =
    (stopIndex >= 0 &&
    typeof stops[stopIndex].lat === "number" &&
    typeof stops[stopIndex].lng === "number"
      ? stops[stopIndex]
      : undefined) ||
    stops.find((s) => typeof s.lat === "number" && typeof s.lng === "number");

  // A transit day's later stops (per getCityHintForDay in itineraryDays.ts) are required to
  // sit in transitTo, a distinct town from the day's own waypointCity/hub —
  // e.g. a small satellite like Raszyn on a Warsaw->Kraków transit day. A wide
  // radius there lets a much larger, attraction-dense neighboring city (the
  // hub) dominate the popularity-ranked results instead of the satellite's own
  // (few) nearby places. Only the hub-city case wants the wide net (see below).
  const isSatelliteStop =
    Boolean(day.isTransitDay) &&
    stopIndex > 0 &&
    typeof day.transitTo === "string" &&
    day.transitTo.trim().length > 0;

  // This day has no geocoded stops of its own (e.g. a freshly-added empty day)
  // — borrow a coordinate from a sibling day tagged with the same waypointCity
  // so we can still search Google Places instead of falling straight to blind
  // AI text generation.
  if (!anchor && typeof day.waypointCity === "string" && day.waypointCity) {
    for (const sibling of days) {
      if (sibling.id === dayId || sibling.waypointCity !== day.waypointCity)
        continue;
      const siblingStops = (sibling.stops as Record<string, unknown>[]) ?? [];
      const found = siblingStops.find(
        (s) => typeof s.lat === "number" && typeof s.lng === "number",
      );
      if (found) {
        anchor = found;
        break;
      }
    }
  }

  let realCandidates: PlaceCandidate[] = [];

  if (placeSource && anchor) {
    const coords = { lat: anchor.lat as number, lng: anchor.lng as number };
    const types = ["tourist_attraction", "museum", "park", "amusement_park"];
    const MIN_PER_TYPE = 3;
    const POOL_SIZE = 16;
    // A conditional "widen only if too few nearby" doesn't help when a city
    // centre is dense — every type already clears the minimum within 5km, so
    // the widen step never fires and major outskirts landmarks (Ghibli Park /
    // Legoland Japan are 15-17km from central Nagoya) never get queried at
    // all. Search the full radius directly instead and let Google's own
    // rankPreference: POPULARITY put the well-known ones first.
    // A satellite stop (see isSatelliteStop above) keeps a much tighter radius
    // instead — its own town has too little pull against a nearby major hub's
    // popularity ranking at 20km, so the wide radius would just return the
    // hub city's attractions instead of anything actually near the satellite.
    const SEARCH_RADIUS_M = isSatelliteStop ? 6000 : 20000;

    // The Nearby Search cache is keyed on the exact search center (~11m
    // precision), so anchoring on each replaced stop's own coordinates made
    // every "換一個" on a different stop a fresh 4-call miss, even when the
    // 20km circles almost entirely overlap. Snap the hub-city search center
    // to a ~5km grid so stops in the same area share one cached pool (at
    // most ~3.9km off-center, small against a 20km radius). All filtering
    // below still uses the real anchor. A satellite stop keeps its exact
    // anchor — at 6km, a few km of drift would change what "near the
    // satellite" means.
    const NEARBY_SEARCH_GRID_DEG = 0.05;
    const searchCenter = isSatelliteStop
      ? coords
      : snapToGrid(coords, NEARBY_SEARCH_GRID_DEG);

    const isNew = (c: PlaceCandidate) =>
      !currentNames.includes(c.name.toLowerCase().trim()) &&
      !currentPlaceIds.has(c.placeId);

    // isNew only catches an exact name or placeId match — it misses the
    // same physical spot listed twice under different Google place IDs
    // (parks in particular: one pin for the garden, another for an
    // entrance/playground a couple hundred metres away). Reject anything
    // that sits right on top of a stop already on this day, regardless of
    // name/placeId.
    const DUPLICATE_LOCATION_KM = 0.3;
    const isNotDuplicateLocation = (c: PlaceCandidate) =>
      currentCoords.every(
        (s) => haversineKm(s.lat, s.lng, c.lat, c.lng) > DUPLICATE_LOCATION_KM,
      );

    // A satellite town's own attraction pool is thin enough that Google's
    // nearby search — even narrowed to SEARCH_RADIUS_M above — still pulls
    // in a much denser neighboring hub city when the two sit right next to
    // each other (e.g. Raszyn borders Warszawa directly). Matching the
    // candidate's address text against cityHint was tried first but throws
    // out genuinely local candidates in a neighboring village that shares
    // the satellite's postal area but not its name (e.g. Falenty, right
    // next to Raszyn) — observed data put every real Raszyn/Falenty-area
    // candidate within ~1.3km of the anchor stop and every Warszawa one
    // 2.5km+ out, so a tight radius around the anchor separates them
    // cleanly without depending on locality-name text at all.
    const SATELLITE_MAX_KM = 2;
    const isNearAnchor = (c: PlaceCandidate) =>
      !isSatelliteStop ||
      haversineKm(coords.lat, coords.lng, c.lat, c.lng) <= SATELLITE_MAX_KM;

    // Query each type separately and keep a guaranteed slice from every type —
    // a shared search + result cap lets dense types (tourist_attraction) crowd
    // out rare ones (amusement_park) before the rare one is ever considered.
    const seenIds = new Set<string>();
    const guaranteed: PlaceCandidate[] = [];
    const overflow: PlaceCandidate[] = [];

    for (const type of types) {
      // Keep Google's own rankPreference: POPULARITY order instead of
      // re-sorting by star rating — a famous landmark (e.g. 4.1★ Ghibli Park)
      // is what users actually expect here, and a pure rating sort lets
      // obscure-but-higher-rated micro venues (batting cages, kids' indoor
      // playgrounds) push it out of the guaranteed slice.
      const matches = (
        await fetchNearbyPlaceCandidates(
          searchCenter,
          placeSource,
          [type],
          SEARCH_RADIUS_M,
          20,
        )
      )
        .filter(isNew)
        .filter(isNotDuplicateLocation)
        .filter(isNearAnchor)
        .filter((c) => !seenIds.has(c.placeId));

      const kept = matches.slice(0, MIN_PER_TYPE);
      kept.forEach((c) => seenIds.add(c.placeId));
      guaranteed.push(...kept);
      overflow.push(...matches.slice(MIN_PER_TYPE));
    }

    // Fill any remaining pool slots (a type came up short of MIN_PER_TYPE)
    // with leftover candidates across all types, in their original
    // popularity order.
    const remainingSlots = Math.max(0, POOL_SIZE - guaranteed.length);
    const overflowSeen = new Set<string>();
    const extra: PlaceCandidate[] = [];
    for (const c of overflow) {
      if (extra.length >= remainingSlots) break;
      if (seenIds.has(c.placeId) || overflowSeen.has(c.placeId)) continue;
      overflowSeen.add(c.placeId);
      extra.push(c);
    }

    // Fetch a larger pool than a single display batch needs (a "換一批" click
    // pages through this pool client-side instead of re-querying Places/the LLM).
    realCandidates = [...guaranteed, ...extra];
  }

  if (realCandidates.length === 0) {
    if (!textFallback) return { ok: true, candidates: [], isFallback: true };
    const candidates = await suggestFallbackText(
      model,
      tripContext,
      dayTheme,
      currentNames,
    );
    return { ok: true, candidates, isFallback: true };
  }

  // No cache write here: the query would be Google's own name for the place,
  // and a business name may not be stored, even as a key (ADR-0004).

  const candidates: StopCandidate[] = realCandidates.map((c) => ({
    name: c.name,
    // No rating in the text: a description is kept with the stop, and a
    // Google rating may not be stored (ADR-0004). The picker shows it.
    description: "靠近您行程中的景點。",
    // The scheduler's own stay table, as for a generated day: no Google
    // name goes to the model for an estimate (ADR-0008).
    duration_minutes: typicalStopMinutes(
      mapPlaceTypeToCategory(c.types ?? []),
      "moderate",
    ),
    placeId: c.placeId,
    lat: c.lat,
    lng: c.lng,
    address: c.address,
    rating: c.rating ?? null,
    photoName: c.photoName ?? null,
    ...osmFieldsOf(c),
  }));

  const siblings = stops
    .filter((s) => typeof s.lat === "number" && typeof s.lng === "number")
    .map((s) => ({ lat: s.lat as number, lng: s.lng as number }));

  if (siblings.length >= 1) {
    const c = centroid(siblings);
    for (const cand of candidates) {
      if (typeof cand.lat === "number" && typeof cand.lng === "number") {
        const km = haversineKm(cand.lat, cand.lng, c.lat, c.lng);
        if (km > SUSPICIOUS_KM) {
          cand.suspicious = true;
          cand.suspiciousReason = `距同天其他景點約 ${Math.round(km)} km，地點可能不合適`;
        }
      }
    }
  }

  return { ok: true, candidates, isFallback: false };
}
