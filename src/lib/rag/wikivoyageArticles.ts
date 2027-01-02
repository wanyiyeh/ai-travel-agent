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
  th: "Thailand",
  sg: "Singapore",
  my: "Malaysia",
  vn: "Vietnam",
  hk: "Hong Kong",
  mo: "Macau",
};
/**
 * A city's article when it isn't under the city's English name in the place
 * file, by country and that name. Used to fetch the article and, in the chat,
 * to find it again: "Krabi" is a disambiguation page, and the article
 * "Phra Nakhon Si Ayutthaya" redirects to has another title.
 */
export const ARTICLE_TITLES: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  th: {
    Krabi: "Krabi Town",
    "Phra Nakhon Si Ayutthaya": "Ayutthaya",
  },
  // "George Town" is a disambiguation page; the others are a town in the
  // place the article is about.
  my: {
    "George Town": "George Town (Malaysia)",
    Kuah: "Langkawi",
    "Malacca City": "Malacca",
    "Tanah Rata": "Cameron Highlands",
  },
  // Most titles have no tone marks, and the place file has a few wards and a
  // province for their city.
  vn: {
    "Cam Pha Ward": "Cam Pha",
    "Cà Mau": "Ca Mau",
    "Cần Thơ": "Can Tho",
    "Châu Đốc": "Chau Doc",
    "Hoa Lư": "Ninh Binh",
    "Hoa Lư Ward": "Ninh Binh",
    Huế: "Hue",
    "Long Xuyên": "Long Xuyen",
    "Móng Cái": "Mong Cai",
    "Phan Thiết": "Phan Thiet",
    "Phú Quốc": "Phu Quoc",
    "Quang Ninh": "Ha Long Bay",
    "Rạch Giá": "Rach Gia",
    "Sa Pa Ward": "Sa Pa",
    "Sóc Trăng": "Soc Trang",
    "Vĩnh Long": "Vinh Long",
  },
};
/**
 * Smaller towns rarely have an article with more than a few lines. The
 * popular ones are fetched whatever their size (#757).
 */
export const MIN_CITY_POPULATION = 100_000;
/** A city article this far from the place file's city is about another place. */
export const GEO_MATCH_KM = 30;

export interface FetchedPage {
  /** The title asked for: a city's (articleTitle), or the country article. */
  requested: string;
  /** The title after redirects. */
  title: string;
  revision: number;
  timestamp: string;
  content: string;
}

/** The title to look a city's article up by, from its English name. */
export function articleTitle(country: string, en: string): string {
  const titles = ARTICLE_TITLES[country];
  return titles && Object.hasOwn(titles, en) ? titles[en] : en;
}

/**
 * The name to look a city's article up by: its English name, or its own when
 * that is in Latin letters. Tanah Rata has no English name in OSM.
 */
export function lookupName(
  city: Pick<PackagedCity, "en" | "name">,
): string | undefined {
  return (
    city.en ??
    (/^[\p{Script=Latin}\p{M}\s'’.-]+$/u.test(city.name)
      ? city.name
      : undefined)
  );
}

/**
 * Cities worth an article, biggest first, with a name to look up as `en`:
 * the big ones and the popular ones, which can be small towns or have no
 * population in OSM (Phuket, Krabi).
 */
export function citiesToFetch(
  cities: readonly PackagedCity[],
  popular: readonly PackagedCity[] = [],
  minPopulation = MIN_CITY_POPULATION,
): (PackagedCity & { en: string })[] {
  const popularIds = new Set(popular.map((c) => c.id));
  return cities
    .filter((c) => (c.population ?? 0) >= minPopulation || popularIds.has(c.id))
    .flatMap((c) => {
      const en = lookupName(c);
      return en ? [{ ...c, en }] : [];
    })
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
