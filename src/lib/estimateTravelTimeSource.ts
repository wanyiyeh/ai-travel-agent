// PLAN-010 (#477, ADR-0022): TravelTimeSource for OpenStreetMap trips, which
// send no Google request: legs estimated from straight-line distance. Transit
// uses the app's own estimate (transitEstimate.ts); the other modes a speed
// with a detour factor. The same numbers the quality gate passed with (#454).

import { haversineKm } from "@/lib/geo";
import type { RouteEnd, RouteLeg, TravelTimeSource } from "@/lib/placeSource";
import { estimateTransit } from "@/lib/transitEstimate";
import type { TravelMode } from "@/lib/travelMode";

/** Roads wind; straight-line distance understates the way. */
const ROAD_DETOUR_FACTOR = 1.3;
const SPEED_KMH: Record<Exclude<TravelMode, "transit">, number> = {
  walking: 4.5,
  bicycling: 12,
  driving: 25,
};
/** No leg is shorter than this, as no ride or walk is. */
const MIN_LEG_SECONDS = 60;

export function estimateLeg(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  mode: TravelMode,
): RouteLeg {
  const km = haversineKm(from.lat, from.lng, to.lat, to.lng);
  if (mode === "transit") return estimateTransit(km);
  const roadKm = km * ROAD_DETOUR_FACTOR;
  return {
    durationSeconds: Math.max(
      MIN_LEG_SECONDS,
      Math.round((roadKm / SPEED_KMH[mode]) * 3600),
    ),
    distanceMeters: Math.round(roadKm * 1000),
  };
}

export const estimateTravelTimeSource: TravelTimeSource = {
  name: "estimate",
  // An address can't be estimated without looking it up; undefined is a
  // failure, which callers already handle and don't remember.
  async route(origin: RouteEnd, destination: RouteEnd, mode: TravelMode) {
    if (typeof origin === "string" || typeof destination === "string")
      return undefined;
    return estimateLeg(origin, destination, mode);
  },
};
