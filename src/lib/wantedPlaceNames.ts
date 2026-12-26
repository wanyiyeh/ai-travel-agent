import { MAX_WANTED_PLACES, WANTED_PLACE_MAX_LENGTH } from "@/lib/inputLimits";

/**
 * The places already added plus what was typed or pasted, split where people
 * separate a list. Repeats, and names over the limits, are dropped.
 */
export function addPlaceNames(places: string[], typed: string): string[] {
  const names = typed
    .split(/[\n\r\t、,，;；]/)
    .map((name) => name.trim())
    .filter((name) => name && name.length <= WANTED_PLACE_MAX_LENGTH);
  return [...new Set([...places, ...names])].slice(0, MAX_WANTED_PLACES);
}
