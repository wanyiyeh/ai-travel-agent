/**
 * #490: the OpenStreetMap trip a 5-day stay gets, through the app's own
 * generation with the country place files (PLAN-010), counted against each
 * city's must-see list (src/lib/experimental/evalCities.ts). Replaces the
 * check that lived in a deleted worktree's .cache/gate-osm.ts.
 *
 *   npm run osm-must-see                 tokyo and seoul
 *   npm run osm-must-see -- --city=seoul
 *
 * Free: Claude is faked (MOCK_AI=1), the place files are read from
 * .cache/osm/packages (npm run osm-download), never R2, and Google is never
 * called: an OSM trip's googleFetch refuses (ADR-0025) and the key is fake.
 *
 * Generation writes its caches to the throwaway database
 * travel_osm_gate_app, never the development one:
 *   docker exec ai-travel-agent-db-1 createdb -U travel travel_osm_gate_app
 *   DATABASE_URL=postgresql://travel:travel@localhost:5432/travel_osm_gate_app npx prisma migrate deploy
 */

import { CITIES } from "@/lib/experimental/evalCities";
import type { TripDay, TripItem } from "@/lib/experimental/tripCompare";

const LOCAL_DB = "postgresql://travel:travel@localhost:5432";
const AIRPORT: Record<string, string> = { tokyo: "NRT", seoul: "ICN" };
const COUNTRY: Record<string, string> = { tokyo: "jp", seoul: "kr" };
// The flights and preferences PLAN-009 judged both sources with
// (scripts/lib/osmGate.ts), so the counts compare.
const FLIGHT_TIMES = {
  departureDate: "2027-04-12",
  returnDate: "2027-04-17",
  arrivalTime: "12:00",
  returnDepartureTime: "18:00",
};
const PREFERENCES = { pace: "moderate", budget: "moderate" } as const;

process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_app`;
process.env.GOOGLE_PLACES_API_KEY = "osm-must-see-no-real-key";
process.env.SHARED_STATE = "memory";
process.env.MOCK_AI = "1";
delete process.env.MOCK_PLACES;
// Local files only: the check is of what is on this computer.
for (const key of Object.keys(process.env))
  if (key.startsWith("R2_")) delete process.env[key];

async function main() {
  const only = process.argv
    .find((a) => a.startsWith("--city="))
    ?.slice("--city=".length);
  const cities = CITIES.filter(
    (c) => AIRPORT[c.key] && (!only || c.key === only),
  );
  if (cities.length === 0)
    throw new Error(`--city must be one of ${Object.keys(AIRPORT).join(", ")}`);

  const { assembleItineraryDays } = await import("@/lib/assembleItineraryDays");
  const { llmModel } = await import("@/lib/llm");
  const { runMetered } = await import("@/lib/usageMeter");
  const { runWithTripSources } = await import("@/lib/requestSourceContext");
  const { osmTripSources } = await import("@/lib/osm/osmTripSources");
  const { loadPlaceFiles, localPlaceFileReader } =
    await import("@/lib/osm/placeFileStore");
  const { namesOf } = await import("@/lib/osm/placeSearch");
  const { tripStats } = await import("@/lib/experimental/tripCompare");
  const { prisma } = await import("@/lib/db");

  try {
    for (const city of cities) {
      const country = COUNTRY[city.key];
      // Prisma loads .env again on import, R2_* included, so the reader is
      // named rather than left to defaultPlaceFileReader.
      const files = await loadPlaceFiles([country], localPlaceFileReader());
      const sources = await osmTripSources([country], localPlaceFileReader());
      if (!files || !sources)
        throw new Error(
          `No local ${country} place file: run npm run osm-download`,
        );
      const byId = new Map(files[0].places.map((p) => [`osm:${p.id}`, p]));
      const namesOfItem = (item: TripItem) => {
        const p = byId.get(item.placeId ?? "");
        return p ? namesOf(p) : item.name ? [item.name] : [];
      };

      const airport = AIRPORT[city.key];
      const trip = await runWithTripSources(sources, () =>
        runMetered(`osm-must-see ${city.key}`, () =>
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
        ),
      );
      const days = trip?.days as TripDay[] | undefined;
      console.log(`\n## ${city.key} (${files[0].version})`);
      if (!days) {
        console.log("the rule engine gave up: no trip");
        continue;
      }
      for (const d of days) {
        const stops = (d.stops ?? []).map(
          (s) => `${s.name}${s.time_of_day ? `(${s.time_of_day})` : ""}`,
        );
        console.log(`day ${d.day}: ${stops.length} — ${stops.join("、")}`);
      }
      const stats = tripStats(days, city.mustSee, namesOfItem);
      const missed = city.mustSee
        .map((m) => m.id)
        .filter((id) => !stats.mustSee.includes(id));
      console.log(
        `must-see ${stats.mustSee.length}/${city.mustSee.length}, ` +
          `${stats.stops} stops, ${stats.emptyMeals} empty meals`,
      );
      console.log(`missed: ${missed.join(", ") || "none"}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
