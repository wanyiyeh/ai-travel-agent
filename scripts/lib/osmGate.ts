/**
 * PLAN-009: what osm-quality-gate and osm-compare share. Both versions of a
 * city's trip come from the same flights, preferences and generation code.
 *
 * Importing this loads nothing that reads DATABASE_URL: the caller sets its
 * environment first, then calls in.
 */

import { PrismaClient } from "@prisma/client";

import type { EvalCity } from "@/lib/experimental/placeSourceEval";
import type { SightScores } from "@/lib/experimental/osmSightScores";
import type { WikidataInfo } from "@/lib/experimental/wikidataSitelinks";
import type {
  OsmCity,
  OsmData,
  OsmGoogleFetch,
  OsmPlace,
} from "@/lib/experimental/osmGoogleFetch";
import type { TripDay } from "@/lib/experimental/tripCompare";

export const LOCAL_DB = "postgresql://travel:travel@localhost:5432";
const PLACES_DB = `${LOCAL_DB}/travel_osm_gate`;
/** Both versions of a city's trip use the same flights and preferences. */
export const AIRPORT: Record<string, string> = { tokyo: "NRT", seoul: "ICN" };
const FLIGHT_TIMES = {
  departureDate: "2027-04-12",
  returnDate: "2027-04-17",
  arrivalTime: "12:00",
  returnDepartureTime: "18:00",
};
const PREFERENCES = { pace: "moderate", budget: "moderate" } as const;
/** Wide enough for day trips (日光 is 120 km from 東京). */
const LOAD_RADIUS_KM = 150;
const KM_PER_DEGREE = 111;

async function loadData(center: {
  lat: number;
  lng: number;
}): Promise<OsmData> {
  const db = new PrismaClient({ datasources: { db: { url: PLACES_DB } } });
  try {
    const dLat = LOAD_RADIUS_KM / KM_PER_DEGREE;
    const dLng = dLat / Math.cos((center.lat * Math.PI) / 180);
    const places = await db.$queryRaw<OsmPlace[]>`
      SELECT id, lat, lng, names, kind, tags FROM osm_place
      WHERE lat BETWEEN ${center.lat - dLat} AND ${center.lat + dLat}
        AND lng BETWEEN ${center.lng - dLng} AND ${center.lng + dLng}`;
    const cities = await db.$queryRaw<OsmCity[]>`
      SELECT id, place, lat, lng, names, population FROM osm_city`;
    return { places, cities };
  } finally {
    await db.$disconnect();
  }
}

/** Filled by `npm run osm-names -- wikidata`. */
async function loadWikidata(): Promise<Map<string, WikidataInfo>> {
  const db = new PrismaClient({ datasources: { db: { url: PLACES_DB } } });
  try {
    const rows = await db.$queryRaw<
      { id: string; sitelinks: number; zh_wiki: boolean }[]
    >`
      SELECT id, sitelinks, zh_wiki FROM osm_wikidata`;
    return new Map(
      rows.map((r) => [r.id, { sitelinks: r.sitelinks, zhWiki: r.zh_wiki }]),
    );
  } finally {
    await db.$disconnect();
  }
}

/** Filled by `npm run osm-sight-scores`. */
async function loadSightScores(city: string): Promise<SightScores> {
  const db = new PrismaClient({ datasources: { db: { url: PLACES_DB } } });
  try {
    const rows = await db.$queryRaw<
      { id: string; score: number; same_as: string | null }[]
    >`
      SELECT id, score, same_as FROM osm_sight_score WHERE city = ${city}`;
    if (rows.length === 0)
      throw new Error(`No sight scores for ${city}: run osm-sight-scores`);
    return new Map(
      rows.map((r) => [
        r.id,
        { score: r.score, sameAs: r.same_as ?? undefined },
      ]),
    );
  } finally {
    await db.$disconnect();
  }
}

/** The OSM version must never reach Google: no real key, and Claude is faked. */
export function setOsmEnvironment() {
  process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_app`;
  process.env.GOOGLE_PLACES_API_KEY = "osm-gate-no-real-key";
  process.env.SHARED_STATE = "memory";
  process.env.MOCK_AI = "1";
  delete process.env.MOCK_PLACES;
}

/** The app's own generation. Undefined when the rule engine gives up. */
export async function generateTrip(
  label: string,
  cityKey: string,
): Promise<TripDay[] | undefined> {
  const { assembleItineraryDays } = await import("@/lib/assembleItineraryDays");
  const { runMetered } = await import("@/lib/usageMeter");
  const { llmModel } = await import("@/lib/llm");
  const airport = AIRPORT[cityKey];
  const trip = await runMetered(label, () =>
    assembleItineraryDays(
      {
        departureCity: "TPE",
        arrivalCity: airport,
        returnDepartureCity: airport,
        ...FLIGHT_TIMES,
      },
      undefined,
      PREFERENCES,
      llmModel(),
    ),
  );
  return trip?.days as TripDay[] | undefined;
}

export interface OsmTrip {
  days: TripDay[] | undefined;
  data: OsmData;
  osm: OsmGoogleFetch;
}

export async function generateOsmTrip(
  city: EvalCity,
  claudeScores: boolean,
): Promise<OsmTrip> {
  const { createOsmGoogleFetch } =
    await import("@/lib/experimental/osmGoogleFetch");
  const { createOsmRanking } = await import("@/lib/experimental/osmRanking");
  const data = await loadData(city.center);
  if (data.places.length === 0)
    throw new Error(`No imported places around ${city.key} (#455)`);
  const { rank, ratingOf } = createOsmRanking(
    data.places,
    await loadWikidata(),
    claudeScores ? await loadSightScores(city.key) : undefined,
  );
  const realFetch = globalThis.fetch;
  const osm = createOsmGoogleFetch(data, realFetch, rank, ratingOf);
  globalThis.fetch = osm.fetch;
  try {
    const days = await generateTrip(`osm-quality-gate ${city.key}`, city.key);
    return { days, data, osm };
  } finally {
    globalThis.fetch = realFetch;
  }
}
