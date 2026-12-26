// ADR-0055 (#616): the sights just outside a city that nearly every
// first-time visitor goes to (金橋 from 峴港). Too far out for the city's own
// days, too near for a classic day trip (classicDayTrips.ts).

import { haversineKm } from "@/lib/geo";

import type { PackagedPlace } from "./placeFile";
import type { Ranker } from "./placeSearch";
import { NIGHT_DISTRICT_TYPE, placeTypesOf } from "./placeTypes";
import { SHORTLIST_RADIUS_KM } from "./sightScores";

type LatLng = { lat: number; lng: number };

/** Nearer sights are in the reach of the city's own days. */
export const LANDMARK_MIN_KM = 15;
/** Only Claude's top score: at 9, most Japanese cities' day trips changed. */
export const LANDMARK_MIN_SCORE = 10;
/** A sight this close to another scored city belongs to that city's stay. */
export const SCORED_CITY_KM = 15;

/**
 * Sights between LANDMARK_MIN_KM and SHORTLIST_RADIUS_KM (as far as sights
 * are scored) from `center`, best covered by Wikipedia first. A sight in a
 * scored city nearer to it than `center` is left out: 橫濱's day out is not
 * 晴空塔, which classic day trips and a stay in 東京 cover.
 */
export function landmarksOutside(
  places: readonly PackagedPlace[],
  center: LatLng,
  scoredCityCenters: readonly LatLng[],
  rank: Ranker,
): PackagedPlace[] {
  const top = places.filter((p) => {
    // Claude's own score: one never scored can reach the same fame.
    if ((p.score ?? 0) < LANDMARK_MIN_SCORE || p.sameAs) return false;
    const types = placeTypesOf(p);
    if (
      !types.includes("tourist_attraction") ||
      types.includes(NIGHT_DISTRICT_TYPE)
    )
      return false;
    const km = haversineKm(center.lat, center.lng, p.lat, p.lng);
    if (km < LANDMARK_MIN_KM || km > SHORTLIST_RADIUS_KM) return false;
    return !scoredCityCenters.some((c) => {
      const cityKm = haversineKm(c.lat, c.lng, p.lat, p.lng);
      return cityKm <= SCORED_CITY_KM && cityKm < km;
    });
  });
  // rank drops entries for the same sight; it scores all of these the same.
  return rank(top, center).sort(
    (a, b) => (b.sitelinks ?? 0) - (a.sitelinks ?? 0),
  );
}
