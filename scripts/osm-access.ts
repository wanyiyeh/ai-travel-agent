/**
 * PLAN-020 (#683, ADR-0065): Claude says whether an ordinary traveler can get
 * to the high-risk places (waterfalls, lakes, caves...) near the scored
 * cities, one request per city, and the answers are written into the packaged
 * place file. Run after `npm run osm-package`; a repackage of the same version
 * takes the kept answers without calling Claude.
 *
 *   npm run osm-access -- <country>                 free: cities, list sizes and the cost
 *   npm run osm-access -- <country> --show=<city>   free: also print that city's request
 *   npm run osm-access -- <country> --yes           REAL Claude, one call per city not yet asked
 *   npm run osm-access -- <country> --draft ...     the *-draft file, before the names are done
 *
 * REAL Claude with --yes: confirm before running (CLAUDE.md R1); the free run
 * prints the estimate to confirm. Answers are kept by Wikidata item in
 * .cache/osm/visitor-access/<country>-<version>.json (not in git); an item
 * already there is not asked again (delete it from the file to redo it), nor is
 * one the user corrected (src/lib/osm/visitorAccessOverrides.ts).
 * Every run with kept answers also writes <country>-<version>-review.csv
 * beside it for the user to check, set beside English Wikivoyage's listings:
 * those only point out answers that look wrong (free: the Wikimedia API,
 * pages kept in .cache/osm/wikivoyage/<country>/). Only OpenStreetMap names,
 * kinds and the nearest town are sent to Claude. No Google, no upload.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import { CSV_BOM, toCsv } from "@/lib/experimental/osmNames";
import {
  decodePlaceFile,
  encodePlaceFile,
  type PlaceFile,
} from "@/lib/osm/placeFile";
import { displayNameOf } from "@/lib/osm/placeSearch";
import { scoredCitiesIn } from "@/lib/osm/sightScores";
import {
  readVisitorAccess,
  VISITOR_ACCESS_SYSTEM,
  visitorAccessPrompt,
  VisitorAccessReplySchema,
} from "@/lib/osm/visitorAccess";
import {
  accessCandidateOf,
  accessReviewRows,
  accessTasksByCity,
  applyVisitorAccess,
  nearestTown,
  REVIEW_COLUMNS,
  type AccessTask,
} from "@/lib/osm/visitorAccessList";
import { wikivoyageListings } from "@/lib/osm/wikivoyageListings";

import {
  estimateTokens,
  THINKING_TOKENS_GUESS,
  usd,
} from "./lib/osmClaudeCost";
import { LOCAL_POSTGRES } from "./lib/osmDb";
import {
  ACCESS_DIR,
  answersOf,
  loadVisitorAccessCache,
  saveVisitorAccessCache,
  visitorAccessCachePath,
} from "./lib/osmVisitorAccessCache";
import {
  arg,
  loadDotEnv,
  WIKITEXT_DIR,
  writeFileMakingDir,
} from "./lib/ragFiles";
import { cachedPages, fetchPages, pageFileName } from "./lib/wikivoyageApi";

loadDotEnv();
// The usage meter writes a row per metered run: the local app database,
// never Neon. Set before anything imports src/lib/db.ts.
process.env.DATABASE_URL = `${LOCAL_POSTGRES}/travel`;
process.env.SHARED_STATE = "memory";
delete process.env.MOCK_AI;

const PACKAGE_DIR = join(".cache", "osm", "packages");
const WIKIVOYAGE_DIR = join(".cache", "osm", "wikivoyage");
/** A number, a word and mostly no months. */
const OUTPUT_TOKENS_PER_PLACE = 18;

/** The country's newest finished file, or its newest draft. */
function newestPackage(country: string, draft: boolean): string {
  const pattern = draft
    ? /^([a-z]{2})-\d{4}-\d{2}-\d{2}-draft\.json\.br$/
    : /^([a-z]{2})-\d{4}-\d{2}-\d{2}\.json\.br$/;
  const name = readdirSync(PACKAGE_DIR)
    .filter((n) => pattern.exec(n)?.[1] === country)
    .sort()
    .at(-1);
  if (!name)
    throw new Error(
      `No ${draft ? "draft " : ""}place file for ${country} in ${PACKAGE_DIR}`,
    );
  return join(PACKAGE_DIR, name);
}

/**
 * The listings of the scored cities' articles and of the towns nearest the
 * places. A page already kept, by this script or for the knowledge file, is
 * not fetched again.
 */
async function loadListings(
  country: string,
  file: PlaceFile,
  tasks: readonly AccessTask[],
) {
  const titles = new Set<string>();
  for (const { city } of scoredCitiesIn(country, file.cities).found)
    if (city.en) titles.add(city.en);
  for (const { place } of tasks) {
    const en = nearestTown(place, file.cities)?.en;
    if (en) titles.add(en);
  }
  const ownDir = join(WIKIVOYAGE_DIR, country);
  const ragDir = join(WIKITEXT_DIR, country);
  const missing = [...titles].filter(
    (t) =>
      !existsSync(join(ownDir, pageFileName(t))) &&
      !existsSync(join(ragDir, pageFileName(t))),
  );
  console.log(
    `Wikivoyage: ${titles.size} articles wanted, ${missing.length} to fetch`,
  );
  if (missing.length > 0)
    for (const page of await fetchPages(missing))
      writeFileMakingDir(
        join(ownDir, pageFileName(page.requested)),
        JSON.stringify(page),
      );
  const pages = [ownDir, ragDir]
    .filter((dir) => existsSync(dir))
    .flatMap(cachedPages);
  return pages.flatMap((p) => wikivoyageListings(p.title, p.content));
}

async function main() {
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country)
    throw new Error(
      "Usage: osm-access <country> [--draft] [--show=<city>] [--yes]",
    );
  const show = arg("show");
  const path = newestPackage(country, process.argv.includes("--draft"));
  const file = decodePlaceFile(readFileSync(path));
  const cache = loadVisitorAccessCache(country, file.version);

  const { found, missing } = scoredCitiesIn(country, file.cities);
  for (const name of missing) console.log(`- ${name}: city not found; skipped`);
  const byCity = accessTasksByCity(file.places, found);
  const answered = answersOf(cache);
  const todo = [];
  let inTokens = 0;
  let outTokens = 0;
  for (const [name, all] of byCity) {
    const tasks = all.filter(({ item }) => !answered.has(item));
    console.log(`${name}: ${all.length} places, ${tasks.length} to ask about`);
    if (tasks.length === 0) continue;
    const prompt = visitorAccessPrompt(
      tasks.map(({ place }) => accessCandidateOf(place, file.cities)),
    );
    if (name === show) console.log(prompt);
    todo.push({ name, tasks, prompt });
    inTokens += estimateTokens(VISITOR_ACCESS_SYSTEM + prompt);
    outTokens += tasks.length * OUTPUT_TOKENS_PER_PLACE;
  }
  const thinking = todo.length * THINKING_TOKENS_GUESS;
  console.log(
    `\n${path}: ${todo.length} requests to make, ` +
      `about ${inTokens} input and ${outTokens} output tokens, ` +
      `US$${usd(inTokens, outTokens).toFixed(3)}; with thinking up to ` +
      `US$${usd(inTokens, outTokens + thinking).toFixed(3)}`,
  );

  if (todo.length > 0 && process.argv.includes("--yes")) {
    const { generateObject, llmModel } = await import("@/lib/llm");
    const { mockVisitorAccessReply } = await import("@/lib/mockAi");
    const { runMetered } = await import("@/lib/usageMeter");
    const { prisma } = await import("@/lib/db");
    try {
      for (const { name, tasks, prompt } of todo) {
        const reply = await runMetered(`osm-access ${country} ${name}`, () =>
          generateObject({
            system: VISITOR_ACCESS_SYSTEM,
            user: prompt,
            schema: VisitorAccessReplySchema,
            // As tested in #679.
            effort: "medium",
            mock: () => mockVisitorAccessReply(tasks.length),
          }),
        );
        const answers = readVisitorAccess(tasks.length, reply);
        tasks.forEach(({ item, place }, i) => {
          cache.items[item] = {
            name: place.name,
            model: llmModel(),
            ...answers[i],
          };
        });
        // Kept after every city, so a failure later doesn't pay for it again.
        saveVisitorAccessCache(cache);
        const yes = tasks.filter((_, i) => answers[i].access === "yes");
        console.log(
          `## ${name}: ${yes.length}/${tasks.length} reachable` +
            (yes.length
              ? `: ${yes.map(({ place }) => displayNameOf(place)).join("、")}`
              : ""),
        );
      }
    } finally {
      await prisma.$disconnect();
    }
  } else if (todo.length > 0) {
    console.log("Free run: nothing sent. Add --yes to ask (REAL Claude).");
  }

  if (Object.keys(cache.items).length === 0) return;
  const places = applyVisitorAccess(file.places, answersOf(cache));
  const data = encodePlaceFile({ ...file, places });
  if (decodePlaceFile(data).places.length !== file.places.length)
    throw new Error("The file with the answers does not read back the same");
  writeFileSync(path, data);
  console.log(
    `${path}: ${places.filter((p) => p.access).length} places have an answer ` +
      `(${visitorAccessCachePath(country, file.version)})`,
  );

  const listings = await loadListings(
    country,
    file,
    [...byCity.values()].flat(),
  );
  const rows = accessReviewRows(byCity, places, file.cities, listings);
  const review = join(ACCESS_DIR, `${country}-${file.version}-review.csv`);
  writeFileMakingDir(review, CSV_BOM + toCsv(rows, REVIEW_COLUMNS));
  const count = (test: (r: (typeof rows)[number]) => boolean) =>
    rows.filter(test).length;
  console.log(
    `${review}: ${rows.length} places; ${count((r) => r.access === "yes")} yes ` +
      `(${count((r) => r.plannable === "yes")} with a position to arrive at), ` +
      `${count((r) => r.access === "no")} no, ` +
      `${count((r) => r.access === "unsure")} unsure; ` +
      `${count((r) => !!r.wikivoyage)} on Wikivoyage, ` +
      `${count((r) => !!r.mismatch)} of them not a yes`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
