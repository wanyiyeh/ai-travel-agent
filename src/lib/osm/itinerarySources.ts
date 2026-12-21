// PLAN-010 (#478, ADR-0025): the sources an edit of a saved trip uses. A
// Google trip gets none set, so its routes behave exactly as before; an
// OpenStreetMap trip searches its own countries' place files, whether or
// not OSM_PLACE_COUNTRIES still turns them on for new trips.

import { NextResponse } from "next/server";

import {
  enterTripSources,
  tripSourcesInRequest,
} from "@/lib/requestSourceContext";

import { countriesOf, osmTripSources } from "./osmTripSources";

/** What an edit route needs to know about the trip. */
export interface TripSourceOf {
  placeSource: string;
  config: unknown;
}

/** Shown when an OSM trip's place files can't be loaded right now. */
export const OSM_PLACES_UNAVAILABLE = "地點資料暫時無法載入，請稍後再試";

/**
 * For an OSM trip, loads its place files: the sources to enter, or a 503
 * response when they can't be loaded. A trip keeps one source throughout,
 * so an edit never falls back to Google. For a Google trip, nothing.
 */
export async function loadItinerarySources(
  itinerary: TripSourceOf,
): Promise<Parameters<typeof enterTripSources>[0] | NextResponse | undefined> {
  if (itinerary.placeSource !== "osm") return undefined;
  const flightInfo = (
    itinerary.config as {
      flightInfo?: { arrivalCity?: unknown; returnDepartureCity?: unknown };
    } | null
  )?.flightInfo;
  const countries = countriesOf([
    flightInfo?.arrivalCity,
    flightInfo?.returnDepartureCity,
  ]);
  const sources = countries ? await osmTripSources(countries) : undefined;
  return (
    sources ??
    NextResponse.json({ error: OSM_PLACES_UNAVAILABLE }, { status: 503 })
  );
}

/**
 * Why a change can't add these cities to an OpenStreetMap trip: only its
 * own countries' files are loaded, and a trip keeps one source throughout.
 */
export const OSM_NEW_CITY_LIMIT =
  "這份行程的地點來自 OpenStreetMap，目前只能加入行程原本所在國家的城市";

/** The new cities this request's OSM trip can't find; none for a Google trip. */
export async function citiesOutsideOsmTrip(
  names: readonly string[],
): Promise<string[]> {
  const place = tripSourcesInRequest()?.place;
  if (place?.name !== "osm") return [];
  const outside: string[] = [];
  for (const name of names) {
    if (!(await place.resolve(name, null, "locality"))) outside.push(name);
  }
  return outside;
}
