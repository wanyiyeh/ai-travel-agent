import {
  BETWEEN_SIGHTS_MINUTES,
  classicTripEvents,
  hoursLabel,
  SIGHT_MINUTES,
  travelMinutes,
} from "@/lib/classicDayTrips";
import { inSameArea } from "@/lib/enclosedAreas";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import type { DayFixedEvents } from "@/lib/fixedEvents";
import { haversineKm } from "@/lib/geo";
import { isNotADaytimeSight } from "@/lib/indoorOutdoor";
import { NIGHT_DISTRICT_TYPE } from "@/lib/osm/placeTypes";
import { claudeSightScore } from "@/lib/osm/ranking";
import { parkStayMinutes } from "@/lib/parkStay";
import type { DayTripTravel } from "@/lib/passengerRail";
import type { PlaceSource } from "@/lib/placeSource";
import { isSamePlace } from "@/lib/samePlace";
import { suburbTripEvent } from "@/lib/suburbTrips";

// ADR-0055 (#616): on OpenStreetMap trips the day out goes first to a top
// sight just out of the city (巴拿山 from 峴港), with one or two more around
// it. Only that source knows of them (PlaceSource.landmarksOutOf), so a
// Google trip's day out is unchanged.

const MAX_COMPANIONS = 2;
/**
 * The least famous a companion may be, Claude's 4 of 10 ("when it happens to
 * be near"): a 3 is hardly visited, and the landmark alone is a better day.
 */
const COMPANION_MIN_FAME = claudeSightScore(4);
/** Enough to still find two after leaving out the used, closed and too far apart. */
const COMPANIONS_SEARCHED = 20;

export type LandmarkDayTrip = {
  km: number;
  /** The landmark first, then its companions, the best known first. */
  sights: PlaceCandidate[];
  /** How many of them, from the first, are the day's own: never left out for a park. */
  chosen?: number;
};

/**
 * The best covered top sight out of the city that `accept` takes (not in
 * another city of the route, in season, open that day), and up to
 * MAX_COMPANIONS sights no two of which are more than `apartKm` apart.
 */
export async function findLandmarkDayTrip(
  center: { lat: number; lng: number },
  placeSource: PlaceSource,
  usedPlaceIds: ReadonlySet<string>,
  apartKm: number,
  accept: (place: PlaceCandidate) => Promise<boolean>,
): Promise<LandmarkDayTrip | undefined> {
  for (const landmark of (await placeSource.landmarksOutOf?.(center)) ?? []) {
    if (usedPlaceIds.has(landmark.placeId) || !(await accept(landmark)))
      continue;
    return dayTripAround(
      [landmark],
      center,
      placeSource,
      usedPlaceIds,
      apartKm,
      accept,
    );
  }
  return undefined;
}

/**
 * A day out to these sights, the first of them setting the way there, with
 * companions `accept` takes until there are MAX_COMPANIONS besides the first.
 */
export async function dayTripAround(
  chosen: readonly PlaceCandidate[],
  center: { lat: number; lng: number },
  placeSource: PlaceSource,
  usedPlaceIds: ReadonlySet<string>,
  apartKm: number,
  accept: (place: PlaceCandidate) => Promise<boolean>,
): Promise<LandmarkDayTrip> {
  const kmBetween = (a: PlaceCandidate, b: PlaceCandidate) =>
    haversineKm(a.lat, a.lng, b.lat, b.lng);
  const [landmark] = chosen;
  const sights = [...chosen];
  const around =
    sights.length > MAX_COMPANIONS
      ? []
      : ((await placeSource.nearby({
          coords: { lat: landmark.lat, lng: landmark.lng },
          types: ["tourist_attraction"],
          radiusM: apartKm * 1000,
          maxCount: COMPANIONS_SEARCHED,
          detail: "basic",
          match: "any",
        })) ?? []);
  for (const place of around) {
    if (sights.length > MAX_COMPANIONS) break;
    if (
      (place.fame ?? 0) >= COMPANION_MIN_FAME &&
      !usedPlaceIds.has(place.placeId) &&
      !place.types?.includes(NIGHT_DISTRICT_TYPE) &&
      !isNotADaytimeSight(place) &&
      sights.every(
        (s) =>
          s.placeId !== place.placeId &&
          !isSamePlace(s, place) &&
          inSameArea(s, place) &&
          kmBetween(s, place) <= apartKm,
      ) &&
      (await accept(place))
    )
      sights.push(place);
  }
  return {
    km: haversineKm(center.lat, center.lng, landmark.lat, landmark.lng),
    sights,
    chosen: chosen.length,
  };
}

/**
 * The day when a well-known theme park is among its sights (#708): the park's
 * long stay (parkStay.ts), lunch in it, and at most one sight more. That is
 * the landmark when the park is a companion (金橋 by 巴拿山), else the companion
 * nearest the park and not inside it, if the full stay still fits. Undefined
 * without a park, or when the day is too short for a longer stay than usual.
 */
function parkDay(
  { sights, chosen = 1 }: LandmarkDayTrip,
  minutesThere: number,
): { sights: PlaceCandidate[]; stays: number[] } | undefined {
  const park = sights.find((s) => parkStayMinutes(s, sights));
  const fullStay = park && parkStayMinutes(park, sights);
  if (!park || !fullStay) return undefined;
  const timeLeft = (others: number) =>
    minutesThere - others * (SIGHT_MINUTES + BETWEEN_SIGHTS_MINUTES);

  const kept = sights.filter((s, i) => i < chosen || s === park);
  if (kept.length === 1 && timeLeft(1) >= fullStay) {
    const kmToPark = (s: PlaceCandidate) =>
      haversineKm(park.lat, park.lng, s.lat, s.lng);
    const [beside] = sights
      .filter(
        (s) => s !== park && !s.containingPlaceIds?.includes(park.placeId),
      )
      .sort((a, b) => kmToPark(a) - kmToPark(b));
    if (beside) kept.push(beside);
  }
  const parkMinutes = Math.min(fullStay, timeLeft(kept.length - 1));
  if (parkMinutes <= SIGHT_MINUTES) return undefined;
  return {
    sights: kept,
    stays: kept.map((s) => (s === park ? parkMinutes : SIGHT_MINUTES)),
  };
}

/**
 * The day's blocks: the sights in turn as on a classic day trip, or the whole
 * day at the landmark when nothing is around it. 「搭車」 without a car: these
 * are sights, not towns with a station (no train goes up 巴拿山). A theme park
 * among them gets its long stay (parkDay).
 */
export function landmarkTripEvents(
  trip: LandmarkDayTrip,
  city: string,
  dayStartMinute: number,
  dayEndMinute: number,
  travel: DayTripTravel,
): DayFixedEvents {
  const [landmark] = trip.sights;
  const minutes = travelMinutes(trip.km);
  const park = parkDay(trip, dayEndMinute - dayStartMinute - minutes * 2);
  if (trip.sights.length === 1 && !park)
    return [
      suburbTripEvent(
        landmark,
        "land",
        "day",
        dayStartMinute,
        dayEndMinute,
        travel,
      ),
    ];
  const by = travel === "drive" ? "開車" : "搭車";
  return classicTripEvents(
    { town: landmark.name, km: trip.km, sights: park?.sights ?? trip.sights },
    city,
    dayStartMinute,
    dayEndMinute,
    travel,
    {
      minutes,
      out: `一日遊：從${city}${by}約 ${hoursLabel(minutes)}到${landmark.name}`,
      back: `傍晚${by}回${city}，約 ${hoursLabel(minutes)}`,
      ...(park ? { stays: park.stays } : {}),
    },
  );
}
