"use client";

import GoogleMapsAttribution from "@/components/GoogleMapsAttribution";
import { usePlaceSource } from "@/components/PlaceSourceContext";
import { cn } from "@/lib/utils";

export const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";

/**
 * "© OpenStreetMap contributors", linked to OSM's copyright page, as the
 * ODbL asks wherever OSM data is shown (#479, ADR-0020).
 */
export function OsmAttribution({ className }: { className?: string }) {
  return (
    <p
      translate="no"
      className={cn(
        "px-2.5 pt-2.5 pb-[5px] text-xs text-muted-foreground",
        className,
      )}
    >
      <a
        href={OSM_COPYRIGHT_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-foreground"
      >
        © OpenStreetMap contributors
      </a>
    </p>
  );
}

/**
 * The attribution for the places a list shows: Google's logo for a Google
 * trip (see GoogleMapsAttribution for where it's required), OSM's notice
 * for an OpenStreetMap one (PlaceSourceContext).
 */
export default function PlaceAttribution({
  className = "",
}: {
  className?: string;
}) {
  return usePlaceSource() === "osm" ? (
    <OsmAttribution className={className} />
  ) : (
    <GoogleMapsAttribution className={className} />
  );
}
