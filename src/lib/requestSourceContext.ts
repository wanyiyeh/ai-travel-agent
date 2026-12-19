// PLAN-010 (#477, ADR-0025): the place and travel-time sources of the trip a
// request is working on, set once where the trip's source is known
// (generation, an edit of an OpenStreetMap trip) and read wherever places are
// searched. A request that sets none uses Google, as before. Imports types
// only, so googleFetch.ts can read it without an import cycle.

import { AsyncLocalStorage } from "node:async_hooks";

import type { PlaceSource, TravelTimeSource } from "@/lib/placeSource";

export interface TripSources {
  place: PlaceSource;
  travel: TravelTimeSource;
}

const storage = new AsyncLocalStorage<TripSources>();

/** Runs `fn` with these sources for every place search inside it. */
export function runWithTripSources<T>(
  sources: TripSources,
  fn: () => Promise<T>,
): Promise<T> {
  return storage.run(sources, fn);
}

/** The sources set for this request, if any. */
export function tripSourcesInRequest(): TripSources | undefined {
  return storage.getStore();
}

/** Whether this request is working on an OpenStreetMap trip, which may send no Google request. */
export function isOsmRequest(): boolean {
  return storage.getStore()?.place.name === "osm";
}
