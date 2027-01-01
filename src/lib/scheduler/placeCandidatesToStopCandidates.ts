import type { StopCandidate } from "@/lib/scheduler/selectAndOrderStops";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import { mapPlaceTypeToCategory } from "@/lib/scheduler/mapPlaceTypeToCategory";
import { haversineKm } from "@/lib/geo";
import { NIGHT_DISTRICT_TYPE } from "@/lib/osm/placeTypes";
import { parkStayMinutes } from "@/lib/parkStay";

export type PlaceCandidateToStopCandidateResult = {
  candidates: StopCandidate[];
  /** Traces a candidate's id (its real placeId) back to the full PlaceCandidate — buildDaySkeleton's StopCandidate/ScheduledStop only carry id/lat/lng/type/rating, so callers need this to get name/address/photoName back for display. */
  candidateById: Map<string, PlaceCandidate>;
};

/**
 * Adapts fetchCityRestaurants.ts's fetchNearbyPlaceCandidates() output
 * (PlaceCandidate[] — real placeId/lat/lng, resolved via getCityCenter + a
 * coordinate rather than an IATA lookup, see plan/hybrid-rule-engine-scheduling.md
 * section 0.1 point 5) into buildDaySkeleton's StopCandidate[] input.
 *
 * Simpler than hintsToStopCandidates.ts: fetchNearbyPlaceCandidatesUncached
 * already filters out results missing a placeId, and lat/lng are non-optional
 * on PlaceCandidate, so there's no coordinate gap to guard against here. Uses
 * the real placeId as the StopCandidate id (rather than a synthesized one)
 * since it's already a stable, meaningful identifier a final Stop can reuse
 * directly. A place without a rating (Pro-tier search) gets a score from its
 * popularity rank instead — see popularityScore. Guards against a duplicate
 * placeId appearing twice in the input
 * (defensive — a single fetchNearbyPlaceCandidates call can't produce one,
 * but a caller combining multiple calls' results could).
 */
// Score range for popularity rank when a pool has no ratings: Google's most
// popular result scores like a 5.0 place, its least popular like the
// scheduler's neutral 3.5 (selectAndOrderStops DEFAULT_RATING).
const POPULARITY_TOP_SCORE = 5;
const POPULARITY_BOTTOM_SCORE = 3.5;

/**
 * Stand-in score from a candidate's position in a Pro-tier Nearby Search
 * result (rankPreference: POPULARITY, no rating field — plan/form-preference-
 * wiring.md 1c-2). Needed because the scheduler re-sorts candidates (e.g.
 * partitionCandidatesByDay sorts by distance between days), so with all
 * scores tied the original popularity order would be lost.
 */
export function popularityScore(index: number, total: number): number {
  if (total <= 1) return POPULARITY_TOP_SCORE;
  return (
    POPULARITY_TOP_SCORE -
    ((POPULARITY_TOP_SCORE - POPULARITY_BOTTOM_SCORE) * index) / (total - 1)
  );
}

// How far apart two parts of one sight can be. Measured on dev.db's cached
// pools: 淺草寺 雷門 is 407m from 淺草寺, 皇居東御苑 431m from 皇居; 嵐山竹林小徑
// (917m from 嵐山) is a walk of its own.
const RELATED_PLACE_MAX_KM = 0.5;

/**
 * Whether `b` looks like part of `a` or vice versa: one name begins with the
 * other, and they're close. Not merged into one stop, because the same test
 * also pairs 倫敦塔 with 倫敦塔橋 — two different sights, 298m apart — so they
 * only stay on the same day, back to back (partitionCandidatesByDay,
 * selectAndOrderStops). Otherwise each got its own half day on different days.
 */
export function isRelatedPlace(
  a: { name: string; lat: number; lng: number },
  b: { name: string; lat: number; lng: number },
): boolean {
  const an = a.name.trim().toLowerCase();
  const bn = b.name.trim().toLowerCase();
  if (!an || !bn || !(an.startsWith(bn) || bn.startsWith(an))) return false;
  return haversineKm(a.lat, a.lng, b.lat, b.lng) <= RELATED_PLACE_MAX_KM;
}

// How far a part can be from the sight it's part of: a torii 230m from its
// shrine, a waterfall's observatory 125m from it.
export const PART_OF_MAX_KM = 1;

// Google lists sights inside a park as within it (東大寺 in 奈良公園, 箕面大瀑布
// in its 國定公園), but a park doesn't stand in for what's in it.
const AREA_TYPES = new Set([
  "park",
  "national_park",
  "state_park",
  "city_park",
  "garden",
  "botanical_garden",
  "nature_preserve",
]);
// A place worth its own visit even inside another (a museum in a temple's grounds).
const DESTINATION_TYPES = new Set([
  "museum",
  "art_gallery",
  "art_museum",
  "zoo",
  "aquarium",
  "amusement_park",
  "theme_park",
]);

/**
 * Whether a visit to a place of `wholeTypes` covers one of `partTypes` inside
 * it: not when it is a park, or the part is a destination of its own.
 */
export function standsInForParts(
  wholeTypes: readonly string[] | undefined,
  partTypes: readonly string[] | undefined,
): boolean {
  return (
    !wholeTypes?.some((t) => AREA_TYPES.has(t)) &&
    !partTypes?.some((t) => DESTINATION_TYPES.has(t))
  );
}

/**
 * Whether `part` lies within `whole` (和平鳥居 within 箱根神社, 千本鳥居 within
 * 伏見稻荷大社), per Google's containingPlaces or the place file's partOf
 * (osm/partOf.ts), and so needs no stop of its own.
 * Not when `whole` is a park or `part` a destination of its own, and not
 * for a pair isRelatedPlace already keeps back to back (淺草寺 and 雷門).
 * Replaces the copy model's partOf: no place name reaches it (ADR-0008).
 */
export function isPartOf(part: PlaceCandidate, whole: PlaceCandidate): boolean {
  if (
    part.placeId === whole.placeId ||
    !part.containingPlaceIds?.includes(whole.placeId)
  )
    return false;
  if (!standsInForParts(whole.types, part.types)) return false;
  if (haversineKm(part.lat, part.lng, whole.lat, whole.lng) > PART_OF_MAX_KM)
    return false;
  return !isRelatedPlace(part, whole);
}

export function placeCandidatesToStopCandidates(
  places: PlaceCandidate[],
  // Places the traveler asked for: a stop even inside another sight.
  keepIds: ReadonlySet<string> = new Set(),
): PlaceCandidateToStopCandidateResult {
  const candidates: StopCandidate[] = [];
  const candidateById = new Map<string, PlaceCandidate>();
  // Google can list one sight as two places with the same name (Okinawa's
  // 沖繩戰跡國定公園 came back twice, ~200m apart, and filled a whole day),
  // so a repeated name counts as the same place: the first, more popular one stays.
  const seenNames = new Set<string>();
  // A part of another sight in the pool leaves its slot to a different
  // sight, rather than a second visit to the same one.
  const parts = new Set(
    places
      .filter(
        (p) =>
          !keepIds.has(p.placeId) &&
          places.some((w) => isPartOf(p, w) && !isPartOf(w, p)),
      )
      .map((p) => p.placeId),
  );

  places.forEach((place, index) => {
    const nameKey = place.name.trim().toLowerCase();
    if (
      // An evening-only place (新宿ゴールデン街) goes after dinner as a
      // fixed event (nightDistrictEvenings.ts, ADR-0035), never in the day.
      place.types?.includes(NIGHT_DISTRICT_TYPE) ||
      candidateById.has(place.placeId) ||
      seenNames.has(nameKey) ||
      parts.has(place.placeId)
    )
      return;
    seenNames.add(nameKey);

    // Joins the group of the first (most popular) related place already kept.
    const related = candidates.find((c) =>
      isRelatedPlace(candidateById.get(c.id)!, place),
    );
    if (related) related.groupId ??= related.id;

    // One the traveler asked for has a day of its own when there is one.
    const stayMinutes = keepIds.has(place.placeId)
      ? undefined
      : parkStayMinutes(place, places);

    candidates.push({
      id: place.placeId,
      lat: place.lat,
      lng: place.lng,
      // An OpenStreetMap sight has no rating but its fame on a like scale.
      rating:
        place.rating ?? place.fame ?? popularityScore(index, places.length),
      type: place.types ? mapPlaceTypeToCategory(place.types) : undefined,
      ...(related ? { groupId: related.groupId } : {}),
      ...(stayMinutes ? { stayMinutes } : {}),
    });
    candidateById.set(place.placeId, place);
  });

  return { candidates, candidateById };
}
