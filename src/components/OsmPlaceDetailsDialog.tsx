"use client";

import ResponsiveDialog from "@/components/ResponsiveDialog";
import { OsmAttribution } from "@/components/PlaceAttribution";
import { buildItemMapsUrl } from "@/lib/googleMapsUrl";
import {
  cuisineLabel,
  openingHoursLines,
  safeWebsite,
} from "@/lib/osm/placeDetails";
import type { OsmPlaceFields } from "@/lib/placeStorage";

export type OsmDetailsPlace = OsmPlaceFields & {
  placeId: string;
  name?: string;
  lat?: number;
  lng?: number;
};

/**
 * An OpenStreetMap place's details (#479), from what the trip stored with
 * it: no request, nothing billed. Stands in for PlaceDetailsDialog, the
 * Google element, which an OSM place has no Google ID to load.
 */
export default function OsmPlaceDetailsDialog({
  place,
  onClose,
}: {
  place: OsmDetailsPlace;
  onClose: () => void;
}) {
  const website = safeWebsite(place.website);
  const hours = place.openingHours ? openingHoursLines(place.openingHours) : [];
  const showOriginal = place.originalName && place.originalName !== place.name;

  return (
    <ResponsiveDialog label="地點詳情" onClose={onClose}>
      <div className="space-y-4 p-6 text-sm text-foreground">
        <div>
          <h2 className="text-lg font-semibold">
            {place.name ?? place.originalName}
          </h2>
          {showOriginal && (
            <p className="text-muted-foreground">{place.originalName}</p>
          )}
        </div>
        <dl className="space-y-3">
          {place.cuisine && (
            <div>
              <dt className="text-xs text-muted-foreground">料理種類</dt>
              <dd>{cuisineLabel(place.cuisine)}</dd>
            </div>
          )}
          {hours.length > 0 && (
            <div>
              <dt className="text-xs text-muted-foreground">營業時間</dt>
              {hours.map((line) => (
                <dd key={line} className="tabular-nums">
                  {line}
                </dd>
              ))}
            </div>
          )}
          {website && (
            <div>
              <dt className="text-xs text-muted-foreground">網站</dt>
              <dd className="break-all">
                <a
                  href={website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-info underline underline-offset-2"
                >
                  {website}
                </a>
              </dd>
            </div>
          )}
        </dl>
        {!place.cuisine && hours.length === 0 && !website && (
          <p className="text-muted-foreground">
            OpenStreetMap 沒有這個地點的營業時間或網站。
          </p>
        )}
        <a
          href={buildItemMapsUrl(place)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-info underline underline-offset-2"
        >
          在 Google 地圖開啟
        </a>
        <OsmAttribution className="px-0 pb-0" />
      </div>
    </ResponsiveDialog>
  );
}
