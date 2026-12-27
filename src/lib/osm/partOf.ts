// #656: which sights lie inside another one (奎文閣 in 文廟, 睡貓 in 日光東照宮),
// from OpenStreetMap's own outlines, worked out when a place file is packaged
// and kept on the place (PackagedPlace.partOf). A trip that has the main
// sight on offer gives the inner one no stop of its own (isPartOf). Pure:
// scripts/lib/osmPartOf.ts reads the outlines.

import { haversineKm } from "@/lib/geo";
import {
  PART_OF_MAX_KM,
  standsInForParts,
} from "@/lib/scheduler/placeCandidatesToStopCandidates";

import type { ExportedFeature, Position } from "./importFeatures";
import type { PackagedPlace } from "./placeFile";
import { isDistrict, isFood, placeTypesOf } from "./placeTypes";
import { fameScore } from "./ranking";

/** Polygons, each an outer ring and its holes, as GeoJSON has them. */
export type Outline = readonly Position[][][];

/** Grid cell for finding the sights near a main one; over PART_OF_MAX_KM. */
const CELL_DEGREES = 0.05;

/** A feature's outline; undefined for a point or a line (棲旭橋 is a line). */
export function outlineOf(feature: ExportedFeature): Outline | undefined {
  const { geometry } = feature;
  if (geometry?.type === "Polygon") return [geometry.coordinates];
  if (geometry?.type === "MultiPolygon") return geometry.coordinates;
  return undefined;
}

function inRing(lng: number, lat: number, ring: readonly Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[j];
    if (
      y1 > lat !== y2 > lat &&
      lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1
    )
      inside = !inside;
  }
  return inside;
}

/** Whether the point is within the outline, and not in one of its holes. */
export function isInside(
  point: { lat: number; lng: number },
  outline: Outline,
): boolean {
  return outline.some(
    ([outer, ...holes]) =>
      outer !== undefined &&
      inRing(point.lng, point.lat, outer) &&
      !holes.some((hole) => inRing(point.lng, point.lat, hole)),
  );
}

const isStop = (p: PackagedPlace) =>
  !isFood(p) &&
  !isDistrict(p) &&
  placeTypesOf(p).includes("tourist_attraction");

/**
 * Whether other sights could be part of this one, so its outline is needed:
 * a scored sight that is no named area, which only says where a sight is.
 */
export const mayHaveParts = (p: PackagedPlace) =>
  p.score !== undefined && isStop(p);

/**
 * The places with `partOf` written in, replacing any from before. The part
 * must be the less known of the two: 玉佛寺 is as much a reason to go as
 * 曼谷大王宮 around it, and 昌德宮's marker lies in 昌慶宮. An outline on an entry
 * that repeats another (sameAs) counts for the one it repeats, which is the
 * one trips use.
 */
export function applyPartOf(
  places: readonly PackagedPlace[],
  outlines: ReadonlyMap<string, Outline>,
): PackagedPlace[] {
  const cell = (deg: number) => Math.floor(deg / CELL_DEGREES);
  const byId = new Map(places.map((p) => [p.id, p]));
  const grid = new Map<string, PackagedPlace[]>();
  for (const p of places) {
    if (!isStop(p)) continue;
    const key = `${cell(p.lat)}:${cell(p.lng)}`;
    grid.set(key, [...(grid.get(key) ?? []), p]);
  }
  const near = (whole: PackagedPlace) =>
    [-1, 0, 1].flatMap((row) =>
      [-1, 0, 1].flatMap(
        (col) =>
          grid.get(`${cell(whole.lat) + row}:${cell(whole.lng) + col}`) ?? [],
      ),
    );

  const wholesOf = new Map<string, Set<string>>();
  for (const [id, outline] of outlines) {
    const drawn = byId.get(id);
    if (!drawn || !mayHaveParts(drawn)) continue;
    const whole = byId.get(drawn.sameAs ?? "") ?? drawn;
    if (!mayHaveParts(whole)) continue;
    const item = whole.tags?.wikidata;
    for (const part of near(whole)) {
      if (
        part.id === whole.id ||
        part.id === drawn.id ||
        (item && part.tags?.wikidata === item) ||
        fameScore(part) >= fameScore(whole) ||
        !standsInForParts(placeTypesOf(whole), placeTypesOf(part)) ||
        haversineKm(part.lat, part.lng, whole.lat, whole.lng) >
          PART_OF_MAX_KM ||
        !isInside(part, outline)
      )
        continue;
      wholesOf.set(part.id, (wholesOf.get(part.id) ?? new Set()).add(whole.id));
    }
  }

  return places.map((p) => {
    const rest = { ...p };
    delete rest.partOf;
    const wholes = wholesOf.get(p.id);
    return wholes ? { ...rest, partOf: [...wholes].sort() } : rest;
  });
}
