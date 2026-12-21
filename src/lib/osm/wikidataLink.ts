// ADR-0030: whether a place's OSM `wikidata` tag names the place itself. A
// mapper sometimes links the organisation or the brand behind a place (an
// Aleph training centre tagged with Aum Shinrikyo, a Tully's branch with the
// chain), and that item's fame, Chinese label and description then land on
// the place. Organisations and brands have no coordinates, so an item counts
// only when one of its coordinates is near the place.

import { haversineKm } from "@/lib/geo";

/** A coordinate a Wikidata item gives, as [lat, lng]. */
export type WikidataCoord = readonly [number, number];

/**
 * Farthest an item's coordinate may be from the OSM place and still name it.
 * Large parks, mountains and lakes put their coordinate somewhere inside, so
 * this is generous; set from the measured distances (ADR-0030).
 */
export const WIKIDATA_MAX_DISTANCE_KM = 5;

/**
 * True when one of the item's coordinates is within WIKIDATA_MAX_DISTANCE_KM
 * of the place. No coordinates, or none near, means the tag names something
 * else, and the place is treated as having no wikidata.
 */
export function isWikidataOfPlace(
  place: { lat: number; lng: number },
  coords: readonly WikidataCoord[],
): boolean {
  return coords.some(
    ([lat, lng]) =>
      haversineKm(place.lat, place.lng, lat, lng) <= WIKIDATA_MAX_DISTANCE_KM,
  );
}

/** The distance to the item's nearest coordinate, or undefined without any. */
export function wikidataDistanceKm(
  place: { lat: number; lng: number },
  coords: readonly WikidataCoord[],
): number | undefined {
  if (coords.length === 0) return undefined;
  return Math.min(
    ...coords.map(([lat, lng]) => haversineKm(place.lat, place.lng, lat, lng)),
  );
}

/**
 * True when a place's translation is the Chinese label of the item its
 * `wikidata` tag wrongly named, so it was likely copied from that label and
 * is shown as the original name until translated again (ADR-0030). A place
 * can share its name with that item (東福寺, a namesake elsewhere or the same
 * temple without coordinates), so a translation the user confirmed is kept
 * (ADR-0032).
 */
export function copiesRejectedLabel(
  zh: string | undefined,
  labels: readonly string[],
  confirmedByUser: boolean,
): boolean {
  return !!zh && !confirmedByUser && labels.includes(zh);
}
