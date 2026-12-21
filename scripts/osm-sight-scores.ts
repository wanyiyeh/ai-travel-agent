/**
 * PLAN-009 (#457): Claude scores a city's best covered OpenStreetMap sights,
 * one request per city. The scores are kept in travel_osm, and
 * `npm run osm-quality-gate -- --claude-scores` ranks by them.
 *
 *   npm run osm-sight-scores                      show what would be sent, free
 *   npm run osm-sight-scores -- --yes             REAL Claude, one call per city
 *   npm run osm-sight-scores -- --city=tokyo      tokyo or seoul; default both
 *
 * REAL Claude calls with --yes: confirm before running (CLAUDE.md R1). A
 * city already scored is skipped; delete its osm_sight_score rows to redo it.
 * Only OpenStreetMap names and kinds are sent. No Google.
 */

import { readFileSync } from "fs";
import { resolve } from "path";

import { PrismaClient } from "@prisma/client";

import { CITIES } from "@/lib/experimental/evalCities";
import type { OsmPlace } from "@/lib/experimental/osmGoogleFetch";
import type { WikidataInfo } from "@/lib/experimental/wikidataSitelinks";

import { OSM_DB_URL } from "./lib/osmDb";

try {
  const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
  for (const line of envContent.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch {}
const LOCAL_DB = "postgresql://travel:travel@localhost:5432";
// Set before anything imports src/lib/db.ts.
process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_app`;
process.env.SHARED_STATE = "memory";
delete process.env.MOCK_AI;

const CITY_NAMES: Record<string, string> = { tokyo: "東京", seoul: "首爾" };
const TOP_SHOWN = 40;

async function main() {
  const run = process.argv.includes("--yes");
  const only = process.argv
    .find((a) => a.startsWith("--city="))
    ?.slice("--city=".length);
  const cities = CITIES.filter(
    (c) => CITY_NAMES[c.key] && (!only || c.key === only),
  );
  if (cities.length === 0)
    throw new Error(
      `--city must be one of ${Object.keys(CITY_NAMES).join(", ")}`,
    );

  const { displayNameOf } = await import("@/lib/experimental/osmGoogleFetch");
  const { scoreSights, sightScoresPrompt, sightShortlist } =
    await import("@/lib/experimental/osmSightScores");
  const { llmModel } = await import("@/lib/llm");
  const { runMetered } = await import("@/lib/usageMeter");
  const { prisma } = await import("@/lib/db");
  const db = new PrismaClient({
    datasources: { db: { url: OSM_DB_URL } },
  });
  try {
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS osm_sight_score (
      city text, id text, score int NOT NULL, same_as text, PRIMARY KEY (city, id))`;
    const places = await db.$queryRaw<OsmPlace[]>`
      SELECT id, lat, lng, names, kind, tags FROM osm_place WHERE tags ? 'wikidata'`;
    const rows = await db.$queryRaw<
      { id: string; sitelinks: number; zh_wiki: boolean }[]
    >`SELECT id, sitelinks, zh_wiki FROM osm_wikidata`;
    const info = new Map<string, WikidataInfo>(
      rows.map((r) => [r.id, { sitelinks: r.sitelinks, zhWiki: r.zh_wiki }]),
    );
    for (const city of cities) {
      const name = CITY_NAMES[city.key];
      const shortlist = sightShortlist(places, info, city.center);
      const prompt = sightScoresPrompt(name, shortlist);
      console.log(
        `\n## ${city.key}: ${shortlist.length} sights, ${prompt.length} characters, 1 call to ${llmModel()}`,
      );
      const [{ count }] = await db.$queryRaw<{ count: number }[]>`
        SELECT count(*)::int AS count FROM osm_sight_score WHERE city = ${city.key}`;
      if (count > 0) {
        console.log(`already scored (${count}); skipped`);
        continue;
      }
      if (!run) {
        console.log(prompt);
        continue;
      }
      const scores = await runMetered(`osm-sight-scores ${city.key}`, () =>
        scoreSights(name, shortlist),
      );
      await db.$transaction(
        [...scores].map(
          ([id, s]) =>
            db.$executeRaw`INSERT INTO osm_sight_score VALUES (${city.key}, ${id}, ${s.score}, ${s.sameAs ?? null})`,
        ),
      );
      const nameOf = new Map(
        shortlist.map((p) => [p.tags.wikidata, displayNameOf(p)]),
      );
      console.log(`scored ${scores.size}/${shortlist.length}`);
      for (const [id, s] of [...scores]
        .sort((a, b) => b[1].score - a[1].score)
        .slice(0, TOP_SHOWN))
        console.log(`${s.score} ${nameOf.get(id)}`);
      for (const [id, s] of scores)
        if (s.sameAs)
          console.log(`same: ${nameOf.get(id)} = ${nameOf.get(s.sameAs)}`);
    }
  } finally {
    await db.$disconnect();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
