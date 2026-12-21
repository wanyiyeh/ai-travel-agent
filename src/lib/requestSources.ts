// PLAN-010 (#477, ADR-0025): the place and travel-time sources a search
// should use: the trip's own (requestSourceContext.ts), else Google from
// GOOGLE_PLACES_API_KEY, which is what every caller built itself before.

import {
  createGooglePlaceSource,
  googlePlaceSourceFromEnv,
} from "@/lib/googlePlaceSource";
import { createGoogleTravelTimeSource } from "@/lib/googleTravelTimeSource";
import type { PlaceSource, TravelTimeSource } from "@/lib/placeSource";
import { tripSourcesInRequest } from "@/lib/requestSourceContext";

/** The trip's source, else Google; undefined when Google has no key (callers skip their searches then). */
export function requestPlaceSource(): PlaceSource | undefined {
  return tripSourcesInRequest()?.place ?? googlePlaceSourceFromEnv();
}

/**
 * The trip's source, else Google even without a key: for the generation
 * steps that never checked the key, whose searches then fail and come back
 * empty as before.
 */
export function requestPlaceSourceAssumingKey(): PlaceSource {
  return (
    tripSourcesInRequest()?.place ??
    createGooglePlaceSource(process.env.GOOGLE_PLACES_API_KEY!)
  );
}

/** The trip's travel-time source, else Google Routes. */
export function requestTravelTimeSource(): TravelTimeSource {
  return (
    tripSourcesInRequest()?.travel ??
    createGoogleTravelTimeSource(process.env.GOOGLE_PLACES_API_KEY!)
  );
}
