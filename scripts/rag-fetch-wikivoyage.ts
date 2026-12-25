/**
 * PLAN-014 (#548): build a country's knowledge file from English Wikivoyage.
 * Fetches the country article and the articles of the cities in the
 * country's OpenStreetMap place file (biggest first), keeps the pages whose
 * coordinates match the city, cuts their knowledge sections into pieces and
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

import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";

import { decodePlaceFile, type PackagedCity } from "@/lib/osm/placeFile";
import { localPlaceFileReader } from "@/lib/osm/placeFileStore";
import {
  encodeKnowledgeFile,
  knowledgeFileName,
} from "@/lib/rag/knowledgeFile";
import {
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

const API = "https://en.wikivoyage.org/w/api.php";
/** The most titles one query may ask for. */
const TITLES_PER_REQUEST = 50;
const PAUSE_MS = 1000;
const DEFAULT_USER_AGENT =
  "ai-travel-agent-rag-build/1.0 (portfolio project; low volume)";

interface ApiPage {
  title: string;
  missing?: boolean;
  revisions?: {
    revid: number;
    timestamp: string;
    slots: { main: { content: string } };
  }[];
}
interface ApiReply {
  query?: {
    pages?: ApiPage[];
    redirects?: { from: string; to: string }[];
    normalized?: { from: string; to: string }[];
  };
}

async function fetchPages(titles: string[]): Promise<FetchedPage[]> {
  const pages: FetchedPage[] = [];
  for (let i = 0; i < titles.length; i += TITLES_PER_REQUEST) {
    const batch = titles.slice(i, i + TITLES_PER_REQUEST);
    const url = new URL(API);
    url.search = new URLSearchParams({
      action: "query",
      prop: "revisions",
      rvprop: "content|ids|timestamp",
      rvslots: "main",
      redirects: "1",
      format: "json",
      formatversion: "2",
      titles: batch.join("|"),
    }).toString();
    const res = await fetch(url, {
      headers: {
        "User-Agent": process.env.WIKIMEDIA_USER_AGENT || DEFAULT_USER_AGENT,
      },
    });
    if (!res.ok) throw new Error(`Wikivoyage answered ${res.status}`);
    const reply = (await res.json()) as ApiReply;
    // Requested title → final title, through normalisation then redirects.
    const step = new Map<string, string>();
    for (const r of [
      ...(reply.query?.normalized ?? []),
      ...(reply.query?.redirects ?? []),
    ])
      step.set(r.from, r.to);
    const byTitle = new Map(
      (reply.query?.pages ?? []).map((p) => [p.title, p]),
    );
    for (const requested of batch) {
      let title = requested;
      for (let hops = 0; step.has(title) && hops < 5; hops++)
        title = step.get(title)!;
      const page = byTitle.get(title);
      const rev = page?.revisions?.[0];
      if (!page || page.missing || !rev) continue;
      pages.push({
        requested,
        title: page.title,
        revision: rev.revid,
        timestamp: rev.timestamp,
        content: rev.slots.main.content,
      });
    }
    console.log(
      `  ${Math.min(i + TITLES_PER_REQUEST, titles.length)}/${titles.length} titles`,
    );
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  return pages;
}

const pageFileName = (requested: string) =>
  `${encodeURIComponent(requested)}.json`;

function cachedPages(dir: string): FetchedPage[] {
  if (!existsSync(dir)) throw new Error(`No kept pages in ${dir}`);
  return readdirSync(dir)
    .filter((n) => n.endsWith(".json"))
    .map((n) => JSON.parse(readFileSync(join(dir, n), "utf8")) as FetchedPage);
}

async function main() {
  loadDotEnv();
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country || !COUNTRY_ARTICLES[country])
    throw new Error(
      `Usage: rag-fetch-wikivoyage <${Object.keys(COUNTRY_ARTICLES).join("|")}>`,
    );
  const minPopulation = Number(arg("min-population") ?? MIN_CITY_POPULATION);

  const placeFile = decodePlaceFile(await localPlaceFileReader()(country));
  const cities = citiesToFetch(placeFile.cities, minPopulation);
  const byName = new Map<string, PackagedCity>();
  for (const c of cities) if (!byName.has(c.en)) byName.set(c.en, c);
  console.log(
    `${country}: ${byName.size} cities of ${minPopulation}+ people in place file ${placeFile.version}`,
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
  const dropped = new Map<string, number>();
  for (const page of pages) {
    const verdict = judgePage(page, country, byName);
    if (verdict.keep) kept.push({ page, scope: verdict.scope });
    else {
      const reason = verdict.reason.endsWith("from the city")
        ? "too far from the city"
        : verdict.reason;
      dropped.set(reason, (dropped.get(reason) ?? 0) + 1);
    }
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
  for (const [reason, n] of dropped) console.log(`  dropped ${n}: ${reason}`);
  console.log(`${file.chunks.length} pieces → ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
