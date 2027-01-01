/**
 * PLAN-014 (#548): build a country's knowledge file from English Wikivoyage.
 * Fetches the country article and the articles of the big and the popular
 * (SCORED_CITIES) cities in the country's OpenStreetMap place file (biggest
 * first), keeps the pages whose coordinates match the city, cuts their knowledge sections into pieces and
 * writes .cache/rag/knowledge/kb-<country>-<date>.json.br (not in git).
 * The raw pages are kept in .cache/rag/wikitext/<country>/ so the file can
 * be rebuilt offline.
 *
 *   npm run rag-fetch-wikivoyage -- jp                    fetch and build (free: Wikimedia API)
 *   npm run rag-fetch-wikivoyage -- jp --from-cache       rebuild from the kept pages, no network
 *   npm run rag-fetch-wikivoyage -- jp --min-population=300000
 *
 * Reads the newest finished place file in .cache/osm/packages (or
 * OSM_PLACE_FILE_DIR). No Claude, no Google, no upload. Requests go one at a
 * time with a pause, as Wikimedia asks of bots; WIKIMEDIA_USER_AGENT
 * overrides the generic user agent.
 */

import { join } from "path";

import { decodePlaceFile, type PackagedCity } from "@/lib/osm/placeFile";
import { localPlaceFileReader } from "@/lib/osm/placeFileStore";
import { scoredCitiesIn } from "@/lib/osm/sightScores";
import {
  encodeKnowledgeFile,
  knowledgeFileName,
} from "@/lib/rag/knowledgeFile";
import {
  articleTitle,
  buildKnowledgeFile,
  citiesToFetch,
  COUNTRY_ARTICLES,
  judgePage,
  MIN_CITY_POPULATION,
  type FetchedPage,
} from "@/lib/rag/wikivoyageArticles";

import {
  arg,
  KNOWLEDGE_DIR,
  loadDotEnv,
  WIKITEXT_DIR,
  writeFileMakingDir,
} from "./lib/ragFiles";
import { cachedPages, fetchPages, pageFileName } from "./lib/wikivoyageApi";

async function main() {
  loadDotEnv();
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country || !COUNTRY_ARTICLES[country])
    throw new Error(
      `Usage: rag-fetch-wikivoyage <${Object.keys(COUNTRY_ARTICLES).join("|")}>`,
    );
  const minPopulation = Number(arg("min-population") ?? MIN_CITY_POPULATION);

  const placeFile = decodePlaceFile(await localPlaceFileReader()(country));
  const popular = scoredCitiesIn(country, placeFile.cities);
  if (popular.missing.length)
    console.log(`  not in the place file: ${popular.missing.join(", ")}`);
  const cities = citiesToFetch(
    placeFile.cities,
    popular.found.map((f) => f.city),
    minPopulation,
  );
  const byName = new Map<string, PackagedCity>();
  for (const c of cities) {
    const title = articleTitle(country, c.en);
    if (!byName.has(title)) byName.set(title, c);
  }
  console.log(
    `${country}: ${byName.size} cities of ${minPopulation}+ people or popular in place file ${placeFile.version}`,
  );

  const pageDir = join(WIKITEXT_DIR, country);
  let pages: FetchedPage[];
  if (process.argv.includes("--from-cache")) {
    pages = cachedPages(pageDir);
  } else {
    pages = await fetchPages([COUNTRY_ARTICLES[country], ...byName.keys()]);
    for (const p of pages)
      writeFileMakingDir(
        join(pageDir, pageFileName(p.requested)),
        JSON.stringify(p),
      );
  }

  const kept: { page: FetchedPage; scope: "country" | "city" }[] = [];
  const asked = new Set(pages.map((p) => p.requested));
  const missing = [...byName.keys()].filter((name) => !asked.has(name));
  if (missing.length) console.log(`  no article: ${missing.join(", ")}`);
  for (const page of pages) {
    const verdict = judgePage(page, country, byName);
    if (verdict.keep) kept.push({ page, scope: verdict.scope });
    else console.log(`  dropped ${page.requested}: ${verdict.reason}`);
    // The chat looks articles up by title, so it wouldn't find this one.
    if (verdict.keep && page.title !== page.requested)
      console.log(
        `  ${page.requested} is titled ${page.title}: add it to ARTICLE_TITLES`,
      );
  }
  // The country article first, so its pieces come first in the file.
  kept.sort(
    (a, b) => Number(b.scope === "country") - Number(a.scope === "country"),
  );

  const version = new Date().toISOString().slice(0, 10);
  const file = buildKnowledgeFile(country, version, kept);
  const out = join(KNOWLEDGE_DIR, knowledgeFileName(country, version));
  writeFileMakingDir(out, encodeKnowledgeFile(file));

  console.log(
    `fetched ${pages.length} pages, kept ${file.articles.length} articles`,
  );
  console.log(`${file.chunks.length} pieces → ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
