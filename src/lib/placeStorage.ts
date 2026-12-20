/**
 * What may be stored of a place (ADR-0004): the Google Maps Platform terms
 * allow keeping a place ID, and coordinates for up to 30 days, but not a
 * place's name, address, rating, photos or other Google content. Everything
 * written into an itinerary, a candidate log or the trash goes through
 * stripGoogleFields() in src/lib/db.ts; what's shown is fetched again when
 * it's needed (PLAN-001 #201).
 *
 * Lists of what to keep, not what to drop: a field added later is left out
 * until it's added here, so new Google data can't slip into the database.
 *
 * OpenStreetMap places (PLAN-010, ADR-0024) carry an "osm:" place ID. OSM
 * data may be kept, so they keep their name, original name and coordinates
 * with no fetch time, and the 30-day purge leaves them alone.
 */

type Rec = Record<string, unknown>;

// How long coordinates may be kept (Service Specific Terms 14.3, 19.3).
// Lives here, with no database import, so scripts can share it.
export const COORDS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** Where a trip's places come from (`Itinerary.placeSource`). */
export type PlaceSourceName = "google" | "osm";

// An OSM place ID is this prefix and the OSM element ("n123", "w45", "r6"),
// so any stored item says by itself where it came from (ADR-0024).
export const OSM_PLACE_ID_PREFIX = "osm:";
const OSM_ELEMENT_ID = /^[nwr]\d+$/;

export function toOsmPlaceId(elementId: string): string {
  if (!OSM_ELEMENT_ID.test(elementId))
    throw new Error(`Not an OSM element ID: ${elementId}`);
  return OSM_PLACE_ID_PREFIX + elementId;
}

export function isOsmPlaceId(placeId: unknown): placeId is string {
  return (
    typeof placeId === "string" &&
    placeId.startsWith(OSM_PLACE_ID_PREFIX) &&
    OSM_ELEMENT_ID.test(placeId.slice(OSM_PLACE_ID_PREFIX.length))
  );
}

// Extra fields an OSM place keeps: the name as the place is signed locally,
// next to `name` (the Traditional Chinese one shown), and what its details
// card shows, as raw OSM tag values (#479).
export const OSM_FIELDS = [
  "originalName",
  "openingHours",
  "website",
  "cuisine",
] as const;

export type OsmPlaceFields = Partial<
  Record<(typeof OSM_FIELDS)[number], string>
>;

/**
 * The OSM-only fields of a place, to copy from a candidate onto the stop,
 * meal or lodging made from it. Empty for a Google place, which has none,
 * so every candidate-to-item copy can spread it unconditionally. A
 * candidate's packaged description (ADR-0026) becomes the item's
 * `description`, in place of a template line set before the spread; an
 * item has no `placeDescription`, so copying one item to another leaves an
 * edited description alone.
 */
export function osmFieldsOf(
  place: object,
): OsmPlaceFields & { description?: string } {
  const rec = place as Rec;
  if (!isOsmPlaceId(rec.placeId)) return {};
  const out: OsmPlaceFields & { description?: string } = {};
  for (const key of OSM_FIELDS) {
    const value = rec[key];
    if (typeof value === "string" && value) out[key] = value;
  }
  if (typeof rec.placeDescription === "string" && rec.placeDescription)
    out.description = rec.placeDescription;
  return out;
}

// Fields every kind of place item may keep: our own content, the place ID,
// and coordinates with when they were fetched (purged after 30 days,
// coordsPurge.ts, ADR-0006).
const COMMON_FIELDS = [
  "id",
  "placeId",
  "lat",
  "lng",
  "coordsFetchedAt",
  "description",
  "estimated_cost",
  "enrichFailure",
  "fixedEvent",
  "suspicious",
  "suspiciousReason",
  // Picked by a chat change plan, not the traveler: the page offers a swap (ADR-0016).
  "autoPicked",
] as const;

const STOP_FIELDS = new Set<string>([
  ...COMMON_FIELDS,
  "orderIndex",
  "duration_minutes",
  "time_of_day",
  "transport_from_prev",
  // The model's own neighbourhood guess, used to pin the search (itineraryGen.ts).
  "district",
  // A transit day's ride between cities (transitStop.ts).
  "kind",
]);

const MEAL_FIELDS = new Set<string>([...COMMON_FIELDS, "estimated_cost_from"]);

const ACCOMMODATION_FIELDS = new Set<string>([
  ...COMMON_FIELDS,
  "area",
  "reason",
  "estimated_cost_low",
  "estimated_cost_high",
  "noneFound",
]);

// Candidates shown in a picker and kept in a *CandidateLog.
const CANDIDATE_FIELDS = new Set<string>([
  ...STOP_FIELDS,
  ...MEAL_FIELDS,
  ...ACCOMMODATION_FIELDS,
  "isCurrent",
  "plannedElsewhere",
]);

/**
 * A place's name is Google's once it has a Google place ID; without one it's
 * the model's or the traveler's own words (a train ride, a stop they typed),
 * a 固定行程 is always the traveler's own, and an OSM place's may be kept.
 */
export function keepsName(item: Rec): boolean {
  return (
    typeof item.placeId !== "string" ||
    item.fixedEvent != null ||
    isOsmPlaceId(item.placeId)
  );
}

function strip(item: unknown, fields: Set<string>): unknown {
  if (!item || typeof item !== "object" || Array.isArray(item)) return item;
  const rec = item as Rec;
  const kept: Rec = {};
  for (const [key, value] of Object.entries(rec)) {
    if (fields.has(key)) kept[key] = value;
  }
  if (keepsName(rec) && "name" in rec) kept.name = rec.name;
  if (isOsmPlaceId(rec.placeId)) {
    for (const key of OSM_FIELDS) if (key in rec) kept[key] = rec[key];
    // OSM coordinates don't expire, so they carry no fetch time.
    delete kept.coordsFetchedAt;
    return kept;
  }
  stampCoords(kept);
  return kept;
}

function hasCoords(item: Rec): boolean {
  return typeof item.lat === "number" && typeof item.lng === "number";
}

/**
 * Coordinates without a fetch time were fetched in this request (a
 * generation, an enrich, a hydrated day), so they're stamped now; a stamp
 * already there is kept, so rewriting an old day doesn't make its
 * coordinates look new (ADR-0006).
 */
function stampCoords(item: Rec): void {
  if (!hasCoords(item)) delete item.coordsFetchedAt;
  else if (typeof item.coordsFetchedAt !== "string")
    item.coordsFetchedAt = new Date().toISOString();
}

export function stripStop(stop: unknown): unknown {
  return strip(stop, STOP_FIELDS);
}

export function stripMeal(meal: unknown): unknown {
  return strip(meal, MEAL_FIELDS);
}

export function stripAccommodation(accommodation: unknown): unknown {
  return strip(accommodation, ACCOMMODATION_FIELDS);
}

export function stripCandidates(candidates: unknown): unknown {
  return Array.isArray(candidates)
    ? candidates.map((c) => strip(c, CANDIDATE_FIELDS))
    : candidates;
}

/** One day: its own fields are ours, its stops, meals and lodging are stripped. */
export function stripDay(day: unknown): unknown {
  if (!day || typeof day !== "object" || Array.isArray(day)) return day;
  const rec = { ...(day as Rec) };
  if (Array.isArray(rec.stops)) rec.stops = rec.stops.map(stripStop);
  if (rec.meals && typeof rec.meals === "object") {
    rec.meals = Object.fromEntries(
      Object.entries(rec.meals as Rec).map(([slot, meal]) => [
        slot,
        stripMeal(meal),
      ]),
    );
  }
  if (rec.accommodation)
    rec.accommodation = stripAccommodation(rec.accommodation);
  // remove-waypoint keeps the days it replaced, so they can come back.
  if (Array.isArray(rec._originalAfter))
    rec._originalAfter = rec._originalAfter.map(stripDay);
  return rec;
}

export function stripDays(days: unknown): unknown {
  return Array.isArray(days) ? days.map(stripDay) : days;
}

/**
 * For a JSON column that may arrive as an object or as an already-stringified
 * value (`j()` in db.ts): strips it and hands back the same form it came in.
 */
export function stripJsonField(
  value: unknown,
  stripper: (parsed: unknown) => unknown,
): unknown {
  if (typeof value !== "string") return stripper(value);
  try {
    return JSON.stringify(stripper(JSON.parse(value)));
  } catch {
    return value;
  }
}
