import { dateOfTripDay } from "@/lib/fixedEvents";
import { haversineKm } from "@/lib/geo";
import { isClosedOn } from "@/lib/osm/openingHours";
import { osmFieldsOf } from "@/lib/placeStorage";
import { typicalStopMinutes, type Pace } from "@/lib/scheduler/assignTimeSlots";
import { mapPlaceTypeToCategory } from "@/lib/scheduler/mapPlaceTypeToCategory";
import { isTransitStop, transitStopIndex } from "@/lib/transitStop";
import type { Day, Stop } from "@/types/itinerary";
import type { UnplacedWanted } from "@/lib/wantedPlaces";

// 還沒排進去 on the trip page (PLAN-017): the wanted places a trip was saved
// without, and putting one on a day afterwards. Pure and browser-safe; the
// list itself is made in wantedPlaces.ts when the trip is generated.

type FoundPlace = NonNullable<UnplacedWanted["place"]>;

/** Days within this much of the nearest one are as good; the emptiest wins. */
const SAME_DISTANCE_KM = 2;

const UNPLACED_REASONS: Record<UnplacedWanted["reason"], string> = {
  not_found: "找不到這個地點",
  not_a_sight: "這是餐廳或住宿，不是景點",
  off_route: "離這趟的城市太遠",
  closed: "這幾天都沒開",
  no_room: "行程排滿了，放不下",
};

/** Why it isn't on the trip, naming what was found when that isn't what was typed. */
export function unplacedReason({
  reason,
  matched,
}: Pick<UnplacedWanted, "reason" | "matched">): string {
  const text = UNPLACED_REASONS[reason];
  return matched ? `找到的是「${matched}」，${text}` : text;
}

/**
 * The list without the places that have since got onto the trip another way:
 * the chat, a restructure and a manual edit don't update it.
 */
export function stillUnplaced(
  list: readonly UnplacedWanted[],
  days: readonly Pick<Day, "stops">[],
): UnplacedWanted[] {
  const planned = new Set(
    days.flatMap((d) => d.stops.map((s) => s.placeId).filter(Boolean)),
  );
  return list.filter(({ place }) => !place || !planned.has(place.placeId));
}

/** Whether a stop can make way for a wanted place: not a ride, not booked. */
export function isReplaceableStop(stop: Stop, day: Day): boolean {
  return !!stop.id && !stop.fixedEvent && !isTransitStop(stop, day);
}

/** Whether a wanted place can go on the day: not one spent whole out of town. */
export function takesWantedPlace(day: Day): boolean {
  return !!day.id && !day.isLocked;
}

export function isClosedOnDay(
  place: FoundPlace,
  day: Day,
  departureDate: string | undefined,
): boolean {
  return (
    departureDate !== undefined &&
    isClosedOn(place.openingHours, dateOfTripDay(departureDate, day.day)) ===
      true
  );
}

function kmToDay(place: FoundPlace, day: Day): number {
  // A place added to a transit day comes after the ride.
  const around: { lat?: number; lng?: number }[] = [
    ...day.stops.slice(transitStopIndex(day.stops, day) + 1),
    ...(day.accommodation ? [day.accommodation] : []),
  ];
  return Math.min(
    ...around.map(({ lat, lng }) =>
      lat != null && lng != null
        ? haversineKm(place.lat, place.lng, lat, lng)
        : Infinity,
    ),
  );
}

/**
 * The day to offer first, so the traveler needn't work it out: one the place
 * is open on, near where that day already goes, with the fewest stops.
 */
export function suggestedDay(
  place: FoundPlace,
  days: readonly Day[],
  departureDate: string | undefined,
): Day | undefined {
  const usable = days.filter(takesWantedPlace);
  const open = usable.filter((d) => !isClosedOnDay(place, d, departureDate));
  const choices = (open.length ? open : usable).map((day) => ({
    day,
    km: kmToDay(place, day),
  }));
  const nearest = Math.min(...choices.map((c) => c.km));
  return choices
    .filter((c) => c.km <= nearest + SAME_DISTANCE_KM)
    .sort((a, b) => a.day.stops.length - b.day.stops.length)[0]?.day;
}

/** The stop a found place becomes, as long a visit as generation gives it. */
export function wantedStopOf(place: FoundPlace, pace: Pace): Stop {
  return {
    id: crypto.randomUUID(),
    name: place.name,
    description: "你想去的地方。",
    duration_minutes: typicalStopMinutes(
      mapPlaceTypeToCategory(place.types),
      pace,
    ),
    placeId: place.placeId,
    lat: place.lat,
    lng: place.lng,
    address: place.address,
    rating: null,
    ...osmFieldsOf(place),
  };
}
