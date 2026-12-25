import { onSearchIsland } from "@/lib/islandGroups";
import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";

// More places than a city centre has of one kind within a meal search's radius.
const FULL_POOL_SIZE = 5000;

/**
 * Every nearby place of these types, best known first, for a caller that
 * filters on something the ranking doesn't know (opening hours). OSM only,
 * where a search is free and has no result limit; empty on a Google trip,
 * which sends no request for it.
 */
export async function fetchFullOsmPool(
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
  types: string[],
  radiusM: number,
): Promise<PlaceCandidate[]> {
  if (placeSource.name !== "osm") return [];
  const found = await placeSource.nearby({
    coords,
    types,
    radiusM,
    maxCount: FULL_POOL_SIZE,
    detail: "basic",
    match: "any",
  });
  return onSearchIsland(coords, found ?? []);
}
