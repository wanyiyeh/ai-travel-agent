/**
 * ADR-0055 (#616): which OpenStreetMap trips change now that a stay's day out
 * goes to a must-see sight just out of town first. The scored cities
 * (sightScores.ts) that have one, 3 to 5 days each, with no interests,
 * nature and culture; prints each trip's day out before and after.
 *
 *   npm run osm-day-trips
 *   npm run osm-day-trips -- --city=高山
 *
 * The faked Claude lists no classic day trips, so "before" is only what the
 * suburb search found: a real trip may have had 鎌倉 or 箱根 there.
 *
 * Free: Claude is faked (MOCK_AI=1), the place files are read from
 * .cache/osm/packages (npm run osm-download), never R2, and Google is never
 * called: an OSM trip's googleFetch refuses (ADR-0025) and the key is fake.
 *
 * Generation writes its caches to the throwaway database
 * travel_osm_gate_app, never the development one (scripts/osm-must-see.ts
 * says how to create it).
 */

import type { TripSources } from "@/lib/requestSourceContext";

const LOCAL_DB = "postgresql://travel:travel@localhost:5432";
const FIRST_DATE = "2027-04-12";
const LAST_DATE = "2027-04-17";
const STAYS = [3, 4, 5];
const INTERESTS = [[], ["nature"], ["culture"]] as const;
const CURRENCY: Record<string, string> = {
  jp: "JPY",
  kr: "KRW",
  th: "THB",
  vn: "VND",
};

process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_app`;
process.env.GOOGLE_PLACES_API_KEY = "osm-day-trips-no-real-key";
process.env.SHARED_STATE = "memory";
process.env.MOCK_AI = "1";
process.env.CLIMATE_LOOKUPS = "off";
delete process.env.MOCK_PLACES;
for (const key of Object.keys(process.env))
  if (key.startsWith("R2_")) delete process.env[key];

async function main() {
  const only = process.argv
    .find((a) => a.startsWith("--city="))
    ?.slice("--city=".length);

  const { buildStayDays, stayContextOf } = await import("@/lib/cityStayDays");
  const { generateMealsAndAccommodation, mealPreferencesOf } =
    await import("@/lib/itineraryCityGen");
  const { addMeals } = await import("@/lib/lunchNearSights");
  const { llmModel } = await import("@/lib/llm");
  const { mergePreferenceIntent } = await import("@/lib/mergePreferenceIntent");
  const { parsePreferenceIntent } = await import("@/lib/preferenceIntent");
  const { runMetered } = await import("@/lib/usageMeter");
  const { runWithTripSources } = await import("@/lib/requestSourceContext");
  const { osmTripSources } = await import("@/lib/osm/osmTripSources");
  const { loadPlaceFiles, localPlaceFileReader } =
    await import("@/lib/osm/placeFileStore");
  const { SCORED_CITIES, scoredCitiesIn } =
    await import("@/lib/osm/sightScores");
  const { prisma } = await import("@/lib/db");

  /** Each day's stops, by name. */
  async function planTrip(
    city: string,
    country: string,
    days: number,
    interests: (typeof INTERESTS)[number],
  ): Promise<string[]> {
    const preferences = {
      budget: "moderate" as const,
      interests: [...interests],
    };
    const currency = CURRENCY[country] ?? "USD";
    const intent = mergePreferenceIntent(
      preferences,
      await parsePreferenceIntent("", llmModel()),
    );
    const mealPreferences = mealPreferencesOf(intent);
    const { accommodation, mealsByDay } = await generateMealsAndAccommodation(
      city,
      days,
      currency,
      "moderate",
      mealPreferences,
      { firstDate: FIRST_DATE },
    );
    const stay = stayContextOf({
      preferences,
      preferenceIntent: intent,
      mealPreferences,
      budget: "moderate",
      currency,
      model: llmModel(),
      departureDate: FIRST_DATE,
      returnDate: LAST_DATE,
      routeCityNames: [city],
    });
    addMeals(stay.tripMeals, mealsByDay);
    const planned = await buildStayDays(
      {
        cityName: city,
        count: days,
        firstDayNumber: 1,
        accommodation,
        mealsByDay,
        usedPlaceIds: new Set(),
        firstThemeIndex: 0,
      },
      stay,
    );
    return planned.days.map((day) =>
      (day.stops as { name: string }[]).map((s) => s.name).join("、"),
    );
  }

  try {
    let cities = 0;
    let trips = 0;
    let changed = 0;
    for (const country of Object.keys(SCORED_CITIES)) {
      const files = await loadPlaceFiles([country], localPlaceFileReader());
      const sources = await osmTripSources([country], localPlaceFileReader());
      if (!files || !sources) {
        console.log(`no local ${country} place file: run npm run osm-download`);
        continue;
      }
      const before: TripSources = {
        ...sources,
        place: { ...sources.place, landmarksOutside: undefined },
      };
      const { found, missing } = scoredCitiesIn(country, files[0].cities);
      if (missing.length > 0)
        console.log(`not in the ${country} file: ${missing.join(", ")}`);
      for (const { name, city } of found) {
        if (only && name !== only) continue;
        cities++;
        const landmarks = await sources.place.landmarksOutside!(city);
        // Without one, the plan can't differ.
        if (landmarks.length === 0) continue;
        console.log(
          `\n${country} ${name}: ${landmarks.map((l) => l.name).join("、")}`,
        );
        for (const days of STAYS)
          for (const interests of INTERESTS) {
            const plan = (from: TripSources) =>
              runWithTripSources(from, () =>
                runMetered(`osm-day-trips ${name}`, () =>
                  planTrip(name, country, days, interests),
                ),
              );
            const was = await plan(before);
            const now = await plan(sources);
            trips++;
            if (was.join("\n") === now.join("\n")) continue;
            changed++;
            console.log(`  ${days}d ${interests[0] ?? "none"}`);
            now.forEach((stops, i) => {
              if (stops === was[i]) return;
              console.log(`    day ${i + 1} before: ${was[i]}`);
              console.log(`          after:  ${stops}`);
            });
          }
      }
    }
    if (cities === 0) throw new Error("No scored city to plan");
    console.log(
      `\n${cities} cities, ${trips} trips planned, ${changed} changed`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
