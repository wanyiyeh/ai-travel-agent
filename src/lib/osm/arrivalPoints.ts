// PLAN-020 (#682, ADR-0065): where visitors arrive at a lake or a national
// park. Its own middle is in the water or on a mountain, so the place file
// gives it the position of a boat pier, a ropeway station or a visitor centre
// at its edge instead, or a viewpoint or known sight when there is none.
// Worked out from OpenStreetMap's outlines when a file is packaged. Pure:
// scripts/lib/osmArrivals.ts reads the outlines.

import { haversineKm } from "@/lib/geo";

import { isExtraOnly, needsWikidataToPlan, riskOf } from "./extraPlaceTypes";
import type { ExportedFeature, Position } from "./importFeatures";
import { isInside, outlineOf, type Outline } from "./partOf";
import type { PackagedPlace } from "./placeFile";
import { foldName, namesOf } from "./placeSearch";
import { isDistrict, isFood, placeTypesOf } from "./placeTypes";

/**
 * How far outside a place's edge visitors may arrive. Japan's known lakes
 * have a match within this; at twice as far, unrelated ones come up (西の湖
 * got 安土城, #680).
 */
export const ARRIVAL_MAX_KM = 0.5;

const KM_PER_DEGREE = 111.2;

type LatLng = { lat: number; lng: number };

/** How a place is drawn: its polygons, or its lines when it has none. */
export interface Shape {
  outline: Outline;
  lines: readonly Position[][];
}

/** A feature's shape; undefined for a point. */
export function shapeOf(feature: ExportedFeature): Shape | undefined {
  const outline = outlineOf(feature);
  if (outline) return { outline, lines: [] };
  const { geometry } = feature;
  if (geometry?.type === "LineString")
    return { outline: [], lines: [geometry.coordinates] };
  if (geometry?.type === "MultiLineString")
    return { outline: [], lines: geometry.coordinates };
  return undefined;
}

/** Kilometres from a point to a shape's edge; 0 inside it. */
export function kmToShape(point: LatLng, shape: Shape): number {
  if (isInside(point, shape.outline)) return 0;
  // Flat around the point: exact enough within a few kilometres.
  const kmPerLng = KM_PER_DEGREE * Math.cos((point.lat * Math.PI) / 180);
  const flat = ([lng, lat]: Position): Position => [
    (lng - point.lng) * kmPerLng,
    (lat - point.lat) * KM_PER_DEGREE,
  ];
  let nearest = Infinity;
  for (const line of [...shape.outline.flat(), ...shape.lines]) {
    for (let i = 1; i < line.length; i++) {
      const [x1, y1] = flat(line[i - 1]);
      const [x2, y2] = flat(line[i]);
      const [dx, dy] = [x2 - x1, y2 - y1];
      const length2 = dx * dx + dy * dy;
      const along = length2
        ? Math.min(1, Math.max(0, -(x1 * dx + y1 * dy) / length2))
        : 0;
      nearest = Math.min(nearest, Math.hypot(x1 + along * dx, y1 + along * dy));
    }
  }
  return nearest;
}

/**
 * High-risk categories drawn as a building or its grounds: the middle is
 * already where visitors go, and a pier or sight nearby is another place.
 */
const ARRIVED_AT_DIRECTLY: ReadonlySet<string> = new Set(["breweries"]);

/**
 * Whether the place needs somewhere to arrive at: a high-risk one drawn as
 * more than a point. One that was a sight before PLAN-020 keeps its position.
 */
export const needsArrival = (p: PackagedPlace) =>
  isExtraOnly(p) &&
  riskOf(p.categories.filter((c) => !ARRIVED_AT_DIRECTLY.has(c))) === "high" &&
  !p.id.startsWith("n");

/** Whether the place's position is one visitors get to, as far as we know. */
export const hasVisitorPosition = (p: PackagedPlace) =>
  !needsArrival(p) || p.arrival !== undefined;

/**
 * Whether a trip may use the place without the traveler asking for it. A
 * high-risk one needs Claude's clear yes that visitors can get there and a
 * position they arrive at (ADR-0065); never asked, no and unsure all keep it
 * out. A beach or water park needs a Wikidata entry (ADR-0073). `closedMonths` are for whoever knows the trip's dates to check.
 */
export function mayPlanUnasked(p: PackagedPlace): boolean {
  if (!isExtraOnly(p)) return true;
  const risk = riskOf(p.categories);
  if (risk === "high") return p.access === "yes" && hasVisitorPosition(p);
  return (
    risk === "general" &&
    (!needsWikidataToPlan(p.categories) || !!p.tags?.wikidata)
  );
}

const isFirstChoice = (p: PackagedPlace) =>
  p.categories.some(
    (c) =>
      c === "ferryTerminals" ||
      c === "cableCarStations" ||
      c === "visitorCentres",
  );

/** A viewpoint, or a known sight, that is not itself hard to get to. */
function isSecondChoice(p: PackagedPlace): boolean {
  const risk = riskOf(p.categories);
  if (risk === "high" || risk === "reference") return false;
  if (p.kind.tourism === "viewpoint") return true;
  return (
    !!p.tags?.wikidata &&
    !isFood(p) &&
    !isDistrict(p) &&
    placeTypesOf(p).includes("tourist_attraction")
  );
}

/** Another entry for the same place, often a marker in the middle of a lake. */
function isSamePlace(a: PackagedPlace, b: PackagedPlace): boolean {
  if (a.tags?.wikidata && a.tags.wikidata === b.tags?.wikidata) return true;
  const names = new Set(namesOf(a).map(foldName));
  return namesOf(b).some((n) => names.has(foldName(n)));
}

/** Whether a point is near enough to a shape's box to be worth measuring. */
function nearBoxOf(shape: Shape): (point: LatLng) => boolean {
  let [west, east, south, north] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const line of [...shape.outline.flat(), ...shape.lines])
    for (const [lng, lat] of line) {
      west = Math.min(west, lng);
      east = Math.max(east, lng);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  const dLat = ARRIVAL_MAX_KM / KM_PER_DEGREE;
  const widest = Math.max(Math.abs(south), Math.abs(north)) + dLat;
  const dLng = dLat / Math.max(0.01, Math.cos((widest * Math.PI) / 180));
  return ({ lat, lng }) =>
    lat >= south - dLat &&
    lat <= north + dLat &&
    lng >= west - dLng &&
    lng <= east + dLng;
}

/**
 * The places with `arrival` and its position written in where there is one.
 * Of several, the one nearest any of `centers` (the scored cities) is where a
 * trip would come from. A place left without one keeps its middle, and
 * hasVisitorPosition says not to use it. A file's places go through this
 * once: a place that already has an arrival is left as it is.
 */
export function applyArrivals(
  places: readonly PackagedPlace[],
  shapes: ReadonlyMap<string, Shape>,
  centers: readonly LatLng[],
): PackagedPlace[] {
  const choices = [
    places.filter(isFirstChoice),
    places.filter((p) => !isFirstChoice(p) && isSecondChoice(p)),
  ];
  const kmToCity = (p: LatLng) =>
    Math.min(...centers.map((c) => haversineKm(c.lat, c.lng, p.lat, p.lng)));

  return places.map((place) => {
    const shape = shapes.get(place.id);
    if (!shape || place.arrival || !needsArrival(place)) return place;
    const inBox = nearBoxOf(shape);
    for (const choice of choices) {
      const [arrival] = choice
        .filter(
          (p) =>
            inBox(p) &&
            !isSamePlace(place, p) &&
            kmToShape(p, shape) <= ARRIVAL_MAX_KM,
        )
        .sort((a, b) => kmToCity(a) - kmToCity(b) || a.id.localeCompare(b.id));
      if (arrival)
        return {
          ...place,
          lat: arrival.lat,
          lng: arrival.lng,
          arrival: arrival.id,
        };
    }
    return place;
  });
}
