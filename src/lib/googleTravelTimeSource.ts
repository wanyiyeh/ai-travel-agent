// The Google Routes implementation of TravelTimeSource (placeSource.ts,
// ADR-0022). The API key and request format stay here; every call goes
// through googleFetch, so MOCK_PLACES swaps it for fake data.

import { googleFetch } from "@/lib/googleFetch";
import type { RouteEnd, RouteLeg, TravelTimeSource } from "@/lib/placeSource";
import type { TravelMode } from "@/lib/travelMode";

const TRAVEL_MODE: Record<TravelMode, string> = {
  driving: "DRIVE",
  walking: "WALK",
  transit: "TRANSIT",
  bicycling: "BICYCLE",
};

function toWaypoint(loc: RouteEnd) {
  return typeof loc === "string"
    ? { waypoint: { address: loc } }
    : { waypoint: { location: { latLng: { latitude: loc.lat, longitude: loc.lng } } } };
}

// Uses the Routes API (Compute Route Matrix) rather than the legacy Distance
// Matrix API, per Google's migration guidance — same per-element billing but
// with a 10k/month free tier and better volume discounts. Requires the
// "Routes API" to be enabled for the project behind GOOGLE_PLACES_API_KEY.
// Returns null when Google confirms there's no route (ROUTE_NOT_FOUND) and
// undefined for any error.
async function route(apiKey: string, origin: RouteEnd, destination: RouteEnd, mode: TravelMode): Promise<RouteLeg | null | undefined> {
  try {
    const res = await googleFetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        // Omitting routingPreference keeps DRIVE requests on TRAFFIC_UNAWARE
        // (Essentials pricing) instead of TRAFFIC_AWARE (Pro pricing).
        "X-Goog-FieldMask": "originIndex,destinationIndex,duration,distanceMeters,status,condition",
      },
      body: JSON.stringify({
        origins: [toWaypoint(origin)],
        destinations: [toWaypoint(destination)],
        travelMode: TRAVEL_MODE[mode],
      }),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as
      | { distanceMeters?: number; duration?: string; condition?: string; status?: { code?: number } }[]
      | { error: unknown };

    if (!Array.isArray(data)) return undefined;
    const element = data[0];
    if (!element || element.status?.code) return undefined;
    if (element.condition === "ROUTE_NOT_FOUND") return null;
    if (element.condition !== "ROUTE_EXISTS" || element.distanceMeters == null || !element.duration) {
      return undefined;
    }
    return { distanceMeters: element.distanceMeters, durationSeconds: parseInt(element.duration, 10) };
  } catch {
    return undefined;
  }
}

/** Google Routes behind TravelTimeSource, billed to this key. */
export function createGoogleTravelTimeSource(apiKey: string): TravelTimeSource {
  return { name: "google", route: (origin, destination, mode) => route(apiKey, origin, destination, mode) };
}
