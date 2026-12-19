import { memoizeSuccessInRequest } from "@/lib/requestMemo";
import { createGoogleTravelTimeSource } from "@/lib/googleTravelTimeSource";
import type { RouteEnd, TravelTimeSource } from "@/lib/placeSource";
import { haversineKm, centroid, SUSPICIOUS_DISTANCE_KM, MAX_PLAUSIBLE_DISTANCE_KM } from "@/lib/geo";
import { estimateTransit, isInJapan } from "@/lib/transitEstimate";

// Re-exported so existing server-side importers of this module don't need to
// change — but browser-facing code should import these from @/lib/geo
// directly, since this file also pulls in server-only Google calls.
export { haversineKm, centroid, SUSPICIOUS_DISTANCE_KM, MAX_PLAUSIBLE_DISTANCE_KM };

import type { TravelMode } from "@/lib/travelMode";
export { modePickerFor, pickModeForDistance, type TravelPrefs } from "@/lib/travelMode";

export interface DistanceResult {
  distanceText: string;
  distanceMeters: number;
  durationText: string;
  durationSeconds: number;
}

type Location = RouteEnd;

function formatDistanceText(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;
}

function formatDurationText(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} mins`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest > 0 ? `${hours} hour${hours > 1 ? "s" : ""} ${rest} mins` : `${hours} hour${hours > 1 ? "s" : ""}`;
}

// ~11m precision — coarse enough that the same real-world pair always rounds
// the same way across requests, without collapsing genuinely distinct points
// (matches roundCoord's precision in fetchCityRestaurants.ts).
function roundCoord(n: number): string {
  return n.toFixed(4);
}

function locationCacheKey(loc: Location): string {
  return typeof loc === "string" ? loc : `${roundCoord(loc.lat)},${roundCoord(loc.lng)}`;
}

// One Routes leg, shared within the request. Origin/destination order is
// preserved (not canonicalized) since duration can differ by direction.

export async function getDistance(
  origin: Location,
  destination: Location,
  mode: TravelMode = "driving"
): Promise<DistanceResult | null> {
  const cacheKey = `${locationCacheKey(origin)}->${locationCacheKey(destination)}:${mode}`;

  // Route durations and distances may not be cached (Service Specific Terms
  // 19.3, ADR-0004), so a leg is only shared within the request that asked
  // for it (requestMemo.ts).
  // An API error (undefined) isn't kept, even within the request, so a later
  // call retries; a confirmed "no route" (null) is.
  const travel = travelTimeSourceFromEnv();
  const leg = await memoizeSuccessInRequest(`route:${travel.name}:${cacheKey}`, () => travel.route(origin, destination, mode));
  if (!leg) return null;
  return {
    distanceText: formatDistanceText(leg.distanceMeters),
    distanceMeters: leg.distanceMeters,
    durationText: formatDurationText(leg.durationSeconds),
    durationSeconds: leg.durationSeconds,
  };
}

// Google Routes with GOOGLE_PLACES_API_KEY, as every caller used before the
// interface. A trip's own source replaces this when OSM trips need it (#477).
function travelTimeSourceFromEnv(): TravelTimeSource {
  return createGoogleTravelTimeSource(process.env.GOOGLE_PLACES_API_KEY!);
}

// Returns distance info for each consecutive pair of stops.
// Stops without coordinates are skipped (null returned for that pair).
// `mode` can be fixed, or a function of the haversine distance (km) between
// the pair, so callers can e.g. prefer walking for short hops and driving
// for long ones without querying every mode.
export async function getDistancesForStopPairs(
  stops: { id: string; lat?: number | null; lng?: number | null }[],
  mode: TravelMode | ((km: number) => TravelMode) = "driving"
): Promise<((DistanceResult & { mode: TravelMode; estimated?: boolean }) | null)[]> {
  const results = await Promise.all(
    stops.slice(1).map(async (stop, i) => {
      const prev = stops[i];
      if (!prev.lat || !prev.lng || !stop.lat || !stop.lng) return null;
      const km = haversineKm(prev.lat, prev.lng, stop.lat, stop.lng);
      const chosenMode = typeof mode === "function" ? mode(km) : mode;
      // Google has no transit routes in Japan (transitEstimate.ts) — estimate
      // instead of paying for a request that can only fail, then a taxi route.
      if (chosenMode === "transit" && isInJapan(prev.lat, prev.lng) && isInJapan(stop.lat, stop.lng)) {
        const { durationSeconds, distanceMeters } = estimateTransit(km);
        return {
          distanceText: formatDistanceText(distanceMeters),
          distanceMeters,
          durationText: formatDurationText(durationSeconds),
          durationSeconds,
          mode: "transit" as const,
          estimated: true,
        };
      }
      let result = await getDistance(
        { lat: prev.lat, lng: prev.lng },
        { lat: stop.lat, lng: stop.lng },
        chosenMode
      );
      // Not every place has transit coverage (e.g. small towns) — fall back
      // to driving rather than reporting no transport info at all.
      if (!result && chosenMode === "transit") {
        result = await getDistance(
          { lat: prev.lat, lng: prev.lng },
          { lat: stop.lat, lng: stop.lng },
          "driving"
        );
        return result ? { ...result, mode: "driving" as const } : null;
      }
      return result ? { ...result, mode: chosenMode } : null;
    })
  );
  return results;
}

const TRANSPORT_LABEL_ZH: Record<TravelMode, string> = {
  walking: "步行",
  transit: "搭乘大眾運輸",
  driving: "搭計程車",
  bicycling: "騎自行車",
};

function formatDurationZh(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} 分鐘`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest > 0 ? `${hours} 小時 ${rest} 分鐘` : `${hours} 小時`;
}


export function describeTransport(mode: TravelMode, durationSeconds: number, estimated = false, selfDrive = false): string {
  // A driving leg is a taxi for most travelers, but the rental car for a self-driver.
  const label = mode === "driving" && selfDrive ? "開車" : TRANSPORT_LABEL_ZH[mode];
  return `${label}約 ${formatDurationZh(durationSeconds)}${estimated ? "（估計）" : ""}`;
}

