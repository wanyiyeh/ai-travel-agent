/**
 * PLAN-009: build a full 5-day itinerary from imported OpenStreetMap places
 * by running the app's own generation (assembleItineraryDays), with every
 * Google request answered locally (src/lib/experimental/osmGoogleFetch.ts).
 *
 *   npm run osm-quality-gate -- --city=tokyo     tokyo or seoul; default both
 *   npm run osm-quality-gate -- --claude-scores  rank sights by the scores
 *                                                osm-sight-scores stored
 *
 * Free: Claude is faked (MOCK_AI=1) and Google is never called. The API key
 * is replaced too, so a request that slipped through couldn't bill.
 *
 * Needs two throwaway local databases: travel_osm_gate with the imported
 * places (#455), and travel_osm_gate_app with the app's own tables, for the
 * caches generation writes:
 *   DATABASE_URL=postgresql://travel:travel@localhost:5432/travel_osm_gate_app npx prisma migrate deploy
 * Neither is the development database, and nothing is written elsewhere.
 */

import { PrismaClient } from "@prisma/client";

import { haversineKm } from "@/lib/geo";
import { CITIES } from "@/lib/experimental/evalCities";
import type { SightScores } from "@/lib/experimental/osmSightScores";
import type { WikidataInfo } from "@/lib/experimental/wikidataSitelinks";
import type {
  OsmCity,
  OsmData,
  OsmPlace,
} from "@/lib/experimental/osmGoogleFetch";

const LOCAL_DB = "postgresql://travel:travel@localhost:5432";
const PLACES_DB = `${LOCAL_DB}/travel_osm_gate`;
// Set before anything imports src/lib/db.ts.
process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_app`;
process.env.GOOGLE_PLACES_API_KEY = "osm-gate-no-real-key";
process.env.SHARED_STATE = "memory";
process.env.MOCK_AI = "1";
delete process.env.MOCK_PLACES;

/** Both versions of a city's trip use the same flights and preferences. */
const AIRPORT: Record<string, string> = { tokyo: "NRT", seoul: "ICN" };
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
/** National Museum of Korean Contemporary History contains another museum's whole name, 6 km away. */
const MUST_SEE_MAX_KM = 1;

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

type Item = { name?: string; placeId?: string; time_of_day?: string };
type Day = {
  day?: number;
  city?: string;
  stops?: Item[];
  meals?: Record<string, Item | undefined>;
  accommodation?: Item;
};

const MEALS = ["breakfast", "lunch", "dinner"] as const;

async function main() {
  const only = process.argv
    .find((a) => a.startsWith("--city="))
    ?.slice("--city=".length);
  const claudeScores = process.argv.includes("--claude-scores");
  const cities = CITIES.filter(
    (c) => AIRPORT[c.key] && (!only || c.key === only),
  );
  if (cities.length === 0)
    throw new Error(`--city must be one of ${Object.keys(AIRPORT).join(", ")}`);

  const { createOsmGoogleFetch } =
    await import("@/lib/experimental/osmGoogleFetch");
  const { createOsmRanking } = await import("@/lib/experimental/osmRanking");
  const { namesMatch } = await import("@/lib/experimental/placeSourceEval");
  const { assembleItineraryDays } = await import("@/lib/assembleItineraryDays");
  const { runMetered } = await import("@/lib/usageMeter");
  const { llmModel } = await import("@/lib/llm");
  const { prisma } = await import("@/lib/db");
  const realFetch = globalThis.fetch;

  let failed = false;
  for (const city of cities) {
    const data = await loadData(city.center);
    if (data.places.length === 0)
      throw new Error(`No imported places around ${city.key} (#455)`);
    const { rank, ratingOf } = createOsmRanking(
      data.places,
      await loadWikidata(),
      claudeScores ? await loadSightScores(city.key) : undefined,
    );
    const osm = createOsmGoogleFetch(data, realFetch, rank, ratingOf);
    globalThis.fetch = osm.fetch;
    let trip;
    const started = Date.now();
    try {
      const airport = AIRPORT[city.key];
      trip = await runMetered(`osm-quality-gate ${city.key}`, () =>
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
    } finally {
      globalThis.fetch = realFetch;
    }

    console.log(
      `\n## ${city.key} — ${data.places.length} places loaded, ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
    console.log("answered:", osm.answered, "| text misses:", osm.misses);
    if (osm.unhandled.length > 0) {
      failed = true;
      console.error("UNHANDLED Google requests:", osm.unhandled);
    }
    if (!trip) {
      failed = true;
      console.error("The rule engine returned no itinerary");
      continue;
    }

    const byId = new Map(data.places.map((p) => [p.id, p]));
    const days = trip.days as Day[];
    let emptyMeals = 0;
    for (const d of days) {
      console.log(
        `\n### Day ${d.day} ${d.city ?? ""} — stay: ${d.accommodation?.name ?? "-"}`,
      );
      for (const s of d.stops ?? [])
        console.log(`- ${s.time_of_day ?? ""} ${s.name}`);
      for (const meal of MEALS) {
        const name = d.meals?.[meal]?.name;
        if (!name) emptyMeals++;
        console.log(`  ${meal}: ${name ?? "(empty)"}`);
      }
    }
    const visited = days
      .flatMap((d) => d.stops ?? [])
      .flatMap((stop) => byId.get(stop.placeId ?? "") ?? []);
    const hits = city.mustSee.filter((m) =>
      visited.some(
        (p) =>
          haversineKm(m.lat, m.lng, p.lat, p.lng) <= MUST_SEE_MAX_KM &&
          namesMatch(m.names, Object.values(p.names)),
      ),
    );
    console.log(
      `\nmust-see: ${hits.length}/${city.mustSee.length} (${hits.map((m) => m.id).join(", ") || "none"})`,
    );
    console.log(`stops: ${visited.length}, empty meals: ${emptyMeals}`);
  }
  await prisma.$disconnect();
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
