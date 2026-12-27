/**
 * PLAN-010 (#474, ADR-0031): Claude scores each listed city's best sights
 * (SCORED_CITIES in src/lib/osm/sightScores.ts), one request per city, and
 * the scores are written into the packaged place file. Run after
 * `npm run osm-package`; a repackage of the same version takes the kept
 * scores without calling Claude.
 *
 *   npm run osm-score -- <country>                  free: cities, list sizes and the cost
 *   npm run osm-score -- <country> --show=<city>    free: also print that city's request
 *   npm run osm-score -- <country> --yes            REAL Claude, one call per city not yet scored
 *
 * REAL Claude with --yes: confirm before running (CLAUDE.md R1); the free
 * run prints the estimate to confirm. Scores are kept in
 * .cache/osm/sight-scores/<country>-<version>.json (not in git); a city
 * already there is not asked again (delete it from the file to redo it).
 * Every run with kept scores writes them into .cache/osm/packages/<country>-
 * <version>.json.br. Only OpenStreetMap names and kinds are sent. No Google,
 * no upload.
 *
 * Then, for a scored city not asked yet, one more request: which of its
 * district sights and plain attractions are mainly an evening out
 * (ADR-0035, nightDistricts.ts).
 * Kept in the same cache file (nightAsked on the city, night on the score).
 */

import { existsSync, readFileSync, writeFileSync } from "fs";
import { join, resolve } from "path";

import {
  decodePlaceFile,
  encodePlaceFile,
  placeFileName,
} from "@/lib/osm/placeFile";
import { localPlaceFileReader } from "@/lib/osm/placeFileStore";
import {
  NIGHT_DISTRICTS_SYSTEM,
  nightDistrictShortlist,
  nightDistrictsPrompt,
  NightDistrictsReplySchema,
  readNightDistricts,
} from "@/lib/osm/nightDistricts";
import { displayNameOf } from "@/lib/osm/placeSearch";
import {
  ALWAYS_SCORED,
  namesByItem,
  readSightScores,
  scoredCitiesIn,
  SIGHT_SCORES_SYSTEM,
  sightScoresPrompt,
  SightScoresReplySchema,
  sightShortlist,
} from "@/lib/osm/sightScores";

import { LOCAL_POSTGRES } from "./lib/osmDb";
import { NO_EXPORT_NOTE, withPartOf } from "./lib/osmPartOf";
import {
  loadSightScoreCache,
  saveSightScoreCache,
  sightScoreCachePath,
  withCachedScores,
} from "./lib/osmSightScoreCache";

try {
  const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
  for (const line of envContent.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch {}
// The usage meter writes a row per metered run: the local app database,
// never Neon. Set before anything imports src/lib/db.ts.
process.env.DATABASE_URL = `${LOCAL_POSTGRES}/travel`;
process.env.SHARED_STATE = "memory";
delete process.env.MOCK_AI;

const PACKAGE_DIR = join(".cache", "osm", "packages");
// claude-haiku-5-5 list prices per million tokens (claude-api reference,
// 2026-11).
const INPUT_USD_PER_MTOK = 0.1;
const OUTPUT_USD_PER_MTOK = 0.5;
// A Chinese, Japanese or Korean character is about a token, other text about
// three and a half characters a token; an answer is about 16 tokens a place.
const ASCII_CHARS_PER_TOKEN = 3.5;
const OUTPUT_TOKENS_PER_PLACE = 16;
/** The night step's answer is shorter: a number and a boolean. */
const OUTPUT_TOKENS_PER_DISTRICT = 10;
/** A guess at the thinking a request adds, for the estimate's upper end. */
const THINKING_TOKENS_GUESS = 4000;
const TOP_SHOWN = 15;

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

function estimateTokens(text: string): number {
  const cjk = (text.match(/[　-鿿가-힯]/g) ?? []).length;
  return Math.round(cjk + (text.length - cjk) / ASCII_CHARS_PER_TOKEN);
}

const usd = (input: number, output: number) =>
  (input * INPUT_USD_PER_MTOK + output * OUTPUT_USD_PER_MTOK) / 1e6;

async function main() {
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country)
    throw new Error("Usage: osm-score <country> [--show=<city>] [--yes]");
  const yes = process.argv.includes("--yes");
  const show = arg("show");

  const file = decodePlaceFile(
    await localPlaceFileReader(PACKAGE_DIR)(country),
  );
  const out = join(PACKAGE_DIR, placeFileName(country, file.version));
  if (!existsSync(out)) throw new Error(`${out} is not the newest place file`);
  const cache = loadSightScoreCache(country, file.version);

  const { found, missing } = scoredCitiesIn(country, file.cities);
  for (const name of missing) console.log(`- ${name}: city not found; skipped`);
  const itemNames = namesByItem(file.places);
  const todo = [];
  let inTokens = 0;
  let outTokens = 0;
  for (const { name, city } of found) {
    const shortlist = sightShortlist(file.places, city, ALWAYS_SCORED[country]);
    const prompt = sightScoresPrompt(name, shortlist, itemNames);
    const known = shortlist.filter((p) => p.sitelinks).length;
    const kept = cache.cities[name];
    console.log(
      `${name} (${city.id}): ${shortlist.length} sights, ${known} with Wikidata` +
        (kept ? `; scored already (${Object.keys(kept.scores).length})` : ""),
    );
    if (name === show) console.log(prompt);
    if (kept) continue;
    todo.push({ name, city, shortlist, prompt });
    inTokens += estimateTokens(SIGHT_SCORES_SYSTEM + prompt);
    outTokens += shortlist.length * OUTPUT_TOKENS_PER_PLACE;
  }

  const thinking = todo.length * THINKING_TOKENS_GUESS;
  console.log(
    `\n${country} ${file.version}: ${todo.length} requests to make, ` +
      `about ${inTokens} input and ${outTokens} output tokens, ` +
      `US$${usd(inTokens, outTokens).toFixed(3)}; with thinking up to ` +
      `US$${usd(inTokens, outTokens + thinking).toFixed(3)}`,
  );

  if (yes && todo.length > 0) {
    const { generateObject, llmModel } = await import("@/lib/llm");
    const { mockSightScoresReply } = await import("@/lib/mockAi");
    const { runMetered } = await import("@/lib/usageMeter");
    const { prisma } = await import("@/lib/db");
    try {
      for (const { name, city, shortlist, prompt } of todo) {
        const reply = await runMetered(`osm-score ${country} ${name}`, () =>
          generateObject({
            system: SIGHT_SCORES_SYSTEM,
            user: prompt,
            schema: SightScoresReplySchema,
            effort: "medium",
            mock: () => mockSightScoresReply(shortlist.length),
          }),
        );
        const scores = readSightScores(shortlist, reply);
        cache.cities[name] = {
          cityId: city.id,
          model: llmModel(),
          center: { lat: city.lat, lng: city.lng },
          scores: Object.fromEntries(scores),
        };
        // Kept after every city, so a failure later doesn't pay for it again.
        saveSightScoreCache(cache);

        const nameOf = new Map(shortlist.map((p) => [p.id, displayNameOf(p)]));
        console.log(`\n## ${name}: scored ${scores.size}/${shortlist.length}`);
        for (const [id, s] of [...scores]
          .sort((a, b) => b[1].score - a[1].score)
          .slice(0, TOP_SHOWN))
          console.log(`${s.score} ${nameOf.get(id)}`);
        for (const [id, s] of scores)
          if (s.sameAs)
            console.log(`same: ${nameOf.get(id)} = ${nameOf.get(s.sameAs)}`);
      }
    } finally {
      await prisma.$disconnect();
    }
  } else if (todo.length > 0) {
    console.log("Free run: nothing sent. Add --yes to score (REAL Claude).");
  }

  if (Object.keys(cache.cities).length === 0) return;
  await markNightDistricts(country, file.places, found, cache, yes);
  const applied = withCachedScores(file.places, cache);
  // Which sights are part of another depends on the scores (#656).
  const inside = await withPartOf(country, applied.places);
  console.log(inside?.summary ?? NO_EXPORT_NOTE);
  const data = encodePlaceFile({
    ...file,
    places: inside?.places ?? applied.places,
  });
  if (decodePlaceFile(data).places.length !== file.places.length)
    throw new Error("The scored file does not read back the same");
  writeFileSync(out, data);
  console.log(
    `${out}: ${applied.scored} places scored from ${applied.cities} cities ` +
      `(${sightScoreCachePath(country, file.version)})`,
  );
}

/**
 * ADR-0035: asks, for each scored city not asked yet, which of its night
 * candidates (district sights, plain attractions) are night ones, and marks
 * them on every city's score of that place (scores are merged by the
 * nearest city). A city without candidates is
 * marked asked without a request.
 */
async function markNightDistricts(
  country: string,
  places: Parameters<typeof withCachedScores>[0],
  found: ReturnType<typeof scoredCitiesIn>["found"],
  cache: ReturnType<typeof loadSightScoreCache>,
  yes: boolean,
): Promise<void> {
  const scored = withCachedScores(places, cache).places;
  const todo = [];
  let inTokens = 0;
  let outTokens = 0;
  for (const { name, city } of found) {
    const kept = cache.cities[name];
    if (!kept || kept.nightAsked) continue;
    const shortlist = nightDistrictShortlist(scored, city);
    if (shortlist.length === 0) {
      kept.nightAsked = true;
      continue;
    }
    const prompt = nightDistrictsPrompt(name, shortlist);
    console.log(`${name}: ${shortlist.length} night candidates to ask about`);
    todo.push({ name, shortlist, prompt });
    inTokens += estimateTokens(NIGHT_DISTRICTS_SYSTEM + prompt);
    outTokens += shortlist.length * OUTPUT_TOKENS_PER_DISTRICT;
  }
  saveSightScoreCache(cache);
  if (todo.length === 0) return;
  console.log(
    `\nnight districts: ${todo.length} requests to make, about ${inTokens} ` +
      `input and ${outTokens} output tokens, ` +
      `US$${usd(inTokens, outTokens).toFixed(3)}; with thinking up to ` +
      `US$${usd(inTokens, outTokens + todo.length * THINKING_TOKENS_GUESS).toFixed(3)}`,
  );
  if (!yes) {
    console.log("Free run: nothing sent. Add --yes to ask (REAL Claude).");
    return;
  }

  const { generateObject } = await import("@/lib/llm");
  const { mockNightDistrictsReply } = await import("@/lib/mockAi");
  const { runMetered } = await import("@/lib/usageMeter");
  const { prisma } = await import("@/lib/db");
  try {
    for (const { name, shortlist, prompt } of todo) {
      const reply = await runMetered(`osm-night ${country} ${name}`, () =>
        generateObject({
          system: NIGHT_DISTRICTS_SYSTEM,
          user: prompt,
          schema: NightDistrictsReplySchema,
          effort: "low",
          mock: () => mockNightDistrictsReply(shortlist.length),
        }),
      );
      const night = readNightDistricts(shortlist, reply);
      for (const c of Object.values(cache.cities)) {
        for (const id of night) {
          if (c.scores[id]) c.scores[id].night = true;
        }
      }
      cache.cities[name].nightAsked = true;
      // Kept after every city, so a failure later doesn't pay for it again.
      saveSightScoreCache(cache);
      const nameOf = new Map(shortlist.map((p) => [p.id, displayNameOf(p)]));
      console.log(
        `## ${name}: night ${night.size}/${shortlist.length}` +
          (night.size
            ? `: ${[...night].map((id) => nameOf.get(id)).join("、")}`
            : ""),
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
