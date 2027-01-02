/**
 * PLAN-010 (#472): import each country's OpenStreetMap places (EXTRACTS) into the
 * local working database travel_osm, the start of the packaging flow
 * (import → translate → check → package → upload).
 *
 *   npm run osm-import -- jp kr     download (if changed), filter, import
 *   npm run osm-import -- jp --local  import the extract already in .cache/osm/
 *   npm run osm-import -- stats     places per category, for choosing what to package
 *
 * Needs Docker Desktop and the local Postgres (npm run db:up). osmium-tool runs
 * in the image built from docker/osmium/. Downloads go to .cache/osm/ (not in
 * git) and are checked against Geofabrik's md5. A country that shares its
 * extract with others is cut out along its border first. Free: Geofabrik only,
 * no Google, no Claude. Importing a country replaces its rows.
 * --local keeps the data date, and with it the sight scores already paid for,
 * which are kept per version.
 */

import { execFileSync } from "child_process";
import { createHash } from "crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { basename, resolve } from "path";
import { createInterface } from "readline";
import { Readable } from "stream";
import { pipeline } from "stream/promises";

import { PrismaClient } from "@prisma/client";

import { withoutMissingMembers } from "@/lib/osm/borderMembers";
import {
  CATEGORY_TAGS,
  featureToRow,
  LANDMARK_COUNTRIES,
  LANDMARK_FILTER_PASSES,
  NAMED_SIGHTS,
  osmiumFilterExpressions,
  type ExportedFeature,
  type ImportedCity,
  type ImportedPlace,
} from "@/lib/osm/importFeatures";

import { LOCAL_POSTGRES, OSM_DB_NAME, OSM_DB_URL } from "./lib/osmDb";

const GEOFABRIK = "https://download.geofabrik.de";
interface Extract {
  /** Geofabrik's path, without 「-latest.osm.pbf」. */
  path: string;
  /** The country's border relation, when the extract has other countries too. */
  border?: string;
}
const EXTRACTS: Record<string, Extract> = {
  jp: { path: "asia/japan" },
  kr: { path: "asia/south-korea" },
  th: { path: "asia/thailand" },
  vn: { path: "asia/vietnam" },
  sg: { path: "asia/malaysia-singapore-brunei", border: "r536780" },
  my: { path: "asia/malaysia-singapore-brunei", border: "r2108121" },
  cz: { path: "europe/czech-republic" },
  ch: { path: "europe/switzerland" },
  hk: { path: "asia/china/hong-kong" },
  mo: { path: "asia/china/macau" },
  tw: { path: "asia/taiwan" },
  it: { path: "europe/italy" },
  gb: { path: "europe/united-kingdom" },
};
const CACHE_DIR = resolve(".cache", "osm");
const IMAGE = "ai-travel-agent-osmium";
/** Generic client name: no personal or project details (CLAUDE.md). */
const USER_AGENT = "osm-extract-import/0.1";
/** Rows per INSERT: one jsonb parameter each, well under Postgres limits. */
const INSERT_BATCH = 2_000;

function osmium(...args: string[]): string {
  return execFileSync(
    "docker",
    ["run", "--rm", "-v", `${CACHE_DIR}:/data`, IMAGE, ...args],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ).trim();
}

async function md5Of(file: string): Promise<string> {
  const hash = createHash("md5");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/** The extract's file name in CACHE_DIR; one countries share has its own. */
function extractName(country: string): string {
  const { path, border } = EXTRACTS[country];
  return `${border ? basename(path) : country}.osm.pbf`;
}

/** The extract, downloaded again only when Geofabrik's md5 no longer matches. */
async function download(country: string): Promise<string> {
  const base = `${EXTRACTS[country].path}-latest.osm.pbf`;
  const name = extractName(country);
  const file = resolve(CACHE_DIR, name);
  const headers = { "User-Agent": USER_AGENT };
  const md5Res = await fetch(`${GEOFABRIK}/${base}.md5`, { headers });
  if (!md5Res.ok) throw new Error(`md5 for ${country}: HTTP ${md5Res.status}`);
  const expected = (await md5Res.text()).split(/\s+/)[0];
  if (existsSync(file) && (await md5Of(file)) === expected) {
    console.log(`${country}: extract unchanged`);
    return name;
  }
  console.log(`${country}: downloading ${base}`);
  const res = await fetch(`${GEOFABRIK}/${base}`, { headers });
  if (!res.ok || !res.body) throw new Error(`${base}: HTTP ${res.status}`);
  await pipeline(
    Readable.fromWeb(res.body as import("stream/web").ReadableStream),
    createWriteStream(file),
  );
  const actual = await md5Of(file);
  if (actual !== expected)
    throw new Error(`${base}: md5 ${actual}, expected ${expected}`);
  return name;
}

/**
 * Cuts the country out of a shared extract, along the border the extract has.
 * Only the border's own polygon: the relation lists the country's districts
 * too, and osmium cancels out areas that overlap, which left Singapore empty.
 */
function cutOut(country: string, source: string, border: string) {
  console.log(`${country}: cutting out of ${source}`);
  const parts = `${country}-border.osm.opl`;
  const partsFile = resolve(CACHE_DIR, parts);
  rmSync(partsFile, { force: true });
  try {
    osmium("getid", "-r", "-o", parts, source, border);
  } catch (err) {
    // 1 says some of the border's members are not in the extract.
    if ((err as { status?: number }).status !== 1 || !existsSync(partsFile))
      throw err;
  }
  const { opl, dropped } = withoutMissingMembers(
    readFileSync(partsFile, "utf8"),
    border,
  );
  if (dropped > 0) {
    console.log(
      `${country}: ${dropped} border members are outside ${source}, left out`,
    );
    writeFileSync(partsFile, opl);
  }
  const polygon = osmium(
    "export",
    "-f",
    "geojsonseq",
    "--attributes",
    "type,id",
    "--geometry-types=polygon",
    parts,
  )
    .split("\n")
    .map((line) => line.replace(/^\x1e/, "").trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as ExportedFeature)
    .find(
      ({ properties }) =>
        properties["@type"] === "relation" &&
        `r${properties["@id"]}` === border,
    );
  if (!polygon)
    throw new Error(`${country}: border ${border} is not closed in ${source}`);
  const borderFile = `${country}-border.geojson`;
  writeFileSync(resolve(CACHE_DIR, borderFile), JSON.stringify(polygon));
  // 「smart」 keeps multipolygons whole, so an area on the border still closes.
  osmium(
    "extract",
    "--overwrite",
    "--strategy=smart",
    "--polygon",
    borderFile,
    "-o",
    `${country}.osm.pbf`,
    source,
  );
}

async function ensureDatabase() {
  const admin = new PrismaClient({
    datasources: { db: { url: `${LOCAL_POSTGRES}/postgres` } },
  });
  try {
    const found = await admin.$queryRaw<unknown[]>`
      SELECT 1 FROM pg_database WHERE datname = ${OSM_DB_NAME}`;
    if (found.length === 0)
      await admin.$executeRawUnsafe(`CREATE DATABASE ${OSM_DB_NAME}`);
  } finally {
    await admin.$disconnect();
  }
  const db = new PrismaClient({
    datasources: { db: { url: OSM_DB_URL } },
  });
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_place (
    id text PRIMARY KEY, country text NOT NULL, lat double precision NOT NULL,
    lng double precision NOT NULL, names jsonb NOT NULL, kind jsonb NOT NULL,
    tags jsonb NOT NULL, categories text[] NOT NULL)`;
  await db.$executeRaw`CREATE INDEX IF NOT EXISTS osm_place_lat_lng ON osm_place (lat, lng)`;
  await db.$executeRaw`CREATE INDEX IF NOT EXISTS osm_place_categories ON osm_place USING gin (categories)`;
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_city (
    id text PRIMARY KEY, country text NOT NULL, place text NOT NULL,
    lat double precision NOT NULL, lng double precision NOT NULL,
    names jsonb NOT NULL, population text)`;
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_import (
    country text PRIMARY KEY, extract_timestamp text NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT now())`;
  return db;
}

async function insertPlaces(
  db: PrismaClient,
  country: string,
  rows: ImportedPlace[],
) {
  const json = JSON.stringify(rows.map((r) => ({ ...r, country })));
  await db.$executeRaw`INSERT INTO osm_place
    SELECT id, country, lat, lng, names, kind, tags, categories
    FROM jsonb_to_recordset(${json}::jsonb) AS x(id text, country text,
      lat double precision, lng double precision, names jsonb, kind jsonb,
      tags jsonb, categories text[])
    ON CONFLICT (id) DO NOTHING`;
}

async function insertCities(
  db: PrismaClient,
  country: string,
  rows: ImportedCity[],
) {
  const json = JSON.stringify(rows.map((r) => ({ ...r, country })));
  await db.$executeRaw`INSERT INTO osm_city
    SELECT id, country, place, lat, lng, names, population
    FROM jsonb_to_recordset(${json}::jsonb) AS x(id text, country text,
      place text, lat double precision, lng double precision, names jsonb,
      population text)
    ON CONFLICT (id) DO NOTHING`;
}

/** Exports the sights of NAMED_SIGHTS, which the tag filters leave out. */
function exportNamedSights(country: string, ids: string[]) {
  const file = `${country}-named.osm.pbf`;
  rmSync(resolve(CACHE_DIR, file), { force: true });
  try {
    osmium("getid", "-r", "-o", file, `${country}.osm.pbf`, ...ids);
  } catch (err) {
    // 1 says some ids are not in the extract; the caller lists them.
    if (
      (err as { status?: number }).status !== 1 ||
      !existsSync(resolve(CACHE_DIR, file))
    )
      throw err;
  }
  osmium(
    "export",
    "--overwrite",
    "-f",
    "geojsonseq",
    "--attributes",
    "type,id",
    "-o",
    `${country}-named.geojsonseq`,
    file,
  );
}

async function importCountry(
  db: PrismaClient,
  country: string,
  local: boolean,
) {
  if (!EXTRACTS[country]) throw new Error(`Unknown country: ${country}`);
  const source = local ? extractName(country) : await download(country);
  if (local && !existsSync(resolve(CACHE_DIR, source)))
    throw new Error(`${country}: no ${source} in ${CACHE_DIR}`);
  const timestamp = osmium(
    "fileinfo",
    "-g",
    "header.option.osmosis_replication_timestamp",
    source,
  );
  const { border } = EXTRACTS[country];
  if (border) cutOut(country, source, border);
  console.log(`${country}: extract of ${timestamp}; filtering`);
  osmium(
    "tags-filter",
    "--overwrite",
    "-o",
    `${country}-filtered.osm.pbf`,
    `${country}.osm.pbf`,
    ...osmiumFilterExpressions(country),
  );
  console.log(`${country}: exporting`);
  osmium(
    "export",
    "--overwrite",
    "-f",
    "geojsonseq",
    "--attributes",
    "type,id",
    "-o",
    `${country}.geojsonseq`,
    `${country}-filtered.osm.pbf`,
  );

  await db.$executeRaw`DELETE FROM osm_place WHERE country = ${country}`;
  await db.$executeRaw`DELETE FROM osm_city WHERE country = ${country}`;
  let places: ImportedPlace[] = [];
  let cities: ImportedCity[] = [];
  let read = 0;
  // A building can be in both exports (another relation references it);
  // the landmark pass adds only what the first one didn't.
  const seen = new Set<string>();
  const importExport = async (
    file: string,
    keep: (row: ImportedPlace) => boolean = () => true,
  ) => {
    const lines = createInterface({
      input: createReadStream(resolve(CACHE_DIR, file)),
      crlfDelay: Infinity,
    });
    for await (const raw of lines) {
      // GeoJSON text sequences start each record with an RS character.
      const line = raw.replace(/^\x1e/, "").trim();
      if (!line) continue;
      read++;
      const row = featureToRow(JSON.parse(line) as ExportedFeature, country);
      if (row?.table === "place" && !seen.has(row.row.id) && keep(row.row)) {
        seen.add(row.row.id);
        places.push(row.row);
      } else if (row?.table === "city" && !seen.has(row.row.id)) {
        seen.add(row.row.id);
        cities.push(row.row);
      }
      if (places.length >= INSERT_BATCH) {
        await insertPlaces(db, country, places);
        places = [];
      }
      if (cities.length >= INSERT_BATCH) {
        await insertCities(db, country, cities);
        cities = [];
      }
    }
  };
  await importExport(`${country}.geojsonseq`);
  if (LANDMARK_COUNTRIES.includes(country)) {
    console.log(`${country}: filtering known buildings (ADR-0043)`);
    let input = `${country}.osm.pbf`;
    for (const [i, expression] of LANDMARK_FILTER_PASSES.entries()) {
      const output = `${country}-landmarks-${i}.osm.pbf`;
      osmium("tags-filter", "--overwrite", "-o", output, input, expression);
      input = output;
    }
    osmium(
      "export",
      "--overwrite",
      "-f",
      "geojsonseq",
      "--attributes",
      "type,id",
      "-o",
      `${country}-landmarks.geojsonseq`,
      input,
    );
    await importExport(`${country}-landmarks.geojsonseq`, (row) =>
      row.categories.includes("landmarks"),
    );
  }
  const named = Object.keys(NAMED_SIGHTS[country] ?? {});
  if (named.length > 0) {
    exportNamedSights(country, named);
    await importExport(`${country}-named.geojsonseq`, (row) =>
      named.includes(row.id),
    );
    const missing = named.filter((id) => !seen.has(id));
    console.log(
      `${country}: ${named.length - missing.length} of ${named.length} named sights found`,
    );
    if (missing.length > 0)
      console.warn(
        `${country}: NAMED_SIGHTS ids to update, no longer a named place in the extract: ${missing.join(", ")}`,
      );
  }
  if (places.length) await insertPlaces(db, country, places);
  if (cities.length) await insertCities(db, country, cities);
  await db.$executeRaw`INSERT INTO osm_import (country, extract_timestamp) VALUES (${country}, ${timestamp})
    ON CONFLICT (country) DO UPDATE SET extract_timestamp = EXCLUDED.extract_timestamp, imported_at = now()`;
  const [{ count }] = await db.$queryRaw<{ count: number }[]>`
    SELECT count(*)::int AS count FROM osm_place WHERE country = ${country}`;
  console.log(`${country}: ${read} features read, ${count} places imported`);
}

async function stats(db: PrismaClient) {
  const rows = await db.$queryRaw<
    {
      country: string;
      category: string;
      places: number;
      wikidata: number;
      traditional: number;
      any_chinese: number;
    }[]
  >`
    SELECT country, category, count(*)::int AS places,
      count(*) FILTER (WHERE tags ? 'wikidata')::int AS wikidata,
      count(*) FILTER (WHERE names ?| ARRAY['name:zh-Hant','name:zh-TW','name:zh-HK'])::int AS traditional,
      count(*) FILTER (WHERE names ?| ARRAY['name:zh-Hant','name:zh-TW','name:zh-HK','name:zh'])::int AS any_chinese
    FROM osm_place, unnest(categories) AS category
    GROUP BY country, category ORDER BY country, places DESC`;
  console.log(
    "country | category | places | with wikidata | Traditional name | any Chinese name",
  );
  for (const r of rows)
    console.log(
      `${r.country} | ${r.category} | ${r.places} | ${r.wikidata} | ${r.traditional} | ${r.any_chinese}`,
    );
  const totals = await db.$queryRaw<{ country: string; places: number }[]>`
    SELECT country, count(*)::int AS places FROM osm_place GROUP BY country ORDER BY country`;
  for (const t of totals)
    console.log(`${t.country}: ${t.places} places in all`);
  const known = Object.keys(CATEGORY_TAGS).join(", ");
  console.log(`categories: ${known}`);
}

async function main() {
  const argv = process.argv.slice(2);
  const local = argv.includes("--local");
  const args = argv.filter((a) => a !== "--local");
  if (args.length === 0)
    throw new Error(
      "Usage: osm-import <jp|kr|th|vn|sg|my|hk|mo|tw|cz|it|gb|ch>... [--local] | stats",
    );
  mkdirSync(CACHE_DIR, { recursive: true });
  const db = await ensureDatabase();
  try {
    if (args[0] === "stats") await stats(db);
    else for (const country of args) await importCountry(db, country, local);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
