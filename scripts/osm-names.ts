/**
 * PLAN-009 (#457): Chinese names for the imported OpenStreetMap places.
 *
 *   npm run osm-names -- wikidata          fetch sitelinks and Chinese labels into
 *                                          travel_osm_gate (free, one request a second,
 *                                          skips what's already there)
 *   npm run osm-names -- export            write the places still without a Traditional
 *                                          name, best known first, one CSV per country
 *   npm run osm-names -- check <file.csv>  check a finished translation file
 *
 * The lists go to eval-results/osm-names/ (not in git). They leave out
 * restaurants, cafés and shops: their sign is in the local language, and
 * only the few in an itinerary need a name. A translation file has the
 * columns id,name,zh,source,confident (src/lib/experimental/osmNames.ts).
 *
 * No Google, no Claude. Reads and writes only the throwaway local database.
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import { PrismaClient } from "@prisma/client";

import {
  checkTranslations,
  parseCsv,
  toCsv,
  type NameTask,
} from "@/lib/experimental/osmNames";
import {
  createWikidataInfoFetcher,
  WIKIDATA_BATCH_SIZE,
} from "@/lib/experimental/wikidataSitelinks";

const PLACES_DB = "postgresql://travel:travel@localhost:5432/travel_osm_gate";
const OUT_DIR = join("eval-results", "osm-names");
const TASK_COLUMNS = [
  "id",
  "country",
  "group",
  "sitelinks",
  "name",
  "name_en",
  "zh_hint",
  "hint_source",
  "lat",
  "lng",
] as const satisfies readonly (keyof NameTask)[];
/** Excel reads a UTF-8 file as Chinese only with this. */
const BOM = "﻿";
const MAX_ERRORS_SHOWN = 50;
/** Wikidata turns requests away while its replicas lag, which can take a while. */
const WAIT_MS = 60_000;
const MAX_WAITS = 60;

const db = new PrismaClient({ datasources: { db: { url: PLACES_DB } } });

async function fetchWikidata() {
  await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_wikidata (
    id text PRIMARY KEY, sitelinks int NOT NULL, zh_wiki boolean NOT NULL, zh_hant text, zh text)`;
  const missing = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT tags->>'wikidata' AS id FROM osm_place
    WHERE tags ? 'wikidata' AND tags->>'wikidata' NOT IN (SELECT id FROM osm_wikidata) ORDER BY 1`;
  const fetchInfo = createWikidataInfoFetcher();
  console.log(`${missing.length} items to fetch`);
  for (let i = 0; i < missing.length; i += WIKIDATA_BATCH_SIZE) {
    const ids = missing.slice(i, i + WIKIDATA_BATCH_SIZE).map((m) => m.id);
    let info = await fetchInfo(ids);
    for (let wait = 1; !info && wait <= MAX_WAITS; wait++) {
      console.log(
        `Wikidata is busy or failing at ${i}; waiting (${wait}/${MAX_WAITS})`,
      );
      await new Promise((done) => setTimeout(done, WAIT_MS));
      info = await fetchInfo(ids);
    }
    // Saved batch by batch, so running again picks up from here.
    if (!info) {
      throw new Error(`Wikidata failed at ${i}; run again to continue`);
    }
    for (const [id, w] of info) {
      await db.$executeRaw`INSERT INTO osm_wikidata VALUES (${id}, ${w.sitelinks}, ${w.zhWiki}, ${w.zhHant ?? null}, ${w.zh ?? null})
        ON CONFLICT (id) DO NOTHING`;
    }
    if ((i / WIKIDATA_BATCH_SIZE) % 20 === 0)
      console.log(`${i + info.size}/${missing.length}`);
  }
  console.log("done");
}

async function exportTasks() {
  const tasks = await db.$queryRaw<NameTask[]>`
    SELECT p.id, p.country,
      CASE WHEN p.categories && '{sights,worship,market}' OR p.kind ? 'historic' THEN 'sight'
           WHEN p.categories && '{lodging}' THEN 'lodging' ELSE 'station' END AS "group",
      COALESCE(w.sitelinks, 0)::int AS sitelinks,
      p.names->>'name' AS name, COALESCE(p.names->>'name:en', '') AS name_en,
      COALESCE(p.names->>'name:zh', w.zh_hant, w.zh, '') AS zh_hint,
      CASE WHEN p.names ? 'name:zh' THEN 'osm'
           WHEN COALESCE(w.zh_hant, w.zh) IS NOT NULL THEN 'wikidata' ELSE '' END AS hint_source,
      p.lat, p.lng
    FROM osm_place p LEFT JOIN osm_wikidata w ON w.id = p.tags->>'wikidata'
    WHERE NOT p.names ?| ARRAY['name:zh-Hant', 'name:zh-TW', 'name:zh-HK']
      AND (p.categories && '{sights,worship,market,lodging,stations}' OR p.kind ? 'historic')
    ORDER BY sitelinks DESC, p.id`;
  mkdirSync(OUT_DIR, { recursive: true });
  for (const country of new Set(tasks.map((t) => t.country))) {
    const rows = tasks.filter((t) => t.country === country);
    const file = join(OUT_DIR, `todo-${country}.csv`);
    writeFileSync(file, BOM + toCsv(rows, TASK_COLUMNS));
    const count = (f: (t: NameTask) => boolean) => rows.filter(f).length;
    console.log(
      `${file}: ${rows.length} places; well known ${count((t) => t.sitelinks > 0)}, ` +
        `with a Chinese name to convert ${count((t) => t.zh_hint !== "")}, ` +
        `distinct names without one ${new Set(rows.filter((t) => !t.zh_hint).map((t) => t.name)).size}`,
    );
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
