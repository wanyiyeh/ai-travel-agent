// Shared builders for the Google Maps links scattered across the itinerary
// UI (stop cards, meal cards, accommodation cards, the map's route click
// handler) — previously three different URL shapes were hand-rolled per
// call site (one keyed off place names, one off lat/lng via a manually
// built URL, one off a raw place_id query string).

import { isOsmPlaceId } from "@/lib/placeStorage";

// Close enough that the searched name resolves to the place at that spot.
const OSM_PLACE_ZOOM = 17;

export function buildPlaceMapsUrl(placeId: string): string {
  return `https://www.google.com/maps/place/?q=place_id:${placeId}`;
}

/**
 * The 在 Google 地圖開啟 link for a stored place. An OpenStreetMap place has
 * no Google place ID, so Google Maps searches its local name around its
 * coordinates instead (#479); no API call either way.
 */
export function buildItemMapsUrl(item: {
  placeId: string;
  name?: string;
  originalName?: string;
  lat?: number;
  lng?: number;
}): string {
  if (!isOsmPlaceId(item.placeId)) return buildPlaceMapsUrl(item.placeId);
  const query = item.originalName ?? item.name ?? "";
  if (typeof item.lat === "number" && typeof item.lng === "number") {
    return buildNearbySearchUrl(query, item.lat, item.lng, OSM_PLACE_ZOOM);
  }
  return buildSearchMapsUrl(query);
}

export function buildSearchMapsUrl(query: string): string {
  return `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
}

/** A search centered on a point, e.g. supermarkets around the lodging — Google Maps does the looking, no API call. */
export function buildNearbySearchUrl(
  query: string,
  lat: number,
  lng: number,
  zoom = 16,
): string {
  return `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${lat},${lng},${zoom}z`;
}

/**
 * A driving-directions link through an ordered list of stops. Each point can
 * be a place name/address or a "lat,lng" string — Google Maps accepts both
 * in the same URL. `travelMode` is omitted by default (Google picks driving).
 */
export function buildDirectionsUrl(
  points: string[],
  travelMode?: "driving" | "walking" | "transit" | "bicycling",
): string {
  const [origin, ...rest] = points;
  const destination = rest.pop();
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  if (origin) url.searchParams.set("origin", origin);
  if (destination) url.searchParams.set("destination", destination);
  if (rest.length > 0) url.searchParams.set("waypoints", rest.join("|"));
  if (travelMode) url.searchParams.set("travelmode", travelMode);
  return url.toString();
}
