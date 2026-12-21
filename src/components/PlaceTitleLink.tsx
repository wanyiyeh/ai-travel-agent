"use client";

import type { ReactNode } from "react";
import { usePlaceSource } from "@/components/PlaceSourceContext";
import { buildItemMapsUrl } from "@/lib/googleMapsUrl";

/**
 * On an OpenStreetMap trip (PlaceSourceContext), a place's name opens it on
 * Google Maps, searched by its original name around its coordinates (#479).
 * That replaces a details button: the facts worth reading sit under the name,
 * and Google Maps has the photos and reviews an OSM place doesn't. On a
 * Google trip the name stays plain text; 照片與詳情 (PlaceDetailsButton) is
 * the way in there.
 */
export function PlaceTitleLink({
  place,
  children,
}: {
  place?: {
    placeId?: string | null;
    name?: string;
    originalName?: string;
    lat?: number;
    lng?: number;
  };
  children?: ReactNode;
}) {
  const osm = usePlaceSource() === "osm";
  if (!osm || !place?.placeId) return <>{children}</>;
  return (
    <a
      href={buildItemMapsUrl({ ...place, placeId: place.placeId })}
      target="_blank"
      rel="noopener noreferrer"
      title="在 Google 地圖開啟"
      // A stop row is draggable; a click here shouldn't start a drag.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="underline-offset-2 hover:underline focus-visible:underline"
    >
      {children}
    </a>
  );
}
