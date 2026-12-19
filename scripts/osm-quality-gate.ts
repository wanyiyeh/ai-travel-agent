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
 * Needs two local databases: travel_osm with the imported places
 * (npm run osm-import), and the throwaway travel_osm_gate_app with the app's
 * own tables, for the caches generation writes:
 *   DATABASE_URL=postgresql://travel:travel@localhost:5432/travel_osm_gate_app npx prisma migrate deploy
 * Neither is the development database, and nothing is written elsewhere.
 */

import { CITIES } from "@/lib/experimental/evalCities";
import { MEALS, osmNamesOf, tripStats } from "@/lib/experimental/tripCompare";

import { AIRPORT, generateOsmTrip, setOsmEnvironment } from "./lib/osmGate";

setOsmEnvironment();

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
  const { prisma } = await import("@/lib/db");

  let failed = false;
  for (const city of cities) {
    const started = Date.now();
    const { days, data, osm } = await generateOsmTrip(city, claudeScores);
    console.log(
      `\n## ${city.key} — ${data.places.length} places loaded, ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
    console.log("answered:", osm.answered, "| text misses:", osm.misses);
    if (osm.unhandled.length > 0) {
      failed = true;
      console.error("UNHANDLED Google requests:", osm.unhandled);
    }
    if (!days) {
      failed = true;
      console.error("The rule engine returned no itinerary");
      continue;
    }
    for (const d of days) {
      console.log(
        `\n### Day ${d.day} ${d.waypointCity ?? ""} — stay: ${d.accommodation?.name ?? "-"}`,
      );
      for (const s of d.stops ?? [])
        console.log(`- ${s.time_of_day ?? ""} ${s.name}`);
      for (const meal of MEALS)
        console.log(`  ${meal}: ${d.meals?.[meal]?.name ?? "(empty)"}`);
    }
    const stats = tripStats(days, city.mustSee, osmNamesOf(data.places));
    console.log(
      `\nmust-see: ${stats.mustSee.length}/${city.mustSee.length} (${stats.mustSee.join(", ") || "none"})`,
    );
    console.log(`stops: ${stats.stops}, empty meals: ${stats.emptyMeals}`);
  }
  await prisma.$disconnect();
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
