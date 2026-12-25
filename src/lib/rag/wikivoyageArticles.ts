// PLAN-014 (#548): which Wikivoyage articles make a country's knowledge file,
// and turning the fetched pages into it. The cities come from the country's
// OpenStreetMap place file, so knowledge covers the cities trips can go to.
// A title can name another place ("Fuchu"), so a city article is kept only
// when its own coordinates are near the city's. Pure; the fetching is in
// scripts/rag-fetch-wikivoyage.ts.

import { haversineKm } from "@/lib/geo";
import type { PackagedCity } from "@/lib/osm/placeFile";

import {
  chunkArticle,
  KNOWLEDGE_FILE_FORMAT,
  withChunkIds,
  type KnowledgeArticle,
  type KnowledgeFile,
} from "./knowledgeFile";
import { wikitextSections } from "./wikitext";
import { WIKIVOYAGE_LICENSE } from "./wikivoyage";

/** The country article, answering for every city in it. */
export const COUNTRY_ARTICLES: Readonly<Record<string, string>> = {
  jp: "Japan",
  kr: "South Korea",
};
/** Smaller towns rarely have an article with more than a few lines. */
export const MIN_CITY_POPULATION = 100_000;
/** A city article this far from the place file's city is about another place. */
export const GEO_MATCH_KM = 30;

export interface FetchedPage {
  /** The title asked for: a city's English name, or the country article. */
  requested: string;
  /** The title after redirects. */
  title: string;
  revision: number;
  timestamp: string;
  content: string;
}

/** Cities worth an article, biggest first, with an English name to look up. */
export function citiesToFetch(
  cities: readonly PackagedCity[],
  minPopulation = MIN_CITY_POPULATION,
): (PackagedCity & { en: string })[] {
  return cities
    .filter(
      (c): c is PackagedCity & { en: string } =>
        !!c.en && (c.population ?? 0) >= minPopulation,
    )
    .sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
}

/** {{geo|lat|lng}}, the coordinates Wikivoyage keeps for the article. */
export function articleCoordinates(
  content: string,
): { lat: number; lng: number } | undefined {
  const m = /\{\{\s*geo\s*\|\s*(-?[\d.]+)\s*\|\s*(-?[\d.]+)/i.exec(content);
  if (!m) return undefined;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : undefined;
}

export function isDisambiguation(content: string): boolean {
  return /\{\{\s*(disamb|disambiguation|dab)\s*[|}]/i.test(content);
}

export type PageVerdict =
  | { keep: true; scope: KnowledgeArticle["scope"] }
  | { keep: false; reason: string };

/** Whether a fetched page goes in the file, and as what. */
export function judgePage(
  page: FetchedPage,
  country: string,
  citiesByName: ReadonlyMap<string, PackagedCity>,
): PageVerdict {
  if (page.requested === COUNTRY_ARTICLES[country])
    return { keep: true, scope: "country" };
  if (isDisambiguation(page.content))
    return { keep: false, reason: "disambiguation" };
  const city = citiesByName.get(page.requested);
  if (!city) return { keep: false, reason: "not asked for" };
  const at = articleCoordinates(page.content);
  if (!at) return { keep: false, reason: "no coordinates" };
  const km = haversineKm(city.lat, city.lng, at.lat, at.lng);
  if (km > GEO_MATCH_KM)
    return { keep: false, reason: `${Math.round(km)} km from the city` };
  return { keep: true, scope: "city" };
}

/**
 * The knowledge file from kept pages. Two requested names redirecting to
 * one article keep it once.
 */
export function buildKnowledgeFile(
  country: string,
  version: string,
  pages: readonly { page: FetchedPage; scope: KnowledgeArticle["scope"] }[],
): KnowledgeFile {
  const articles: KnowledgeArticle[] = [];
  const pieces = [];
  const seen = new Set<string>();
  for (const { page, scope } of pages) {
    if (seen.has(page.title)) continue;
    seen.add(page.title);
    const chunks = chunkArticle(
      page.title,
      wikitextSections(page.content),
      scope,
    );
    if (!chunks.length) continue;
    articles.push({
      title: page.title,
      scope,
      revision: page.revision,
      timestamp: page.timestamp,
    });
    pieces.push(...chunks);
  }
  return {
    format: KNOWLEDGE_FILE_FORMAT,
    country,
    version,
    source: "wikivoyage",
    license: WIKIVOYAGE_LICENSE,
    articles,
    chunks: withChunkIds(pieces),
  };
}
