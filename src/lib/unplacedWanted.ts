import { osmFieldsOf } from "@/lib/placeStorage";
import { mapPlaceTypeToCategory } from "@/lib/scheduler/mapPlaceTypeToCategory";
import { typicalStopMinutes, type Pace } from "@/lib/scheduler/assignTimeSlots";
import type { UnplacedWanted } from "@/lib/wantedPlaces";

// What the trip page does with the places in 還沒排進去 (PLAN-017): which are
// still off the trip, and putting one on a day.

type Rec = Record<string, unknown>;

const stopsOf = (day: Rec) =>
  (Array.isArray(day.stops) ? day.stops : []) as Rec[];

/** The list as it was saved, whatever has been planned since. */
export function savedUnplaced(config: unknown): UnplacedWanted[] {
  const list = (config as { unplacedWanted?: unknown } | null)?.unplacedWanted;
  return Array.isArray(list) ? (list as UnplacedWanted[]) : [];
}

/**
 * The ones still off the trip: restructuring, the chat and the pickers can
 * put a place on a day without touching the saved list.
 */
export function stillUnplaced(
  unplaced: readonly UnplacedWanted[],
  days: readonly Rec[],
): UnplacedWanted[] {
  const planned = new Set(days.flatMap(stopsOf).map((s) => s.placeId));
  return unplaced.filter(({ place }) => !place || !planned.has(place.placeId));
}

/** The config with one name off the list; without the list once it's empty. */
export function withoutUnplaced(config: Rec, name: string): Rec {
  const rest = { ...config };
  delete rest.unplacedWanted;
  const left = savedUnplaced(config).filter((u) => u.name !== name);
  return left.length > 0 ? { ...rest, unplacedWanted: left } : rest;
}

function stopOf(place: NonNullable<UnplacedWanted["place"]>, pace: Pace): Rec {
  return {
    id: crypto.randomUUID(),
    name: place.name,
    description: "",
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

export type PlacedWanted =
  | {
      ok: true;
      stop: Rec;
      /** The stop it took the place of, for the trash. */
      replaced?: { stop: Rec; index: number };
    }
  | { ok: false; error: "stop_not_found" | "stop_is_fixed" };

/**
 * Puts the place on `day`: at its end, or where the stop `replaceStopId` was.
 * Changes `day` only when it works. A booked event and a ride between cities
 * aren't swapped for a sight.
 */
export function placeWanted(
  day: Rec,
  place: NonNullable<UnplacedWanted["place"]>,
  { replaceStopId, pace }: { replaceStopId?: string; pace: Pace },
): PlacedWanted {
  const stops = stopsOf(day);
  if (!replaceStopId) {
    const stop = { ...stopOf(place, pace), orderIndex: stops.length };
    day.stops = [...stops, stop];
    return { ok: true, stop };
  }
  const index = stops.findIndex((s) => s.id === replaceStopId);
  if (index < 0) return { ok: false, error: "stop_not_found" };
  const old = stops[index];
  if (old.fixedEvent || old.kind === "transit")
    return { ok: false, error: "stop_is_fixed" };
  const stop = {
    ...stopOf(place, pace),
    orderIndex: old.orderIndex ?? index,
  };
  day.stops = stops.map((s, i) => (i === index ? stop : s));
  return { ok: true, stop, replaced: { stop: old, index } };
}
