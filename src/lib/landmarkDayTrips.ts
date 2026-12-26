import { classicTripEvents, type ClassicDayTrip } from "@/lib/classicDayTrips";
import {
  fetchNearbyPlaceCandidates,
  type PlaceCandidate,
} from "@/lib/fetchCityRestaurants";
import type { DayFixedEvents } from "@/lib/fixedEvents";
import { haversineKm } from "@/lib/geo";
import { isNotADaytimeSight } from "@/lib/indoorOutdoor";
import { DAY_APART_KM } from "@/lib/itineraryCityGen";
import type { DayTripTravel } from "@/lib/passengerRail";
import type { PlaceSource } from "@/lib/placeSource";
import { suburbTripEvent } from "@/lib/suburbTrips";

// ADR-0055 (#616): on an OpenStreetMap trip, a stay's day out goes first to a
// must-see sight just out of town (osm/nearbyLandmarks.ts), with one or two
// more around it. A Google trip has no such scores and is not searched.

/** More sights around the landmark, at most. */
const MAX_COMPANIONS = 2;
/** Enough to skip those closed, out of season or already on the trip. */
const COMPANION_FETCH = 20;

/** The day's sights, the landmark first; `town` is the landmark's name. */
export type LandmarkDayTrip = ClassicDayTrip;

/**
 * The best known landmark outside the city that `accept` takes, and the
 * sights near it. `claim` marks a place as on the trip, false when it
 * already is: asked after every wait, as 重新規劃 builds its cities at the
 * same time and 旭川 and 富良野 share a landmark.
 */
export async function findLandmarkDayTrip(
  center: { lat: number; lng: number },
  placeSource: PlaceSource,
  accept: (place: PlaceCandidate) => Promise<boolean>,
  claim: (placeId: string) => boolean,
): Promise<LandmarkDayTrip | undefined> {
  const landmarks = (await placeSource.landmarksOutside?.(center)) ?? [];
  for (const landmark of landmarks) {
    if (!(await accept(landmark)) || !claim(landmark.placeId)) continue;
    const sights = [landmark];
    const around = await fetchNearbyPlaceCandidates(
      landmark,
      placeSource,
      ["tourist_attraction"],
      DAY_APART_KM * 1000,
      COMPANION_FETCH,
    ).catch(() => [] as PlaceCandidate[]);
    for (const place of around) {
      if (sights.length > MAX_COMPANIONS) break;
      if (
        isNotADaytimeSight(place) ||
        sights.some(
          (s) => haversineKm(s.lat, s.lng, place.lat, place.lng) > DAY_APART_KM,
        )
      )
        continue;
      if ((await accept(place)) && claim(place.placeId)) sights.push(place);
    }
    return {
      town: landmark.name,
      km: haversineKm(center.lat, center.lng, landmark.lat, landmark.lng),
      sights,
    };
  }
  return undefined;
}

/** The day's blocks: like a classic day trip, or one long visit when the landmark stands alone. */
export function landmarkTripEvents(
  trip: LandmarkDayTrip,
  city: string,
  dayStartMinute: number,
  dayEndMinute: number,
  travel: DayTripTravel,
): DayFixedEvents {
  return trip.sights.length === 1
    ? [
        suburbTripEvent(
          trip.sights[0],
          "land",
          "day",
          dayStartMinute,
          dayEndMinute,
          travel,
        ),
      ]
    : classicTripEvents(trip, city, dayStartMinute, dayEndMinute, travel);
}
