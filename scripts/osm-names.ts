/**
 * PLAN-009 (#457): Chinese names for the imported OpenStreetMap places.
 *
 *   npm run osm-names -- wikidata [country]
 *                                          fetch sitelinks, Chinese labels and
 *                                          coordinates (ADR-0030) into travel_osm
 *                                          (free, one request a second, skips
 *                                          what's already there); every imported
 *                                          country unless one is given
 *   npm run osm-names -- export            write the places still without a Traditional
 *                                          name, best known first, one CSV per country
 *   npm run osm-names -- check <file.csv>  check a finished translation file
 *   npm run osm-names -- batches <country> [--city=曼谷]
 *                                          ADR-0052: the well-known places around
 *                                          the popular cities still without a name,
 *                                          in batches for a Claude Code session
 *   npm run osm-names -- import <folder>   the session's replies, merged into
 *                                          .cache/osm/names/<country>.csv
 *
 * The lists go to eval-results/osm-names/ (not in git), in the order to
 * translate them (src/lib/osm/translationPriority.ts): the budget runs out
 * before the list does. A translation file has the
 * columns id,name,zh,source,confident (src/lib/experimental/osmNames.ts).
 *
 * No Google, no Claude. Reads and writes only the throwaway local database.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "fs";
import { dirname, join } from "path";

import { PrismaClient } from "@prisma/client";

import {
  checkTranslations,
  CSV_BOM,
  NAME_TASK_COLUMNS,
  parseCsv,
  toCsv,
  TRANSLATION_COLUMNS,
  type Translation,
} from "@/lib/experimental/osmNames";
import {
  createWikidataCoordsFetcher,
  createWikidataInfoFetcher,
  WIKIDATA_BATCH_SIZE,
} from "@/lib/experimental/wikidataSitelinks";
import {
  importNames,
  inNameScope,
  mergeNames,
  nameBatchText,
  nameExportSchema,
  nameReplySchema,
  NAMES_PER_BATCH,
  SESSION_NAMED_COUNTRIES,
  type NameExport,
} from "@/lib/experimental/nameBatches";
import {
  sortForTranslation,
  UNREADABLE_NAME,
} from "@/lib/osm/translationPriority";

import { OSM_DB_URL } from "./lib/osmDb";
import {
  loadAlwaysNamed,
  loadPopularCities,
  loadRequiredNames,
  sessionNamesFile,
} from "./lib/osmNameScope";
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

async function fetchWikidata(country?: string) {
  if (country !== undefined) {
    const found = await db.$queryRaw<unknown[]>`
      SELECT 1 FROM osm_place WHERE country = ${country} LIMIT 1`;
    if (found.length === 0)
      throw new Error(`No places imported for "${country}"`);
  }
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_wikidata (
    id text PRIMARY KEY, sitelinks int NOT NULL, zh_wiki boolean NOT NULL, zh_hant text, zh text)`;
  // ADR-0030: an item's coordinates, to check it names the place itself.
  // An empty array is an item without any (an organisation, a brand).
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_wikidata_coords (
    id text PRIMARY KEY, coords jsonb NOT NULL)`;

  const missingInfo = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT tags->>'wikidata' AS id FROM osm_place
    WHERE (${country ?? null}::text IS NULL OR country = ${country ?? null})
      AND tags ? 'wikidata' AND tags->>'wikidata' NOT IN (SELECT id FROM osm_wikidata) ORDER BY 1`;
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
    WHERE (${country ?? null}::text IS NULL OR country = ${country ?? null})
      AND tags ? 'wikidata' AND tags->>'wikidata' NOT IN (SELECT id FROM osm_wikidata_coords) ORDER BY 1`;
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

const EXPORT_FILE = "export.json";
const REPLY_FILE = /^batch-\d+\.json$/;
const BATCH_FILE = /^batch-\d+\.md$/;

function readNames(country: string): Translation[] {
  const file = sessionNamesFile(country);
  return existsSync(file)
    ? (parseCsv(readFileSync(file, "utf8")) as Translation[])
    : [];
}

async function exportBatches(country: string | undefined, cityName?: string) {
  if (!country || !SESSION_NAMED_COUNTRIES.includes(country))
    throw new Error(
      `osm-names batches <${SESSION_NAMED_COUNTRIES.join("|")}> [--city=<name>]`,
    );
  const cities = await loadPopularCities(db, country);
  const chosen = cityName ? cities.filter((c) => c.name === cityName) : cities;
  if (chosen.length === 0)
    throw new Error(
      `--city must be one of ${cities.map((c) => c.name).join(", ")}`,
    );
  const tasks = await loadNameTasks(db, country);
  const always = await loadAlwaysNamed(db, country);
  const current = new Map(tasks.map((t) => [t.id, t]));
  const answered = new Set(
    mergeNames(readNames(country), [], current).map((r) => r.id),
  );
  for (const popular of cities) {
    const { name, city } = popular;
    const near = tasks.filter((t) => inNameScope(t, [popular], always));
    console.log(
      `${name} (${city.name}, ${city.lat},${city.lng}): ${near.length} places, ` +
        `${near.filter((t) => t.zh_hint).length} with a Chinese hint, ` +
        `${near.filter((t) => !answered.has(t.id)).length} to write`,
    );
  }
  const todo = tasks
    .filter((t) => inNameScope(t, chosen, always) && !answered.has(t.id))
    .sort((a, b) => b.sitelinks - a.sitelinks || a.id.localeCompare(b.id));
  if (todo.length === 0) {
    console.log("nothing to write");
    return;
  }
  const dir = join(OUT_DIR, `batches-${country}`);
  mkdirSync(dir, { recursive: true });
  const existing = readdirSync(dir);
  // The new batches reuse the names, so old replies would pass for theirs.
  if (existing.some((name) => REPLY_FILE.test(name)))
    throw new Error(
      `${dir} still has replies: import them, then move or delete the folder`,
    );
  for (const name of existing)
    if (BATCH_FILE.test(name)) unlinkSync(join(dir, name));
  let batches = 0;
  for (let i = 0; i < todo.length; i += NAMES_PER_BATCH) {
    const name = `batch-${String(++batches).padStart(3, "0")}`;
    writeFileSync(
      join(dir, `${name}.md`),
      nameBatchText(todo.slice(i, i + NAMES_PER_BATCH), `${name}.json`),
    );
  }
  const asked: NameExport = {
    country,
    names: Object.fromEntries(todo.map((t) => [t.id, t.name])),
  };
  writeFileSync(join(dir, EXPORT_FILE), JSON.stringify(asked));
  console.log(
    `exported ${todo.length} places in ${batches} batches to ${dir}; ` +
      "write each batch's reply beside it, then run osm-names import",
  );
}

async function importBatches(dir: string | undefined) {
  if (!dir) throw new Error("Usage: osm-names import <folder>");
  const readJson = (name: string): unknown =>
    JSON.parse(readFileSync(join(dir, name), "utf8").replace(/^\uFEFF/, ""));
  const asked = nameExportSchema.parse(readJson(EXPORT_FILE));
  const files = readdirSync(dir)
    .filter((name) => REPLY_FILE.test(name))
    .sort();
  if (files.length === 0) throw new Error(`${dir} has no batch-*.json replies`);
  const tasks = await loadNameTasks(db, asked.country);
  const current = new Map(tasks.map((t) => [t.id, t]));
  const added: Translation[] = [];
  let rejectedCount = 0;
  for (const name of files) {
    let reply;
    try {
      reply = nameReplySchema.parse(readJson(name));
    } catch (err) {
      console.log(`- ${name}: not a valid reply, skipped: ${err}`);
      process.exitCode = 1;
      continue;
    }
    const { accepted, rejected } = importNames(reply, asked.names, current);
    added.push(...accepted);
    for (const r of rejected) console.log(`- ${name} ${r.id}: ${r.reason}`);
    rejectedCount += rejected.length;
  }
  const rows = mergeNames(readNames(asked.country), added, current);
  const out = sessionNamesFile(asked.country);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, CSV_BOM + toCsv(rows, TRANSLATION_COLUMNS));
  const got = new Set(added.map((r) => r.id));
  console.log(
    `imported ${got.size} (${added.filter((r) => !r.zh).length} left without a Chinese name), ` +
      `rejected ${rejectedCount}; ` +
      `${Object.keys(asked.names).filter((id) => !got.has(id)).length} exported places unanswered`,
  );
  const required = await loadRequiredNames(db, asked.country, tasks);
  const report = checkTranslations(tasks, rows, required);
  for (const e of report.errors.slice(0, MAX_ERRORS_SHOWN))
    console.log(`- ${e}`);
  const have = new Set(rows.map((r) => r.id));
  const left = [...(required ?? [])].filter((id) => !have.has(id)).length;
  console.log(
    `${out}: ${rows.length} rows; ${left} places still to ask about; ` +
      (report.ok ? "READY to package" : "NOT ready"),
  );
}

async function main() {
  const [command, file] = process.argv.slice(2);
  if (command === "wikidata") await fetchWikidata(file);
  else if (command === "export") await exportTasks();
  else if (command === "check") check(file);
  else if (command === "batches")
    await exportBatches(
      file,
      process.argv
        .find((a) => a.startsWith("--city="))
        ?.slice("--city=".length),
    );
  else if (command === "import") await importBatches(file);
  else
    throw new Error(
      "Usage: osm-names wikidata [country] | export | check <file.csv> | batches <country> [--city=<name>] | import <folder>",
    );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
