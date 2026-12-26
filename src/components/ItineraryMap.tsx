"use client";

import { useState, useEffect, useMemo } from "react";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  InfoWindow,
  useMap,
} from "@vis.gl/react-google-maps";
import MapDayPicker, { dayColor } from "@/components/MapDayPicker";
import type { Day, MealType } from "@/types/itinerary";
import { buildPlaceMapsUrl, buildDirectionsUrl } from "@/lib/googleMapsUrl";
import type { MealPositions } from "@/lib/dayTimeline";
import {
  buildDayRoutes,
  collectMapMarkers,
  type MapAccommodation,
  type MapMeal,
  type MapStop,
} from "@/lib/mapMarkers";

const MEAL_META: Record<MealType, { icon: string; label: string }> = {
  breakfast: { icon: "🌅", label: "早餐" },
  lunch: { icon: "☀️", label: "午餐" },
  snack: { icon: "🍰", label: "點心" },
  dinner: { icon: "🌙", label: "晚餐" },
  nightcap: { icon: "🍷", label: "小酌" },
};

interface ItineraryMapProps {
  itineraryId: string;
  days: Day[];
  context?: string;
  // Public example viewed by a non-owner: show what's already geocoded, but
  // don't call the enrich routes (they write to the itinerary and bill Google).
  readOnly?: boolean;
  /** Directions links' mode: driving for a self-driver (交通方式), else transit. */
  travelMode?: "driving" | "transit";
}

// --- Inner component: has access to map instance via useMap ---
function MapContent({
  visibleStops,
  visibleAccommodations,
  visibleMeals,
  selectedStop,
  selectedAccommodation,
  selectedMeal,
  onStopClick,
  onAccommodationClick,
  onMealClick,
  onCloseInfoWindow,
  travelMode,
  mealPositionsByDay,
}: {
  visibleStops: MapStop[];
  visibleAccommodations: MapAccommodation[];
  visibleMeals: MapMeal[];
  selectedStop: MapStop | null;
  selectedAccommodation: MapAccommodation | null;
  selectedMeal: MapMeal | null;
  onStopClick: (stop: MapStop) => void;
  onAccommodationClick: (acc: MapAccommodation) => void;
  onMealClick: (meal: MapMeal) => void;
  onCloseInfoWindow: () => void;
  travelMode: "driving" | "transit";
  /** Where the traveler dragged each day's meals, by day index (ADR-0010). */
  mealPositionsByDay: (MealPositions | undefined)[];
}) {
  const map = useMap();

  // Auto-fit bounds whenever visible stops, accommodations, or meals change
  useEffect(() => {
    const allPoints = [
      ...visibleStops.map((s) => ({ lat: s.lat, lng: s.lng })),
      ...visibleAccommodations.map((a) => ({ lat: a.lat, lng: a.lng })),
      ...visibleMeals.map((m) => ({ lat: m.lat, lng: m.lng })),
    ];
    if (!map || allPoints.length === 0) return;
    const bounds = new google.maps.LatLngBounds();
    allPoints.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, 60);
  }, [map, visibleStops, visibleAccommodations, visibleMeals]);

  // Draw polylines per day group, weaving meals in by time of day
  useEffect(() => {
    if (!map || visibleStops.length + visibleMeals.length < 2) return;

    const polylines = buildDayRoutes(
      visibleStops,
      visibleMeals,
      mealPositionsByDay,
    ).map(({ dayIndex, path }) => {
      const polyline = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor: dayColor(dayIndex),
        strokeOpacity: 0.75,
        strokeWeight: 3,
        map,
        clickable: true,
        icons: [
          {
            icon: {
              path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
              scale: 3,
              strokeColor: dayColor(dayIndex),
            },
            offset: "100%",
          },
        ],
      });

      // Click polyline → open Google Maps directions for this day's route
      polyline.addListener("click", () => {
        const url = buildDirectionsUrl(
          path.map((p) => `${p.lat},${p.lng}`),
          travelMode,
        );
        window.open(url, "_blank");
      });

      return polyline;
    });

    return () => {
      polylines.forEach((p) => p.setMap(null));
    };
  }, [map, visibleStops, visibleMeals, travelMode, mealPositionsByDay]);

  return (
    <>
      {visibleStops.map((stop) => (
        <AdvancedMarker
          key={stop.id}
          position={{ lat: stop.lat, lng: stop.lng }}
          onClick={() => onStopClick(stop)}
        >
          <div
            style={{
              background: dayColor(stop.dayIndex),
              color: "white",
              borderRadius: "50%",
              width: "28px",
              height: "28px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: "bold",
              fontSize: "12px",
              border: "2px solid white",
              boxShadow: "0 2px 6px rgba(0,0,0,0.35)",
              cursor: "pointer",
            }}
          >
            {stop.stopIndex + 1}
          </div>
        </AdvancedMarker>
      ))}

      {visibleAccommodations.map((acc) => (
        <AdvancedMarker
          key={`acc-${acc.dayId}`}
          position={{ lat: acc.lat, lng: acc.lng }}
          onClick={() => onAccommodationClick(acc)}
        >
          <div
            style={{
              background: "#6366f1",
              color: "white",
              borderRadius: "6px",
              width: "28px",
              height: "28px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "14px",
              border: "2px solid white",
              boxShadow: "0 2px 6px rgba(0,0,0,0.35)",
              cursor: "pointer",
            }}
          >
            🏨
          </div>
        </AdvancedMarker>
      ))}

      {visibleMeals.map((meal) => (
        <AdvancedMarker
          key={`meal-${meal.dayId}-${meal.mealType}`}
          position={{ lat: meal.lat, lng: meal.lng }}
          onClick={() => onMealClick(meal)}
        >
          <div
            style={{
              background: "#f59e0b",
              color: "white",
              borderRadius: "6px",
              width: "28px",
              height: "28px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "14px",
              border: "2px solid white",
              boxShadow: "0 2px 6px rgba(0,0,0,0.35)",
              cursor: "pointer",
            }}
          >
            {MEAL_META[meal.mealType].icon}
          </div>
        </AdvancedMarker>
      ))}

      {selectedStop && (
        <InfoWindow
          position={{ lat: selectedStop.lat, lng: selectedStop.lng }}
          onCloseClick={onCloseInfoWindow}
        >
          <div className="p-1 max-w-[220px] space-y-1">
            <div className="font-semibold text-zinc-900 text-sm">
              {selectedStop.name}
            </div>
            {selectedStop.address && (
              <div className="text-xs text-zinc-500">
                {selectedStop.address}
              </div>
            )}
            {selectedStop.rating != null && (
              <div className="text-xs text-amber-500">
                ★ {selectedStop.rating}
              </div>
            )}
            <div className="text-xs text-zinc-600">
              {selectedStop.description}
            </div>
          </div>
        </InfoWindow>
      )}

      {selectedAccommodation && (
        <InfoWindow
          position={{
            lat: selectedAccommodation.lat,
            lng: selectedAccommodation.lng,
          }}
          onCloseClick={onCloseInfoWindow}
        >
          <div className="p-1 max-w-[220px] space-y-1">
            <div className="font-semibold text-zinc-900 text-sm">
              🏨 {selectedAccommodation.name}
            </div>
            <div className="text-xs text-zinc-500">
              {selectedAccommodation.area}
            </div>
            {selectedAccommodation.address && (
              <div className="text-xs text-zinc-500">
                {selectedAccommodation.address}
              </div>
            )}
            {selectedAccommodation.rating != null && (
              <div className="text-xs text-amber-500">
                ★ {selectedAccommodation.rating}
              </div>
            )}
            {selectedAccommodation.placeId && (
              <a
                href={buildPlaceMapsUrl(selectedAccommodation.placeId)}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-xs text-indigo-600 font-medium hover:underline mt-1"
              >
                在地圖上查看 →
              </a>
            )}
          </div>
        </InfoWindow>
      )}

      {selectedMeal && (
        <InfoWindow
          position={{ lat: selectedMeal.lat, lng: selectedMeal.lng }}
          onCloseClick={onCloseInfoWindow}
        >
          <div className="p-1 max-w-[220px] space-y-1">
            <div className="font-semibold text-zinc-900 text-sm">
              {MEAL_META[selectedMeal.mealType].icon} {selectedMeal.name}
            </div>
            <div className="text-xs text-zinc-500">
              {MEAL_META[selectedMeal.mealType].label}
            </div>
            {selectedMeal.address && (
              <div className="text-xs text-zinc-500">
                {selectedMeal.address}
              </div>
            )}
            {selectedMeal.rating != null && (
              <div className="text-xs text-amber-500">
                ★ {selectedMeal.rating}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

// --- Main export ---
export default function ItineraryMap({
  itineraryId,
  days,
  context,
  readOnly = false,
  travelMode = "transit",
}: ItineraryMapProps) {
  const [mapStops, setMapStops] = useState<MapStop[]>([]);
  const [mapAccommodations, setMapAccommodations] = useState<
    MapAccommodation[]
  >([]);
  const [mapMeals, setMapMeals] = useState<MapMeal[]>([]);
  const [enriching, setEnriching] = useState(false);
  const [enrichProgress, setEnrichProgress] = useState(0);
  const [totalToEnrich, setTotalToEnrich] = useState(0);
  const [selectedStop, setSelectedStop] = useState<MapStop | null>(null);
  const [selectedAccommodation, setSelectedAccommodation] =
    useState<MapAccommodation | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<MapMeal | null>(null);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);
  // Stable across renders, so the route lines redraw only when a meal moves.
  const mealPositionsByDay = useMemo(
    () => days.map((d) => d.mealPositions),
    [days],
  );

  useEffect(() => {
    async function run() {
      const markers = collectMapMarkers(days);
      const needsEnrich = markers.unlocatedStops;
      setMapStops(markers.stops);
      setMapMeals(markers.meals);
      setMapAccommodations(markers.accommodations);

      if (readOnly) return;

      // Enrich accommodations that lack lat/lng
      const needsAccEnrich = days
        .map((day, dayIndex) => ({ day, dayIndex }))
        .filter(
          ({ day }) =>
            day.id &&
            day.accommodation &&
            !day.accommodation.lat &&
            !day.accommodation.noneFound,
        );

      for (const { day, dayIndex } of needsAccEnrich) {
        try {
          const res = await fetch(
            `/api/v1/days/${day.id}/accommodation/enrich`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ itineraryId }),
            },
          );
          if (res.ok) {
            const { accommodation: acc } = await res.json();
            if (acc.lat && acc.lng) {
              setMapAccommodations((prev) => {
                if (prev.some((a) => a.dayId === day.id)) return prev;
                return [
                  ...prev,
                  {
                    dayId: day.id!,
                    name: acc.name ?? acc.area,
                    area: acc.area,
                    lat: acc.lat,
                    lng: acc.lng,
                    address: acc.address,
                    rating: acc.rating,
                    placeId: acc.placeId,
                    dayIndex,
                  },
                ];
              });
            }
          }
        } catch {
          // skip
        }
      }

      if (needsEnrich.length === 0) return;

      setEnriching(true);
      setTotalToEnrich(needsEnrich.length);
      setEnrichProgress(0);

      for (const stop of needsEnrich) {
        try {
          const res = await fetch(`/api/v1/stops/${stop.id}/enrich`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ itineraryId, context }),
          });

          if (res.ok) {
            const result = await res.json();
            setMapStops((prev) => {
              if (prev.some((s) => s.id === stop.id)) return prev;
              return [
                ...prev,
                {
                  ...stop,
                  lat: result.lat,
                  lng: result.lng,
                  address: result.address,
                  rating: result.rating,
                },
              ];
            });
          }
        } catch {
          // skip failed stop
        }
        setEnrichProgress((prev) => prev + 1);
      }

      setEnriching(false);
    }

    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  const visibleStops =
    selectedDayIndex === null
      ? mapStops
      : mapStops.filter((s) => s.dayIndex === selectedDayIndex);

  const visibleAccommodations =
    selectedDayIndex === null
      ? mapAccommodations
      : mapAccommodations.filter((a) => a.dayIndex === selectedDayIndex);

  const visibleMeals =
    selectedDayIndex === null
      ? mapMeals
      : mapMeals.filter((m) => m.dayIndex === selectedDayIndex);

  const center =
    visibleStops.length > 0
      ? {
          lat:
            visibleStops.reduce((sum, s) => sum + s.lat, 0) /
            visibleStops.length,
          lng:
            visibleStops.reduce((sum, s) => sum + s.lng, 0) /
            visibleStops.length,
        }
      : { lat: 25.033, lng: 121.5654 };

  function handleDaySelect(idx: number | null) {
    setSelectedDayIndex(idx);
    setSelectedStop(null);
    setSelectedAccommodation(null);
    setSelectedMeal(null);
  }

  return (
    <div className="w-full space-y-3">
      {enriching && (
        <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
          <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          正在補完地點資訊… ({enrichProgress}/{totalToEnrich})
        </div>
      )}

      {/* Day selector */}
      {mapStops.length > 0 && (
        <MapDayPicker
          days={days}
          selectedDayIndex={selectedDayIndex}
          onSelect={handleDaySelect}
        />
      )}

      {mapStops.length === 0 && !enriching && (
        <div className="h-64 flex items-center justify-center text-zinc-400 rounded-xl border border-zinc-200 dark:border-zinc-700">
          無法取得地點座標
        </div>
      )}

      {visibleStops.length === 0 && mapStops.length > 0 && !enriching && (
        <div className="h-64 flex items-center justify-center text-zinc-400 rounded-xl border border-zinc-200 dark:border-zinc-700">
          此天尚無座標資料
        </div>
      )}

      {(visibleStops.length > 0 ||
        visibleAccommodations.length > 0 ||
        visibleMeals.length > 0) && (
        <APIProvider apiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY!}>
          <div
            className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700"
            style={{ height: "480px" }}
          >
            <Map
              defaultCenter={center}
              defaultZoom={13}
              mapId={
                process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID ?? "DEMO_MAP_ID"
              }
              gestureHandling="greedy"
              disableDefaultUI={false}
            >
              <MapContent
                travelMode={travelMode}
                mealPositionsByDay={mealPositionsByDay}
                visibleStops={visibleStops}
                visibleAccommodations={visibleAccommodations}
                visibleMeals={visibleMeals}
                selectedStop={selectedStop}
                selectedAccommodation={selectedAccommodation}
                selectedMeal={selectedMeal}
                onStopClick={(stop) => {
                  setSelectedAccommodation(null);
                  setSelectedMeal(null);
                  setSelectedStop((prev) =>
                    prev?.id === stop.id ? null : stop,
                  );
                }}
                onAccommodationClick={(acc) => {
                  setSelectedStop(null);
                  setSelectedMeal(null);
                  setSelectedAccommodation((prev) =>
                    prev?.dayId === acc.dayId ? null : acc,
                  );
                }}
                onMealClick={(meal) => {
                  setSelectedStop(null);
                  setSelectedAccommodation(null);
                  setSelectedMeal((prev) =>
                    prev?.dayId === meal.dayId &&
                    prev?.mealType === meal.mealType
                      ? null
                      : meal,
                  );
                }}
                onCloseInfoWindow={() => {
                  setSelectedStop(null);
                  setSelectedAccommodation(null);
                  setSelectedMeal(null);
                }}
              />
            </Map>
          </div>
        </APIProvider>
      )}
    </div>
  );
}
