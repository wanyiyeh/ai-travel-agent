/**
 * PLAN-009 (#457): Chinese names for the imported OpenStreetMap places.
 *
 *   npm run osm-names -- wikidata          fetch sitelinks, Chinese labels and
 *                                          coordinates (ADR-0030) into travel_osm
 *                                          (free, one request a second, skips
 *                                          what's already there)
 *   npm run osm-names -- export            write the places still without a Traditional
 *                                          name, best known first, one CSV per country
 *   npm run osm-names -- check <file.csv>  check a finished translation file
 *
 * The lists go to eval-results/osm-names/ (not in git), in the order to
 * translate them (src/lib/osm/translationPriority.ts): the budget runs out
 * before the list does. A translation file has the
 * columns id,name,zh,source,confident (src/lib/experimental/osmNames.ts).
 *
 * No Google, no Claude. Reads and writes only the throwaway local database.
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import { PrismaClient } from "@prisma/client";

import {
  checkTranslations,
  CSV_BOM,
  NAME_TASK_COLUMNS,
  parseCsv,
  toCsv,
} from "@/lib/experimental/osmNames";
import {
  createWikidataCoordsFetcher,
  createWikidataInfoFetcher,
  WIKIDATA_BATCH_SIZE,
} from "@/lib/experimental/wikidataSitelinks";
import {
  sortForTranslation,
  UNREADABLE_NAME,
} from "@/lib/osm/translationPriority";

import { OSM_DB_URL } from "./lib/osmDb";
import { loadNameTasks } from "./lib/osmNameTasks";

const OUT_DIR = join("eval-results", "osm-names");
const MAX_ERRORS_SHOWN = 50;
/** Wikidata turns requests away while its replicas lag, which can take a while. */
const WAIT_MS = 60_000;
const MAX_WAITS = 60;

const db = new PrismaClient({ datasources: { db: { url: OSM_DB_URL } } });

/**
 * Fetches `ids` from Wikidata batch by batch, waiting out a busy Wikidata,
 * and saves each batch, so running again picks up where a failure stopped.
 */
async function fetchInBatches<T>(
  what: string,
  ids: readonly string[],
  fetchBatch: (ids: string[]) => Promise<Map<string, T> | undefined>,
  save: (id: string, value: T) => Promise<unknown>,
) {
  console.log(`${what}: ${ids.length} items to fetch`);
  for (let i = 0; i < ids.length; i += WIKIDATA_BATCH_SIZE) {
    const batch = ids.slice(i, i + WIKIDATA_BATCH_SIZE);
    let got = await fetchBatch(batch);
    for (let wait = 1; !got && wait <= MAX_WAITS; wait++) {
      console.log(
        `Wikidata is busy or failing at ${i}; waiting (${wait}/${MAX_WAITS})`,
      );
      await new Promise((done) => setTimeout(done, WAIT_MS));
      got = await fetchBatch(batch);
    }
    if (!got) {
      throw new Error(`Wikidata failed at ${i}; run again to continue`);
    }
    for (const [id, value] of got) await save(id, value);
    if ((i / WIKIDATA_BATCH_SIZE) % 20 === 0)
      console.log(`${i + got.size}/${ids.length}`);
  }
}

async function fetchWikidata() {
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_wikidata (
    id text PRIMARY KEY, sitelinks int NOT NULL, zh_wiki boolean NOT NULL, zh_hant text, zh text)`;
  // ADR-0030: an item's coordinates, to check it names the place itself.
  // An empty array is an item without any (an organisation, a brand).
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_wikidata_coords (
    id text PRIMARY KEY, coords jsonb NOT NULL)`;

  const missingInfo = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT tags->>'wikidata' AS id FROM osm_place
    WHERE tags ? 'wikidata' AND tags->>'wikidata' NOT IN (SELECT id FROM osm_wikidata) ORDER BY 1`;
  await fetchInBatches(
    "sitelinks and labels",
    missingInfo.map((m) => m.id),
    createWikidataInfoFetcher(),
    (
      id,
      w,
    ) => db.$executeRaw`INSERT INTO osm_wikidata VALUES (${id}, ${w.sitelinks}, ${w.zhWiki}, ${w.zhHant ?? null}, ${w.zh ?? null})
      ON CONFLICT (id) DO NOTHING`,
  );

  const missingCoords = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT tags->>'wikidata' AS id FROM osm_place
    WHERE tags ? 'wikidata' AND tags->>'wikidata' NOT IN (SELECT id FROM osm_wikidata_coords) ORDER BY 1`;
  await fetchInBatches(
    "coordinates",
    missingCoords.map((m) => m.id),
    createWikidataCoordsFetcher(),
    (
      id,
      coords,
    ) => db.$executeRaw`INSERT INTO osm_wikidata_coords VALUES (${id}, ${JSON.stringify(coords)}::jsonb)
      ON CONFLICT (id) DO NOTHING`,
  );
  console.log("done");
}

/** The translation list, in translation order, one CSV per country. */
async function exportTasks() {
  const tasks = await loadNameTasks(db);
  mkdirSync(OUT_DIR, { recursive: true });
  for (const country of new Set(tasks.map((t) => t.country))) {
    const rows = sortForTranslation(tasks.filter((t) => t.country === country));
    const file = join(OUT_DIR, `todo-${country}.csv`);
    writeFileSync(file, CSV_BOM + toCsv(rows, [...NAME_TASK_COLUMNS, "tier"]));
    console.log(`${file}: ${rows.length} places`);
    for (let tier = 1; tier <= 6; tier++) {
      const inTier = rows.filter((t) => t.tier === tier);
      const ai = inTier.filter(
        (t) => !t.zh_hint && UNREADABLE_NAME.test(t.name),
      );
      console.log(
        `  tier ${tier}: ${inTier.length} places; needing AI ${ai.length} ` +
          `(${new Set(ai.map((t) => `${t.group}|${t.name}`)).size} distinct names)`,
      );
    }
  }
}

function check(file: string | undefined) {
  if (!file) throw new Error("Usage: osm-names check <file.csv>");
  const rows = parseCsv(readFileSync(file, "utf8"));
  const lists = readdirSync(OUT_DIR)
    .filter((f) => /^todo-.+\.csv$/.test(f))
    .map((f) => parseCsv(readFileSync(join(OUT_DIR, f), "utf8")));
  // A file covers the countries its ids come from.
  const ids = new Set(rows.map((r) => r.id));
  const tasks = lists
    .filter((list) => list.some((t) => ids.has(t.id)))
    .flat()
    .map((t) => ({ id: t.id, name: t.name, sitelinks: Number(t.sitelinks) }));
  const { errors, coverage, ok } = checkTranslations(tasks, rows);
  for (const e of errors.slice(0, MAX_ERRORS_SHOWN)) console.log(`- ${e}`);
  if (errors.length > MAX_ERRORS_SHOWN)
    console.log(`... and ${errors.length - MAX_ERRORS_SHOWN} more`);
  const share = ({ done, total }: { done: number; total: number }) =>
    `${done}/${total} (${total ? ((100 * done) / total).toFixed(1) : "100"}%)`;
  console.log(`errors: ${errors.length}`);
  console.log(
    `well-known places named: ${share(coverage.known)}; others: ${share(coverage.other)}`,
  );
  console.log(ok ? "READY to package" : "NOT ready");
  if (!ok) process.exitCode = 1;
}

async function main() {
  const [command, file] = process.argv.slice(2);
  if (command === "wikidata") await fetchWikidata();
  else if (command === "export") await exportTasks();
  else if (command === "check") check(file);
  else throw new Error("Usage: osm-names wikidata | export | check <file.csv>");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
