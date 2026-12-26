"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import {
  Layer,
  Map as MapView,
  Marker,
  NavigationControl,
  Popup,
  Source,
  type MapRef,
} from "@vis.gl/react-maplibre";
import {
  LngLatBounds,
  type Popup as MapLibrePopup,
  type StyleSpecification,
} from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { X } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { MealPositions } from "@/lib/dayTimeline";
import { buildDirectionsUrl, buildItemMapsUrl } from "@/lib/googleMapsUrl";
import {
  buildDayRoutes,
  groupMapPlaces,
  type MapMarkers,
  type MapPlace,
  type MapPlaceItem,
} from "@/lib/mapMarkers";
import { MAP_FONT, MAP_STYLE_URL, withChineseLabels } from "@/lib/osm/mapStyle";
import { cn } from "@/lib/utils";
import type { MealType } from "@/types/itinerary";

import { MEAL_LABELS } from "./MealItem";

// MapLibre looks for its worker next to its own file, where Turbopack doesn't
// put it: without this URL the map stays blank (ADR-0049).
const WORKER_URL = new URL(
  "maplibre-gl/dist/maplibre-gl-worker.mjs",
  import.meta.url,
).href;

const FIT_PADDING_PX = 48;
// Keeps a day with a single place, or places next door, at street level.
const FIT_MAX_ZOOM = 15;
const DETAILS_MARGIN_PX = 8;

// Spelled out so Tailwind finds the classes. The routes read the same tokens.
const DAY_BACKGROUNDS = [
  "bg-map-day-1",
  "bg-map-day-2",
  "bg-map-day-3",
  "bg-map-day-4",
  "bg-map-day-5",
  "bg-map-day-6",
  "bg-map-day-7",
  "bg-map-day-8",
];

const MEAL_ICONS: Record<MealType, string> = {
  breakfast: "🌅",
  lunch: "☀️",
  snack: "🍰",
  dinner: "🌙",
  nightcap: "🍷",
};

const ROUTE_SOURCE = "itinerary-routes";
const ROUTE_HIT_LAYER = "itinerary-route-hit";

export interface OsmItineraryMapDay {
  /** Day number shown to the traveler, from 1. */
  day: number;
  theme?: string;
  /** Where the traveler dragged the day's meals (ADR-0010). */
  mealPositions?: MealPositions;
}

export interface OsmItineraryMapProps {
  days: OsmItineraryMapDay[];
  /** From collectMapMarkers (src/lib/mapMarkers.ts). */
  markers: MapMarkers;
  /** Directions links' mode: driving for a self-driver, else transit. */
  travelMode?: "driving" | "transit";
}

/** 「第 1 天第 2 站」, 「第 1 天午餐」, 「第 1、2 天住宿」. */
function itemRole(
  item: MapPlaceItem,
  days: readonly OsmItineraryMapDay[],
): string {
  const dayNumber = (index: number) => days[index]?.day ?? index + 1;
  if (item.kind === "stay")
    return `第 ${item.dayIndices.map(dayNumber).join("、")} 天住宿`;
  const day = `第 ${dayNumber(item.dayIndex)} 天`;
  return item.kind === "stop"
    ? `${day}第 ${item.stopIndex + 1} 站`
    : `${day}${MEAL_LABELS[item.mealType].label}`;
}

function MarkerFace({ place }: { place: MapPlace }) {
  const [first] = place.items;
  return (
    <span
      className={cn(
        "relative flex size-7 items-center justify-center border-2 border-map-day-foreground text-xs font-bold tabular-nums shadow-md",
        first.kind === "stop"
          ? [
              "rounded-full text-map-day-foreground",
              DAY_BACKGROUNDS[first.dayIndex % DAY_BACKGROUNDS.length],
            ]
          : [
              "rounded-md text-sm",
              first.kind === "stay" ? "bg-map-stay" : "bg-map-meal",
            ],
      )}
    >
      {first.kind === "stop"
        ? first.stopIndex + 1
        : first.kind === "stay"
          ? "🏨"
          : MEAL_ICONS[first.mealType]}
      {place.items.length > 1 && (
        <span className="absolute -top-2 -right-2 flex size-4 items-center justify-center rounded-full bg-popover text-2xs text-popover-foreground shadow-sm">
          {place.items.length}
        </span>
      )}
    </span>
  );
}

function PlaceDetails({ item, role }: { item: MapPlaceItem; role: string }) {
  return (
    <li className="flex flex-col gap-1">
      <span className="text-2xs text-muted-foreground">{role}</span>
      <span className="text-sm font-semibold">{item.name}</span>
      {item.originalName && item.originalName !== item.name && (
        <span className="text-xs text-muted-foreground">
          {item.originalName}
        </span>
      )}
      {item.description && (
        <span className="line-clamp-4 text-xs">{item.description}</span>
      )}
      {item.placeId && (
        <Button asChild variant="link" size="sm" className="self-start">
          <a
            href={buildItemMapsUrl({ ...item, placeId: item.placeId })}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`在 Google 地圖開啟${item.name}`}
          >
            在 Google 地圖開啟
          </a>
        </Button>
      )}
    </li>
  );
}

/** The base map's style; undefined while it loads, null when it can't. */
function useMapStyle(): StyleSpecification | null | undefined {
  const [style, setStyle] = useState<StyleSpecification | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(MAP_STYLE_URL, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Map style: ${response.status}`);
        return response.json();
      })
      .then((json: StyleSpecification) => setStyle(withChineseLabels(json)))
      .catch(() => {
        if (!controller.signal.aborted) setStyle(null);
      });
    return () => controller.abort();
  }, []);
  return style;
}

/** The day tokens' values: MapLibre draws on a canvas and can't read var(). */
function readRouteColors() {
  const root = getComputedStyle(document.documentElement);
  const read = (token: string) => root.getPropertyValue(token).trim();
  return {
    days: DAY_BACKGROUNDS.map((_, i) => read(`--map-day-${i + 1}`)),
    outline: read("--map-day-foreground"),
  };
}

/**
 * The map of an OpenStreetMap trip: numbered stops, meals and stays, and each
 * day's route in its own color. Never calls Google; its links open Google
 * Maps in a new tab. Load it with next/dynamic and `ssr: false`: it needs the
 * browser, and MapLibre is too big for pages that don't show a map.
 */
export function OsmItineraryMap({
  days,
  markers,
  travelMode = "transit",
}: OsmItineraryMapProps) {
  const style = useMapStyle();
  const mapRef = useRef<MapRef>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [routeColors] = useState(readRouteColors);
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [overRoute, setOverRoute] = useState(false);
  const [cannotDraw, setCannotDraw] = useState(false);
  const [baseMapFailing, setBaseMapFailing] = useState(false);
  // On a touch screen one finger scrolls the page and two move the map;
  // with a mouse the wheel zooms it directly.
  const [touchScreen] = useState(
    () => window.matchMedia("(pointer: coarse)").matches,
  );

  const { places, routes, bounds } = useMemo(() => {
    const onDay = <T extends { dayIndex: number }>(items: T[]) =>
      dayIndex === null
        ? items
        : items.filter((item) => item.dayIndex === dayIndex);
    const stops = onDay(markers.stops);
    const meals = onDay(markers.meals);
    const places = groupMapPlaces({
      stops,
      meals,
      accommodations: onDay(markers.accommodations),
    });
    const bounds = new LngLatBounds();
    for (const { lng, lat } of places) bounds.extend([lng, lat]);
    return {
      places,
      bounds,
      routes: buildDayRoutes(
        stops,
        meals,
        days.map((day) => day.mealPositions),
      ),
    };
  }, [days, markers, dayIndex]);

  const routeData = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: routes.map((route) => ({
        type: "Feature" as const,
        properties: {
          dayIndex: route.dayIndex,
          color: routeColors.days[route.dayIndex % routeColors.days.length],
        },
        geometry: {
          type: "LineString" as const,
          coordinates: route.path.map(({ lng, lat }) => [lng, lat]),
        },
      })),
    }),
    [routes, routeColors],
  );

  useEffect(() => {
    if (!bounds.isEmpty())
      mapRef.current?.fitBounds(bounds, {
        padding: FIT_PADDING_PX,
        maxZoom: FIT_MAX_ZOOM,
      });
  }, [bounds]);

  const selected = places.find((place) => place.key === selectedKey);

  /** On a phone the details are nearly as wide as the map: move it so none is cut off. */
  function panIntoView(popup: MapLibrePopup) {
    const map = mapRef.current;
    if (!map) return;
    const view = map.getContainer().getBoundingClientRect();
    const box = popup.getElement().getBoundingClientRect();
    const overflow = (start: number, end: number, min: number, max: number) =>
      Math.min(0, start - min - DETAILS_MARGIN_PX) ||
      Math.max(0, end - max + DETAILS_MARGIN_PX);
    const x = overflow(box.left, box.right, view.left, view.right);
    const y = overflow(box.top, box.bottom, view.top, view.bottom);
    if (x || y) map.panBy([x, y]);
  }

  function closeDetails() {
    setSelectedKey(null);
    openerRef.current?.focus({ preventScroll: true });
  }

  function openDirections(routeDayIndex: unknown) {
    const route = routes.find((r) => r.dayIndex === routeDayIndex);
    if (!route) return;
    const url = buildDirectionsUrl(
      route.path.map(({ lat, lng }) => `${lat},${lng}`),
      travelMode,
    );
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div data-slot="osm-itinerary-map" className="flex w-full flex-col gap-3">
      <ToggleGroup
        type="single"
        shape="chip"
        size="lg"
        aria-label="地圖顯示的天數"
        value={dayIndex === null ? "all" : String(dayIndex)}
        onValueChange={(value) => {
          // Radix sends "" when the current choice is clicked again: keep it.
          if (!value) return;
          setDayIndex(value === "all" ? null : Number(value));
          setSelectedKey(null);
        }}
      >
        <ToggleGroupItem value="all">全部天數</ToggleGroupItem>
        {days.map((day, index) => (
          <ToggleGroupItem key={index} value={String(index)}>
            <span
              aria-hidden
              className={cn(
                "size-2.5 shrink-0 rounded-full border border-map-day-foreground",
                DAY_BACKGROUNDS[index % DAY_BACKGROUNDS.length],
              )}
            />
            第 {day.day} 天{day.theme ? `・${day.theme}` : ""}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {places.length === 0 ? (
        <div className="flex h-64 items-center justify-center rounded-xl border border-border text-sm text-muted-foreground">
          {dayIndex === null ? "這份行程沒有地點座標" : "此天尚無座標資料"}
        </div>
      ) : style === null || cannotDraw ? (
        <Alert>
          <AlertTitle>
            {cannotDraw ? "這個瀏覽器無法顯示地圖" : "地圖暫時無法載入"}
          </AlertTitle>
          <AlertDescription>
            {cannotDraw
              ? "地圖需要 WebGL。請換一個瀏覽器，或切回列表查看行程。"
              : "請稍後再試，或切回列表查看行程。"}
          </AlertDescription>
        </Alert>
      ) : (
        <div className="relative h-120 overflow-hidden rounded-xl border border-border bg-muted text-map-credit pointer-coarse:[&_.maplibregl-ctrl-group_button]:size-11!">
          {!style ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <Spinner /> 地圖載入中…
            </div>
          ) : (
            <MapView
              ref={mapRef}
              workerUrl={WORKER_URL}
              mapStyle={style}
              initialViewState={{
                bounds,
                fitBoundsOptions: {
                  padding: FIT_PADDING_PX,
                  maxZoom: FIT_MAX_ZOOM,
                },
              }}
              // North stays up and the map flat: turning it only loses people.
              maxPitch={0}
              dragRotate={false}
              onLoad={(event) => event.target.touchZoomRotate.disableRotation()}
              locale={{
                "Map.Title": "行程地圖",
                "NavigationControl.ZoomIn": "放大",
                "NavigationControl.ZoomOut": "縮小",
                "CooperativeGesturesHandler.MobileHelpText": "用兩指移動地圖",
              }}
              cooperativeGestures={touchScreen}
              onError={(event) => {
                // Without a target the map itself couldn't be made: no WebGL.
                if (event.target) setBaseMapFailing(true);
                else setCannotDraw(true);
              }}
              // A tile that arrives means the host answers again.
              onSourceData={(event) => {
                if (event.tile && event.sourceId !== ROUTE_SOURCE)
                  setBaseMapFailing(false);
              }}
              // Always spelled out: the default folds the credits away.
              attributionControl={{ compact: false }}
              interactiveLayerIds={[ROUTE_HIT_LAYER]}
              cursor={overRoute ? "pointer" : undefined}
              onMouseEnter={() => setOverRoute(true)}
              onMouseLeave={() => setOverRoute(false)}
              onClick={(event) =>
                openDirections(event.features?.[0]?.properties.dayIndex)
              }
            >
              <NavigationControl position="top-right" showCompass={false} />

              <Source id={ROUTE_SOURCE} type="geojson" data={routeData}>
                <Layer
                  id="itinerary-route"
                  type="line"
                  layout={{ "line-cap": "round", "line-join": "round" }}
                  paint={{
                    "line-color": ["get", "color"],
                    "line-width": 3,
                    "line-opacity": 0.75,
                  }}
                />
                <Layer
                  id="itinerary-route-direction"
                  type="symbol"
                  layout={{
                    "symbol-placement": "line",
                    "symbol-spacing": 80,
                    "text-field": "›",
                    "text-font": [MAP_FONT],
                    "text-size": 24,
                    "text-keep-upright": false,
                    "text-allow-overlap": true,
                    "text-ignore-placement": true,
                  }}
                  paint={{
                    "text-color": ["get", "color"],
                    "text-halo-color": routeColors.outline,
                    "text-halo-width": 1.5,
                  }}
                />
                {/* Wide enough to hit with a finger. */}
                <Layer
                  id={ROUTE_HIT_LAYER}
                  type="line"
                  paint={{ "line-width": 20, "line-opacity": 0 }}
                />
              </Source>

              {places.map((place) => (
                <Marker
                  // Remounted per day choice: MapLibre appends markers in mount
                  // order, and Tab should follow the day's order.
                  key={`${dayIndex}:${place.key}`}
                  longitude={place.lng}
                  latitude={place.lat}
                  // Zoomed out, a stop stays on top of the meals and stays around it.
                  style={{
                    zIndex:
                      place.key === selectedKey
                        ? 2
                        : place.items[0].kind === "stop"
                          ? 1
                          : 0,
                  }}
                  onClick={({ originalEvent, target }) => {
                    // The map listens on a parent and would close the details again.
                    originalEvent.stopPropagation();
                    openerRef.current = target
                      .getElement()
                      .querySelector("button");
                    setSelectedKey(
                      place.key === selectedKey ? null : place.key,
                    );
                  }}
                >
                  <button
                    type="button"
                    aria-label={place.items
                      .map((item) => `${itemRole(item, days)}：${item.name}`)
                      .join("；")}
                    aria-expanded={place.key === selectedKey}
                    className="flex size-7 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-map-credit focus-visible:ring-offset-2 pointer-coarse:size-11"
                  >
                    <MarkerFace place={place} />
                  </button>
                </Marker>
              ))}

              {selected && (
                <Popup
                  key={selected.key}
                  longitude={selected.lng}
                  latitude={selected.lat}
                  // Always above the marker, which then stays in view when the map pans.
                  anchor="bottom"
                  offset={18}
                  maxWidth="260px"
                  closeButton={false}
                  onOpen={(event) => panIntoView(event.target)}
                  onClose={closeDetails}
                  // "!": maplibre-gl.css is outside the cascade layers, so it beats plain utilities.
                  className="z-10 font-sans [&_.maplibregl-popup-content]:rounded-xl! [&_.maplibregl-popup-content]:bg-popover! [&_.maplibregl-popup-content]:p-0! [&_.maplibregl-popup-content]:text-popover-foreground [&_.maplibregl-popup-tip]:hidden!"
                >
                  <div
                    role="dialog"
                    aria-label={selected.items
                      .map((item) => item.name)
                      .join("、")}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") closeDetails();
                    }}
                    className="flex items-start gap-1 p-3"
                  >
                    <ul className="flex max-h-56 min-w-0 flex-1 flex-col gap-3 overflow-y-auto">
                      {selected.items.map((item, index) => (
                        <PlaceDetails
                          key={index}
                          item={item}
                          role={itemRole(item, days)}
                        />
                      ))}
                    </ul>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      shape="round"
                      aria-label="關閉"
                      onClick={closeDetails}
                    >
                      <X />
                    </Button>
                  </div>
                </Popup>
              )}
            </MapView>
          )}
          {baseMapFailing && (
            <p
              role="status"
              className="absolute top-2 left-2 z-20 max-w-60 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-xs text-warning"
            >
              底圖讀取不完整，行程的標記與路線仍可使用。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
