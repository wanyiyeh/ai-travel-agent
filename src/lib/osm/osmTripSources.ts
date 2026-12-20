// PLAN-010 (#477, ADR-0022): whether a new trip is made from OpenStreetMap,
// and the sources it is made with. Only for admins while it's tried out, and
// only when every city the trip flies to and from is in a country turned on
// in OSM_PLACE_COUNTRIES (for example "JP,KR"); otherwise the trip is
// Google's, exactly as before.

import { lookupAirport } from "@/lib/airportIndex";
import { estimateTravelTimeSource } from "@/lib/estimateTravelTimeSource";
import type { TripSources } from "@/lib/requestSourceContext";

import { placeDescriptionLookup } from "./descriptionStore";
import { createOsmPlaceSource } from "./osmPlaceSource";
import { loadPlaceFiles, type PlaceFileReader } from "./placeFileStore";

/** The countries turned on, upper case. */
function enabledCountries(raw = process.env.OSM_PLACE_COUNTRIES): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean),
  );
}

/**
 * The countries (lower case, as place files are named) of a trip that is
 * made from OSM, or undefined for a Google trip. `airports` are where it
 * arrives and where it flies home from; the home airport doesn't count.
 */
export function osmCountriesFor(
  airports: readonly string[],
  isAdmin: boolean,
): string[] | undefined {
  if (!isAdmin) return undefined;
  const enabled = enabledCountries();
  if (enabled.size === 0) return undefined;
  const countries = countriesOf(airports);
  if (!countries || countries.some((c) => !enabled.has(c.toUpperCase())))
    return undefined;
  return countries;
}

/** The countries (lower case) of these airports, or undefined when one has none. */
export function countriesOf(
  airports: readonly unknown[],
): string[] | undefined {
  const countries = airports.map((code) =>
    typeof code === "string" && code
      ? lookupAirport(code)?.country?.toLowerCase()
      : undefined,
  );
  if (countries.length === 0 || countries.some((c) => !c)) return undefined;
  return [...new Set(countries as string[])];
}

/**
 * The sources for an OSM trip in these countries, or undefined when their
 * place files can't be loaded: the trip is then made from Google instead
 * (logged by loadPlaceFiles), never half from each.
 */
export async function osmTripSources(
  countries: readonly string[],
  read?: PlaceFileReader,
): Promise<TripSources | undefined> {
  const files = await loadPlaceFiles(countries, read);
  if (!files) return undefined;
  return {
    place: createOsmPlaceSource(files, placeDescriptionLookup(files)),
    travel: estimateTravelTimeSource,
  };
}
