import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";
import { haversineKm } from "@/lib/geo";
import { isOsmPlaceId } from "@/lib/placeStorage";

/**
 * The places an OpenStreetMap trip's place file finds by a name a traveler
 * gave, within `maxKm` of `center`, best match first. Shared by the chat's
 * must-see places (ADR-0037) and the form's wanted places (ADR-0056).
 */
export async function findByNameNear(
  place: PlaceSource,
  name: string,
  center: { lat: number; lng: number },
  maxKm: number,
): Promise<PlaceCandidate[]> {
  const results = await place.searchText({
    query: name,
    coords: center,
    radiusM: maxKm * 1000,
    detail: "basic",
  });
  return (results ?? []).filter(
    (p) =>
      isOsmPlaceId(p.placeId) &&
      haversineKm(center.lat, center.lng, p.lat, p.lng) <= maxKm,
  );
}
