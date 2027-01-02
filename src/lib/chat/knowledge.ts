import { cityToIata, lookupAirport } from "@/lib/airportIndex";
import { tripCities } from "@/lib/chat/context";
import { countriesOf } from "@/lib/osm/osmTripSources";
import type { PackagedCity } from "@/lib/osm/placeFile";
import { loadPlaceFiles } from "@/lib/osm/placeFileStore";
import { findCity } from "@/lib/osm/placeSearch";
import { embedderFromEnv, type Embedder } from "@/lib/rag/embed";
import type { KnowledgeChunk } from "@/lib/rag/knowledgeFile";
import { loadKnowledgeBase } from "@/lib/rag/knowledgeStore";
import {
  RETRIEVE_TOP_K,
  retrieveKnowledge,
  type KnowledgeBase,
} from "@/lib/rag/retrieve";
import {
  articleTitle,
  COUNTRY_ARTICLES,
  lookupName,
} from "@/lib/rag/wikivoyageArticles";

// The travel knowledge the chat answers from (PLAN-014 #551, ADR-0045). A
// cold server needs seconds to load the embedding model, so opening the chat
// starts loading (warmTripKnowledge) and a message never waits for it: until
// everything a trip needs is in memory, findTripKnowledge says so instead.

/** Embedded once while warming, only to make the model load. */
const WARM_UP_TEXT = "warm up";

interface CountryKnowledge {
  base: KnowledgeBase;
  /** The place file's cities, to tell which article a trip's city is. */
  cities: readonly PackagedCity[];
}

/** A piece of an article handed to the model, with what its credit needs. */
export interface KnowledgePassage {
  chunk: KnowledgeChunk;
  /** The day the articles were fetched, "2026-12-25". */
  version: string;
}

/** An article a reply cites, as stored on the message and shown under it. */
export interface KnowledgeSource {
  article: string;
  /** The top-level headings cited; empty for the article's opening. */
  sections: string[];
  version: string;
}

export type TripKnowledge =
  | { status: "ok"; passages: KnowledgePassage[] }
  /** Nothing close enough to the question. */
  | { status: "none" }
  /** Still loading in this server instance. */
  | { status: "warming" }
  /** It should be there but couldn't be loaded or searched. */
  | { status: "unavailable" }
  /** No country of the trip has a knowledge file. */
  | { status: "unsupported" };

let embedder: Embedder | undefined;
const ready = new Map<string, CountryKnowledge>();
const loading = new Map<string, Promise<void>>();

// One for the instance: the local embedder holds the loaded model.
const sharedEmbedder = () => (embedder ??= embedderFromEnv());

/** The trip's countries we have articles for, from where it flies in and out. */
export function knowledgeCountries(config: unknown): string[] {
  const flightInfo = (
    config as {
      flightInfo?: { arrivalCity?: unknown; returnDepartureCity?: unknown };
    } | null
  )?.flightInfo;
  const countries = [
    flightInfo?.arrivalCity,
    flightInfo?.returnDepartureCity,
  ].flatMap((code) => countriesOf([code]) ?? []);
  return [...new Set(countries)].filter((c) =>
    Object.hasOwn(COUNTRY_ARTICLES, c),
  );
}

async function load(country: string): Promise<void> {
  const model = sharedEmbedder();
  const [base, files] = await Promise.all([
    loadKnowledgeBase(country, model),
    // Without it the country's own article still answers.
    loadPlaceFiles([country]),
    model.embed([WARM_UP_TEXT], "query"),
  ]);
  if (base)
    ready.set(country, {
      base,
      cities: files?.flatMap((f) => f.cities) ?? [],
    });
}

/**
 * Loads what the trip's travel questions need and keeps it for the life of
 * the instance. Never rejects: a failed load is logged, and tried again the
 * next time.
 */
export async function warmTripKnowledge(config: unknown): Promise<void> {
  await Promise.all(
    knowledgeCountries(config).map((country) => {
      if (ready.has(country)) return;
      let current = loading.get(country);
      if (!current) {
        // In a then, so a bad RAG_EMBEDDER is logged here too, not thrown.
        current = Promise.resolve()
          .then(() => load(country))
          .catch((err) =>
            console.warn(`[rag] ${country} knowledge couldn't be loaded:`, err),
          )
          .finally(() => loading.delete(country));
        loading.set(country, current);
      }
      return current;
    }),
  );
}

/**
 * The titles of the trip cities' articles. The airport table's English name
 * comes first, then the place file's; a city with no article is left out,
 * and the country's article answers for it.
 */
export function cityArticles(
  names: readonly string[],
  { base, cities }: CountryKnowledge,
): string[] {
  const titles = new Map(
    [...base.articles.keys()].map((title) => [title.toLowerCase(), title]),
  );
  return names.flatMap((name) => {
    const iata = cityToIata(name);
    const city = findCity(cities, name);
    const english = [
      iata ? lookupAirport(iata)?.cityEn : undefined,
      city && lookupName(city),
    ];
    const title = english
      .map(
        (en) =>
          en && titles.get(articleTitle(base.file.country, en).toLowerCase()),
      )
      .find(Boolean);
    return title ? [title] : [];
  });
}

/** The passages closest to the query (English, ADR-0046), from the trip's countries and cities. */
export async function findTripKnowledge(
  query: string,
  trip: { config?: unknown; days: unknown },
): Promise<TripKnowledge> {
  const countries = knowledgeCountries(trip.config);
  if (!countries.length) return { status: "unsupported" };
  // All or nothing: half a trip's knowledge would call the other half's
  // questions unanswerable.
  if (countries.some((c) => loading.has(c))) return { status: "warming" };
  const loaded = countries.flatMap((c) => ready.get(c) ?? []);
  if (loaded.length < countries.length) return { status: "unavailable" };

  const names = tripCities(trip.days);
  const found = await Promise.all(
    loaded.map(async (country) => ({
      version: country.base.file.version,
      result: await retrieveKnowledge(country.base, sharedEmbedder(), query, {
        cities: cityArticles(names, country),
      }),
    })),
  );
  const failed = found.find((f) => f.result.status === "unavailable");
  if (failed?.result.status === "unavailable") {
    console.warn("[rag] retrieval failed:", failed.result.error);
    return { status: "unavailable" };
  }
  const hits = found
    .flatMap(({ version, result }) =>
      result.status === "ok" ? result.hits.map((h) => ({ ...h, version })) : [],
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, RETRIEVE_TOP_K);
  if (!hits.length) return { status: "none" };
  return {
    status: "ok",
    passages: hits.map(({ chunk, version }) => ({ chunk, version })),
  };
}

/**
 * The articles behind the passages a reply cites (1-based), each once, in
 * the order cited. Numbers no passage has are dropped.
 */
export function citedSources(
  passages: readonly KnowledgePassage[],
  cited: readonly number[],
): KnowledgeSource[] {
  const byArticle = new Map<string, KnowledgeSource>();
  for (const n of cited) {
    const passage = passages[n - 1];
    if (!passage) continue;
    const { article, section } = passage.chunk;
    const source = byArticle.get(article) ?? {
      article,
      sections: [],
      version: passage.version,
    };
    byArticle.set(article, source);
    const top = section[0];
    if (top && !source.sections.includes(top)) source.sections.push(top);
  }
  return [...byArticle.values()];
}

/** Forgets the embedder and everything loaded; for tests. */
export function clearTripKnowledge(): void {
  embedder = undefined;
  ready.clear();
  loading.clear();
}
