import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";
import { haversineKm } from "@/lib/geo";
import { isOsmPlaceId } from "@/lib/placeStorage";
import type { MustSeePlace } from "@/lib/restructureItinerary";

/** An OpenStreetMap place as it's kept until it's planned: enough to make a stop of (ADR-0024). */
export function keptPlaceOf(p: PlaceCandidate): MustSeePlace {
  return {
    placeId: p.placeId,
    name: p.name,
    ...(p.originalName ? { originalName: p.originalName } : {}),
    lat: p.lat,
    lng: p.lng,
    address: p.address ?? "",
    types: p.types ?? [],
    ...(p.openingHours ? { openingHours: p.openingHours } : {}),
    ...(p.website ? { website: p.website } : {}),
    ...(p.placeDescription ? { placeDescription: p.placeDescription } : {}),
  };
}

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
    asked: true,
  });
  return (results ?? []).filter(
    (p) =>
      isOsmPlaceId(p.placeId) &&
      haversineKm(center.lat, center.lng, p.lat, p.lng) <= maxKm,
  );
}
