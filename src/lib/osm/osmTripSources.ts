// PLAN-010 (#477, ADR-0022): whether a new trip is made from OpenStreetMap,
// and the sources it is made with. A trip is OSM's only when every city it
// flies to and from is in a country turned on; otherwise it is Google's,
// exactly as before. Countries in OSM_PUBLIC_COUNTRIES are on for everyone,
// guests included; OSM_PLACE_COUNTRIES adds countries only admins try out
// first (ADR-0040). Both take a list such as "JP,KR".

import { isDomesticPlace, placeFileCountryOf } from "@/lib/airportIndex";
import { estimateTravelTimeSource } from "@/lib/estimateTravelTimeSource";
import type { TripSources } from "@/lib/requestSourceContext";

import { placeDescriptionLookup } from "./descriptionStore";
import { createOsmPlaceSource } from "./osmPlaceSource";
import { loadPlaceFiles, type PlaceFileReader } from "./placeFileStore";

/** A comma-separated country list, upper case. */
function countryList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
}

/** The countries turned on for this user, upper case. */
function enabledCountries(isAdmin: boolean): Set<string> {
  return new Set([
    ...countryList(process.env.OSM_PUBLIC_COUNTRIES),
    ...(isAdmin ? countryList(process.env.OSM_PLACE_COUNTRIES) : []),
  ]);
}

/**
 * The countries (lower case, as place files are named) of a trip that is
 * made from OSM, or undefined for a Google trip. `airports` are where it
 * arrives and where it flies home from; the home airport doesn't count.
 * A domestic trip with a pet stays Google's: OSM hardly says which stays
 * and restaurants take dogs (PLAN-021). One abroad isn't affected.
 */
export function osmCountriesFor(
  airports: readonly string[],
  isAdmin: boolean,
  { pets }: { pets: boolean },
): string[] | undefined {
  if (pets && airports.some(isDomesticPlace)) return undefined;
  const enabled = enabledCountries(isAdmin);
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
      ? placeFileCountryOf(code)?.toLowerCase()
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
