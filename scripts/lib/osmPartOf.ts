// #656: writes which sights lie inside another into a country's places, from
// the outlines `npm run osm-import` exported (.cache/osm/<country>*.geojsonseq,
// not in git). Shared by osm-package, osm-score (parts depend on the scores)
// and osm-part-of.

import { createReadStream, existsSync } from "fs";
import { join } from "path";
import { createInterface } from "readline";

import type { ExportedFeature } from "@/lib/osm/importFeatures";
import {
  applyPartOf,
  mayHaveParts,
  outlineOf,
  type Outline,
} from "@/lib/osm/partOf";
import type { PackagedPlace } from "@/lib/osm/placeFile";
import { displayNameOf } from "@/lib/osm/placeSearch";

export const OSM_EXPORT_DIR = join(".cache", "osm");

const TYPE_PREFIX: Record<string, string> = { way: "w", relation: "r" };
// Read from the raw line, so only the few wanted features are parsed: Japan's
// export is some 400 MB.
const TYPE_PATTERN = /"@type":"(way|relation)"/;
const ID_PATTERN = /"@id":(\d+)/;

/** Calls `onFeature` for each way and relation of `wanted` in an export. */
export async function readFeatures(
  file: string,
  wanted: ReadonlySet<string>,
  onFeature: (id: string, feature: ExportedFeature) => void,
): Promise<void> {
  const lines = createInterface({
    input: createReadStream(file),
    crlfDelay: Infinity,
  });
  for await (const raw of lines) {
    const type = TYPE_PATTERN.exec(raw)?.[1];
    const osmId = ID_PATTERN.exec(raw)?.[1];
    if (!type || !osmId) continue;
    const id = `${TYPE_PREFIX[type]}${osmId}`;
    if (!wanted.has(id)) continue;
    // GeoJSON text sequences start each record with an RS character.
    onFeature(id, JSON.parse(raw.replace(/^\x1e/, "")) as ExportedFeature);
  }
}

const readOutlines = (
  file: string,
  wanted: ReadonlySet<string>,
  outlines: Map<string, Outline>,
) =>
  readFeatures(file, wanted, (id, feature) => {
    const outline = outlines.has(id) ? undefined : outlineOf(feature);
    if (outline) outlines.set(id, outline);
  });

/**
 * The places with `partOf` written in, and a line on what was found.
 * Undefined without the country's export: the caller says so and keeps what
 * the places had.
 */
export async function withPartOf(
  country: string,
  places: readonly PackagedPlace[],
  exportDir = OSM_EXPORT_DIR,
): Promise<
  { places: PackagedPlace[]; summary: string; parts: string[] } | undefined
> {
  const main = join(exportDir, `${country}.geojsonseq`);
  if (!existsSync(main)) return undefined;
  const others = ["landmarks", "named"]
    .map((part) => join(exportDir, `${country}-${part}.geojsonseq`))
    .filter((file) => existsSync(file));

  const wanted = new Set(places.filter(mayHaveParts).map((p) => p.id));
  const outlines = new Map<string, Outline>();
  await readOutlines(main, wanted, outlines);
  for (const file of others) await readOutlines(file, wanted, outlines);

  const out = applyPartOf(places, outlines);
  const byId = new Map(out.map((p) => [p.id, p]));
  const label = (p: PackagedPlace) => `${displayNameOf(p)} ${p.score ?? "-"}`;
  const inside = out.filter((p) => p.partOf);
  return {
    places: out,
    summary:
      `parts of another sight: ${inside.length} places ` +
      `(${outlines.size} of ${wanted.size} scored sights have an outline)`,
    parts: inside.map(
      (p) =>
        `${label(p)} (${p.id}) in ` +
        p.partOf!.map((id) => label(byId.get(id)!)).join(", "),
    ),
  };
}

/** For a script that packages without the export at hand. */
export const NO_EXPORT_NOTE =
  "parts of another sight: no osm-import export here, so they are as they " +
  "were; run osm-part-of before uploading";
