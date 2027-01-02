// ADR-0055 (#616): the top sights just out of a city, which neither the
// city's own days (they stay near the lodging) nor the classic day trips
// (MIN_CLASSIC_KM and further) reach: 金橋 and 巴拿山, 25 km out of 峴港.

import { haversineKm } from "@/lib/geo";
import { isNotADaytimeSight } from "@/lib/indoorOutdoor";
import { THEME_PARK_TYPE } from "@/lib/parkStay";

import type { PackagedPlace, PlaceFile } from "./placeFile";
import { displayNameOf } from "./placeSearch";
import { isFood, NIGHT_DISTRICT_TYPE, placeTypesOf } from "./placeTypes";
import { scoredCitiesIn } from "./sightScores";

type LatLng = { lat: number; lng: number };

/** Only what "nearly every first visit" includes, on Claude's 1-10 scale. */
const LANDMARK_SCORE = 10;
/** Also from where a place the traveler wants gets a day of its own (ADR-0056). */
export const LANDMARK_MIN_KM = 15;
/**
 * Top sights from here to LANDMARK_MIN_KM only come after every one further
 * out (#779): the city's own pool ends here, and nothing else reached 雪朗峰
 * from 因特拉肯. Compared on equal terms, 香港's day out went from 寶蓮禪寺 to
 * Disneyland.
 */
const NEAR_LANDMARK_MIN_KM = 10;
/** Scores reach no further from a city (sightScores.ts SHORTLIST_RADIUS_KM). */
const LANDMARK_MAX_KM = 40;
/**
 * A sight this near another scored city, and nearer to it than to this one,
 * is that city's: 橫濱's day out isn't 晴空塔.
 */
const OTHER_CITY_KM = 15;
/** A center this close to a scored city's is that city. */
const SAME_CITY_KM = 1;

/**
 * Finds the top sights LANDMARK_MIN_KM to LANDMARK_MAX_KM from a scored
 * city's center, the best covered first, then those from NEAR_LANDMARK_MIN_KM
 * that aren't theme parks; none for a city never scored. A park that near
 * would take a whole day of 東京 or 首爾 from travelers who never asked.
 */
export function createNearbyLandmarks(
  files: readonly PlaceFile[],
): (center: LatLng) => PackagedPlace[] {
  const cities = files.flatMap((f) =>
    scoredCitiesIn(f.country, f.cities).found.map(({ city }) => city),
  );
  const landmarks = files
    .flatMap((f) => f.places)
    .filter((p) => {
      if (p.score !== LANDMARK_SCORE || p.sameAs || isFood(p)) return false;
      const types = placeTypesOf(p);
      return (
        types.includes("tourist_attraction") &&
        !types.includes(NIGHT_DISTRICT_TYPE) &&
        !isNotADaytimeSight({ name: displayNameOf(p), types })
      );
    })
    .sort(
      (a, b) =>
        (b.sitelinks ?? 0) - (a.sitelinks ?? 0) || a.id.localeCompare(b.id),
    );

  return (center) => {
    const kmFrom = (at: LatLng, p: LatLng) =>
      haversineKm(at.lat, at.lng, p.lat, p.lng);
    if (!cities.some((c) => kmFrom(center, c) <= SAME_CITY_KM)) return [];
    const inReach = landmarks.filter((p) => {
      const km = kmFrom(center, p);
      return (
        km >= NEAR_LANDMARK_MIN_KM &&
        km <= LANDMARK_MAX_KM &&
        !cities.some((c) => {
          const otherKm = kmFrom(c, p);
          return otherKm <= OTHER_CITY_KM && otherKm < km;
        })
      );
    });
    const isFar = (p: PackagedPlace) => kmFrom(center, p) >= LANDMARK_MIN_KM;
    return [
      ...inReach.filter(isFar),
      ...inReach.filter(
        (p) => !isFar(p) && !placeTypesOf(p).includes(THEME_PARK_TYPE),
      ),
    ];
  };
}
