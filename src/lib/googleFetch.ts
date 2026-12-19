import { isMockPlaces, mockGoogleResponse } from "@/lib/mockPlaces";
import { budgetExhaustedResponse } from "@/lib/dailyBudget";
import { consumeDailyBudget } from "@/lib/sharedState";
import { recordGoogleCall } from "@/lib/usageMeter";
import { isOsmRequest } from "@/lib/requestSourceContext";

/** Thrown for a Google request while working on an OpenStreetMap trip. */
export class GoogleRequestInOsmTripError extends Error {
  constructor(url: string) {
    super(
      `No Google request may be sent for an OpenStreetMap trip: ${new URL(url).hostname}`,
    );
  }
}

// Every billable Google Places / Routes HTTP call goes through here, so
// MOCK_PLACES can swap in fake responses at one choke point (see
// lib/mockPlaces.ts), and the site-wide daily call budget (lib/dailyBudget.ts)
// is enforced in one place. Add any new Google API call site here too, or it
// will silently keep billing in mock mode and bypass the budget.
export async function googleFetch(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  // An OpenStreetMap trip sends nothing to Google (PLAN-010, ADR-0025): a
  // search that still reaches here fails instead of billing.
  if (isOsmRequest()) {
    const error = new GoogleRequestInOsmTripError(url);
    // Loud: callers swallow fetch errors, and this one means a code path
    // still asks Google for an OSM trip.
    console.error(`[osm] ${error.message}`);
    throw error;
  }
  if (isMockPlaces()) {
    // Still recorded, so dev:mock measures the calls a real run would make.
    recordGoogleCall(url, init);
    return mockGoogleResponse(url, init);
  }
  // A call refused by the budget never leaves the server, so it isn't recorded.
  if (!(await consumeDailyBudget("google")))
    return budgetExhaustedResponse("google");
  recordGoogleCall(url, init);
  return fetch(url, init);
}
