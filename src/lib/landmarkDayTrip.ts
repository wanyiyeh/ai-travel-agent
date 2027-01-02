import {
  classicTripEvents,
  hoursLabel,
  ONLY_SIGHT_MINUTES,
  parkDay,
  SIGHT_MINUTES,
  SIGHT_RADIUS_KM,
  travelMinutes,
  WHOLE_DAY_FAME,
} from "@/lib/classicDayTrips";
import { inSameArea } from "@/lib/enclosedAreas";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import type { DayFixedEvents } from "@/lib/fixedEvents";
import { haversineKm } from "@/lib/geo";
import { isNotADaytimeSight } from "@/lib/indoorOutdoor";
import { NIGHT_DISTRICT_TYPE } from "@/lib/osm/placeTypes";
import { claudeSightScore } from "@/lib/osm/ranking";
import type { DayTripTravel } from "@/lib/passengerRail";
import type { PlaceSource } from "@/lib/placeSource";
import { isSamePlace } from "@/lib/samePlace";
import { crossesToTaiwanIsland, goesRoundBay } from "@/lib/seaCrossings";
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
/** Enough to reach past a town's used and closed top sights. */
const TOP_SIGHTS_SEARCHED = 20;

export type LandmarkDayTrip = {
  km: number;
  /** The road there goes a long way round a bay (ADR-0076). */
  detour?: boolean;
  /** The landmark first, then its companions, the best known first. */
  sights: PlaceCandidate[];
  /** How many of them, from the first, are the day's own: never left out for a park. */
  chosen?: number;
};

/**
 * The best covered top sight out of the city that `accept` takes (not in
 * another city of the route, in season, open that day) and that isn't a long
 * way round a bay (ADR-0076) or on an island off Taiwan (#787), and up to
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
    if (
      usedPlaceIds.has(landmark.placeId) ||
      goesRoundBay(center, landmark) ||
      crossesToTaiwanIsland(center, landmark) ||
      !(await accept(landmark))
    )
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
 * A classic day trip's town by its own top sights, when the names the model
 * gave for it aren't the place file's (寧平's 「Hang Mua」 is 舞洞 there,
 * ADR-0074): the best known of WHOLE_DAY_FAME and its companions. Undefined
 * without one or without companions, and for a Google trip, unasked: the
 * search would be billed, and its places have no fame.
 */
export async function findTownTopSights(
  townCenter: { lat: number; lng: number },
  placeSource: PlaceSource,
  usedPlaceIds: ReadonlySet<string>,
  apartKm: number,
  accept: (place: PlaceCandidate) => Promise<boolean>,
): Promise<PlaceCandidate[] | undefined> {
  if (!placeSource.landmarksOutOf) return undefined;
  const around =
    (await placeSource.nearby({
      coords: townCenter,
      types: ["tourist_attraction"],
      radiusM: SIGHT_RADIUS_KM * 1000,
      maxCount: TOP_SIGHTS_SEARCHED,
      detail: "basic",
      match: "any",
    })) ?? [];
  for (const top of around) {
    if (
      (top.fame ?? 0) < WHOLE_DAY_FAME ||
      usedPlaceIds.has(top.placeId) ||
      top.types?.includes(NIGHT_DISTRICT_TYPE) ||
      isNotADaytimeSight(top) ||
      !(await accept(top))
    )
      continue;
    const { sights } = await dayTripAround(
      [top],
      townCenter,
      placeSource,
      usedPlaceIds,
      apartKm,
      accept,
    );
    if (sights.length > 1) return sights;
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
    detour: placeSource.name === "osm" && goesRoundBay(center, landmark),
    sights,
    chosen: chosen.length,
  };
}

/**
 * The day's blocks: the sights in turn as on a classic day trip, or the whole
 * day at the landmark when nothing is around it. 「搭車」 without a car: these
 * are sights, not towns with a station (no train goes up 巴拿山). A theme park
 * among them gets its long stay (parkDay). A landmark by itself a long way
 * round a bay says how long the way is, and gets the time between.
 */
export function landmarkTripEvents(
  trip: LandmarkDayTrip,
  city: string,
  dayStartMinute: number,
  dayEndMinute: number,
  travel: DayTripTravel,
): DayFixedEvents {
  const [landmark] = trip.sights;
  const minutes = travelMinutes(trip.km, trip.detour);
  const minutesThere = dayEndMinute - dayStartMinute - minutes * 2;
  const park = parkDay(trip.sights, trip.chosen ?? 1, minutesThere);
  const alone = trip.sights.length === 1 && !park;
  if (alone && !trip.detour)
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
  const stays = alone
    ? [Math.max(SIGHT_MINUTES, Math.min(ONLY_SIGHT_MINUTES, minutesThere))]
    : park?.stays;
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
      ...(stays ? { stays } : {}),
    },
  );
}
