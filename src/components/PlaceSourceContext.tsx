"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PlaceSourceName } from "@/lib/placeStorage";

/**
 * Where the trip on screen got its places (`Itinerary.placeSource`, #479).
 * The page sets it once; the attribution, the details button and the map
 * read it, so an OpenStreetMap trip shows no Google logo or Google element
 * without every list in between passing it down. Google when unset: every
 * trip made before PLAN-010, and every screen outside a trip.
 */
const PlaceSourceContext = createContext<PlaceSourceName>("google");

export function PlaceSourceProvider({
  source,
  children,
}: {
  source: PlaceSourceName | null | undefined;
  children?: ReactNode;
}) {
  return (
    <PlaceSourceContext.Provider value={source === "osm" ? "osm" : "google"}>
      {children}
    </PlaceSourceContext.Provider>
  );
}

export function usePlaceSource(): PlaceSourceName {
  return useContext(PlaceSourceContext);
}
