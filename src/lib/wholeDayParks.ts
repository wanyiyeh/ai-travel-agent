import type { DayFixedEvents } from "@/lib/fixedEvents";
import { claudeSightScore } from "@/lib/osm/ranking";
import type { DayTripTravel } from "@/lib/passengerRail";
import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";
import { suburbTripEvent } from "@/lib/suburbTrips";

// A theme park the traveler wants to go to takes the whole day (#651):
// 東京迪士尼樂園 was a 2.5-hour park stop with other sights after it. One
// beside a better known sight is part of a visit there (淺草花屋敷 by 淺草寺,
// 太宰府遊園地 by 太宰府天滿宮), so it stays a stop. The park's own fame
// doesn't tell them apart: 寶可夢樂園 關都 scores below 花屋敷.

const THEME_PARK_TYPE = "amusement_park";
/** How far from a park a sight is still beside it. */
const BESIDE_PARK_M = 700;
/** The least famous such a sight may be, Claude's 8 of 10. */
const BESIDE_PARK_MIN_FAME = claudeSightScore(8);
/** Enough to see the best known in a crowded district. */
const SIGHTS_SEARCHED = 50;

export async function isWholeDayPark(
  place: PlaceCandidate,
  placeSource: PlaceSource,
): Promise<boolean> {
  if (!place.types?.includes(THEME_PARK_TYPE)) return false;
  const around =
    (await placeSource.nearby({
      coords: { lat: place.lat, lng: place.lng },
      types: ["tourist_attraction"],
      radiusM: BESIDE_PARK_M,
      maxCount: SIGHTS_SEARCHED,
      detail: "basic",
      match: "any",
    })) ?? [];
  return !around.some(
    (p) =>
      p.placeId !== place.placeId &&
      !p.types?.includes(THEME_PARK_TYPE) &&
      (p.fame ?? 0) >= BESIDE_PARK_MIN_FAME &&
      (p.fame ?? 0) > (place.fame ?? 0),
  );
}

/** Of the day, for the way there and back. */
const TRAVEL_MINUTES = 60;

/** The park as the whole day's one stop. */
export function wholeDayParkEvents(
  park: PlaceCandidate,
  dayStartMinute: number,
  dayEndMinute: number,
  travel: DayTripTravel,
): DayFixedEvents {
  const event = suburbTripEvent(
    park,
    "land",
    "day",
    dayStartMinute,
    dayEndMinute,
    travel,
  );
  return [
    {
      ...event,
      stop: {
        ...event.stop,
        description: "整天待在樂園裡",
        duration_minutes: dayEndMinute - dayStartMinute - TRAVEL_MINUTES,
      },
    },
  ];
}
