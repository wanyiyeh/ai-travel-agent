// #682: gives a country's lakes, national parks and other high-risk areas the
// position visitors arrive at, from the outlines `npm run osm-import` exported
// (.cache/osm/<country>.geojsonseq, not in git). Used by osm-package.

import { existsSync } from "fs";
import { join } from "path";

import {
  applyArrivals,
  needsArrival,
  shapeOf,
  type Shape,
} from "@/lib/osm/arrivalPoints";
import type { PackagedCity, PackagedPlace } from "@/lib/osm/placeFile";
import { displayNameOf } from "@/lib/osm/placeSearch";
import { scoredCitiesIn } from "@/lib/osm/sightScores";

import { OSM_EXPORT_DIR, readFeatures } from "./osmPartOf";

/**
 * The places with their arrivals written in, and lines on what was found.
 * Undefined without the country's export: none gets an arrival, so none of
 * these places is planned.
 */
export async function withArrivals(
  country: string,
  places: readonly PackagedPlace[],
  cities: readonly PackagedCity[],
  exportDir = OSM_EXPORT_DIR,
): Promise<
  { places: PackagedPlace[]; summary: string; arrivals: string[] } | undefined
> {
  const file = join(exportDir, `${country}.geojsonseq`);
  if (!existsSync(file)) return undefined;
  const wanted = new Set(places.filter(needsArrival).map((p) => p.id));
  const shapes = new Map<string, Shape>();
  if (wanted.size > 0)
    await readFeatures(file, wanted, (id, feature) => {
      const shape = shapeOf(feature);
      // A closed way is exported as a line first, then as the area it is.
      if (shape && (shape.outline.length > 0 || !shapes.has(id)))
        shapes.set(id, shape);
    });

  const centers = scoredCitiesIn(country, cities).found.map((c) => c.city);
  const out = applyArrivals(places, shapes, centers);
  const byId = new Map(out.map((p) => [p.id, p]));
  const found = out.filter((p) => p.arrival);
  return {
    places: out,
    summary: `arrivals: ${found.length} of ${wanted.size} high-risk areas have one`,
    arrivals: found.map(
      (p) =>
        `${displayNameOf(p)} (${p.id}): ` +
        `${displayNameOf(byId.get(p.arrival!)!)} (${p.arrival})`,
    ),
  };
}
