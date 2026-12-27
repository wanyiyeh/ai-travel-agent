/**
 * #656: write which sights lie inside another (partOf) into a country's
 * packaged place file, without packaging it again. osm-package and osm-score
 * do the same when the export is there.
 *
 *   npm run osm-part-of -- <country>                     show what would be written
 *   npm run osm-part-of -- <country> --write             write it into the file
 *   npm run osm-part-of -- <country> --export-dir=<dir>  where <country>.geojsonseq is
 *
 * Reads the outlines `npm run osm-import` exported (.cache/osm by default)
 * and the newest finished place file in .cache/osm/packages; use the export
 * the file was packaged from. Free: no Google, no Claude, no upload.
 */

import { existsSync, writeFileSync } from "fs";
import { join } from "path";

import {
  decodePlaceFile,
  encodePlaceFile,
  placeFileName,
} from "@/lib/osm/placeFile";
import { localPlaceFileReader } from "@/lib/osm/placeFileStore";

import { OSM_EXPORT_DIR, withPartOf } from "./lib/osmPartOf";

const PACKAGE_DIR = join(".cache", "osm", "packages");

async function main() {
  const args = process.argv.slice(2);
  const country = args.find((a) => !a.startsWith("--"));
  if (!country)
    throw new Error(
      "Usage: osm-part-of <country> [--export-dir=<dir>] [--write]",
    );
  const dirPrefix = "--export-dir=";
  const exportDir =
    args.find((a) => a.startsWith(dirPrefix))?.slice(dirPrefix.length) ??
    OSM_EXPORT_DIR;

  const file = decodePlaceFile(
    await localPlaceFileReader(PACKAGE_DIR)(country),
  );
  const out = join(PACKAGE_DIR, placeFileName(country, file.version));
  if (!existsSync(out)) throw new Error(`${out} is not the newest place file`);

  const result = await withPartOf(country, file.places, exportDir);
  if (!result)
    throw new Error(`No ${country}.geojsonseq in ${exportDir}; run osm-import`);
  for (const line of result.parts) console.log(`- ${line}`);
  console.log(`${country} ${file.version}: ${result.summary}`);
  if (!args.includes("--write")) {
    console.log("Nothing written. Add --write to update the place file.");
    return;
  }
  const data = encodePlaceFile({ ...file, places: result.places });
  if (decodePlaceFile(data).places.length !== file.places.length)
    throw new Error("The file does not read back the same");
  writeFileSync(out, data);
  console.log(`${out}: ${(data.length / 1e6).toFixed(2)} MB`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
