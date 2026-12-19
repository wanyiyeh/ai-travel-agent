/**
 * PLAN-010 (#472, ADR-0021): package one country's places into the file the
 * server loads from R2.
 *
 *   npm run osm-package -- <country> <translations.csv>
 *   npm run osm-package -- <country> <translations.csv> --draft
 *
 * Reads the local working database (npm run osm-import, npm run osm-names --
 * wikidata) and a finished translation file (id,name,zh,source,confident).
 * The translations must pass the same check as `osm-names check`; --draft
 * skips that and names the file *-draft so it can't be uploaded by mistake.
 * Same-named places whose Chinese names disagree take the most common one
 * (harmonizeChainNames), and the script lists what it changed.
 * Writes .cache/osm/packages/<country>-<extract date>.json.br (not in git)
 * and reads it back to make sure it decodes.
 *
 * No Google, no Claude, no upload.
 */

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import { PrismaClient } from "@prisma/client";

import {
  checkTranslations,
  parseCsv,
  translatedNames,
} from "@/lib/experimental/osmNames";
import type { ImportedCity, ImportedPlace } from "@/lib/osm/importFeatures";
import {
  decodePlaceFile,
  encodePlaceFile,
  harmonizeChainNames,
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  placeFileName,
  placeFileVersion,
  toPackagedCity,
  toPackagedPlace,
  type PackagedCity,
} from "@/lib/osm/placeFile";

import { OSM_DB_URL } from "./lib/osmDb";
import { loadNameTasks } from "./lib/osmNameTasks";

const OUT_DIR = join(".cache", "osm", "packages");
const MAX_ERRORS_SHOWN = 20;
const MAX_FIXES_SHOWN = 20;

const db = new PrismaClient({ datasources: { db: { url: OSM_DB_URL } } });

const share = (done: number, total: number) =>
  `${done}/${total} (${total ? ((100 * done) / total).toFixed(1) : "100"}%)`;

async function main() {
  const args = process.argv.slice(2);
  const draft = args.includes("--draft");
  const [country, translationFile] = args.filter((a) => !a.startsWith("--"));
  if (!country || !translationFile) {
    throw new Error(
      "Usage: osm-package <country> <translations.csv> [--draft]",
    );
  }

  const [meta] = await db.$queryRaw<{ extract_timestamp: string }[]>`
    SELECT extract_timestamp FROM osm_import WHERE country = ${country}`;
  if (!meta) throw new Error(`${country} is not imported; run osm-import`);

  const translations = parseCsv(readFileSync(translationFile, "utf8"));
  const tasks = await loadNameTasks(db, country);
  const report = checkTranslations(tasks, translations);
  for (const e of report.errors.slice(0, MAX_ERRORS_SHOWN))
    console.log(`- ${e}`);
  const { known, other } = report.coverage;
  console.log(
    `translations: ${report.errors.length} errors; well-known named ` +
      `${share(known.done, known.total)}, others ${share(other.done, other.total)}`,
  );
  if (!report.ok && !draft) {
    throw new Error(
      "Translations are not ready (osm-names check); finish them, or pass --draft",
    );
  }

  const places = await db.$queryRaw<(ImportedPlace & { sitelinks: number })[]>`
    SELECT p.id, p.lat, p.lng, p.names, p.kind, p.tags, p.categories,
      COALESCE(w.sitelinks, 0)::int AS sitelinks
    FROM osm_place p LEFT JOIN osm_wikidata w ON w.id = p.tags->>'wikidata'
    WHERE p.country = ${country} ORDER BY p.id`;
  const cities = await db.$queryRaw<ImportedCity[]>`
    SELECT id, place, lat, lng, names, population
    FROM osm_city WHERE country = ${country} ORDER BY id`;

  const translated = translatedNames(translations, places);
  const chains = harmonizeChainNames(
    places.map((p) => toPackagedPlace(p, translated)),
  );
  const fixedCount = chains.fixes.reduce((sum, f) => sum + f.count, 0);
  console.log(
    `chain names: ${fixedCount} places took their chain's Chinese name`,
  );
  for (const f of chains.fixes.slice(0, MAX_FIXES_SHOWN))
    console.log(`- ${f.name}: ${f.from} -> ${f.to} (${f.count})`);
  const version = placeFileVersion(meta.extract_timestamp);
  const file = {
    format: PLACE_FILE_FORMAT,
    country,
    version,
    extractTimestamp: meta.extract_timestamp,
    attribution: OSM_ATTRIBUTION,
    places: chains.places,
    cities: cities
      .map(toPackagedCity)
      .filter((c): c is PackagedCity => c !== undefined),
  } as const;

  const data = encodePlaceFile(file);
  const decoded = decodePlaceFile(data);
  if (decoded.places.length !== file.places.length) {
    throw new Error("The packaged file does not read back the same");
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const out = join(OUT_DIR, placeFileName(country, version, { draft }));
  writeFileSync(out, data);

  const withZh = file.places.filter((p) => p.zh).length;
  console.log(
    `${out}: ${file.places.length} places (Chinese name ` +
      `${share(withZh, file.places.length)}), ${file.cities.length} cities, ` +
      `${(data.length / 1e6).toFixed(2)} MB`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
