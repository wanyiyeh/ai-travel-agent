"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { collectMapMarkers } from "@/lib/mapMarkers";
import type { Day } from "@/types/itinerary";

// MapLibre is downloaded when a map is first opened, never with the list.
// A failed download must not take the itinerary page down with it.
const OsmItineraryMap = dynamic(
  () =>
    import("@/components/itinerary/OsmItineraryMap")
      .then((module) => module.OsmItineraryMap)
      .catch(() => MapDownloadFailed),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-120 items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner /> 地圖載入中…
      </div>
    ),
  },
);

function MapDownloadFailed() {
  return (
    <Alert>
      <AlertTitle>地圖暫時無法載入</AlertTitle>
      <AlertDescription>
        請檢查網路後重新整理頁面，或切回列表查看行程。
      </AlertDescription>
    </Alert>
  );
}

/** Map mode of an OpenStreetMap trip (PLAN-015); a Google trip has ItineraryMap. */
export default function OsmTripMap({
  days,
  travelMode,
}: {
  /** Must keep its identity between renders: a new array zooms the map out again. */
  days: Day[];
  travelMode: "driving" | "transit";
}) {
  const markers = useMemo(() => collectMapMarkers(days), [days]);
  const mapDays = useMemo(
    () =>
      days.map(({ day, theme, mealPositions }) => ({
        day,
        theme,
        mealPositions,
      })),
    [days],
  );
  return (
    <OsmItineraryMap days={mapDays} markers={markers} travelMode={travelMode} />
  );
}
