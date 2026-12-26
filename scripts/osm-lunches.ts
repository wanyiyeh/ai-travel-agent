/**
 * ADR-0051 (#597): how far each day's lunch is from its sights on
 * OpenStreetMap trips, before (picked with the stay's other meals, around the
 * lodging) and after. The 53 scored cities (sightScores.ts), 1 to 3 days each,
 * with no interests, nature and culture: ADR-0049's 477 trips.
 *
 *   npm run osm-lunches
 *   npm run osm-lunches -- --city=東京都
 *
 * Free: Claude is faked (MOCK_AI=1), the place files are read from
 * .cache/osm/packages (npm run osm-download), never R2, and Google is never
 * called: an OSM trip's googleFetch refuses (ADR-0025) and the key is fake.
 *
 * Generation writes its caches to the throwaway database
 * travel_osm_gate_app, never the development one (scripts/osm-must-see.ts
 * says how to create it).
 */

import type { TripItem } from "@/lib/experimental/tripCompare";

const LOCAL_DB = "postgresql://travel:travel@localhost:5432";
const FIRST_DATE = "2027-04-12";
const LAST_DATE = "2027-04-17";
const STAYS = [1, 2, 3];
const INTERESTS = [[], ["nature"], ["culture"]] as const;
const CURRENCY: Record<string, string> = { jp: "JPY", kr: "KRW" };
/** A lunch this far from every sight is listed. */
const FAR_KM = 1.5;

process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_app`;
process.env.GOOGLE_PLACES_API_KEY = "osm-lunches-no-real-key";
process.env.SHARED_STATE = "memory";
process.env.MOCK_AI = "1";
process.env.CLIMATE_LOOKUPS = "off";
delete process.env.MOCK_PLACES;
for (const key of Object.keys(process.env))
  if (key.startsWith("R2_")) delete process.env[key];

type Row = { label: string; before?: number; after?: number; moved: boolean };

function median(values: number[]): string {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  if (sorted.length === 0) return "-";
  return (
    Number.isInteger(mid)
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[Math.floor(mid)]
  ).toFixed(2);
}

async function main() {
  const only = process.argv
    .find((a) => a.startsWith("--city="))
    ?.slice("--city=".length);

  const { buildStayDays, stayContextOf } = await import("@/lib/cityStayDays");
  const { generateMealsAndAccommodation, mealPreferencesOf } =
    await import("@/lib/itineraryCityGen");
  const { addMeals, lunchSpots } = await import("@/lib/lunchNearSights");
  const { haversineKm } = await import("@/lib/geo");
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

  const rows: Row[] = [];
  const repeats: string[] = [];
  let trips = 0;

  async function planTrip(
    city: string,
    country: string,
    days: number,
    interests: (typeof INTERESTS)[number],
    chainOf: (placeId: string) => string | undefined,
  ) {
    const label = `${city} ${days}d ${interests[0] ?? "none"}`;
    const preferences = {
      budget: "moderate" as const,
      interests: [...interests],
    };
    const currency = CURRENCY[country];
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
    trips++;

    const eaten = new Set<string>();
    planned.days.forEach((day) =>
      Object.entries(day.meals as Record<string, TripItem>).forEach(
        ([slot, meal]) => {
          if (slot !== "lunch" && meal?.placeId) eaten.add(meal.placeId);
        },
      ),
    );
    const chains = new Set([...eaten].map(chainOf));
    planned.days.forEach((day, i) => {
      const spots = lunchSpots(day.stops as Record<string, unknown>[]);
      const lunch = (day.meals as { lunch?: TripItem }).lunch;
      const before = mealsByDay[i]?.lunch as TripItem | undefined;
      const kmTo = (meal: TripItem | undefined) =>
        meal?.lat === undefined || meal.lng === undefined || spots.length === 0
          ? undefined
          : // The stops either side of lunch come first (lunchSpots).
            Math.min(
              ...spots
                .slice(0, 2)
                .map((s) => haversineKm(s.lat, s.lng, meal.lat!, meal.lng!)),
            );
      const moved = lunch?.placeId !== before?.placeId;
      const dayLabel = `${label} day ${i + 1}: ${lunch?.name ?? "(no lunch)"}`;
      rows.push({
        label: dayLabel,
        before: kmTo(before),
        after: kmTo(lunch),
        moved,
      });
      if (!lunch?.placeId) return;
      const chain = chainOf(lunch.placeId);
      if (
        moved &&
        (eaten.has(lunch.placeId) || (chain !== undefined && chains.has(chain)))
      )
        repeats.push(dayLabel);
      eaten.add(lunch.placeId);
      chains.add(chain);
    });
  }

  try {
    let cities = 0;
    for (const country of Object.keys(SCORED_CITIES)) {
      console.log(`loading the ${country} place file...`);
      const files = await loadPlaceFiles([country], localPlaceFileReader());
      const sources = await osmTripSources([country], localPlaceFileReader());
      if (!files || !sources)
        throw new Error(
          `No local ${country} place file: run npm run osm-download`,
        );
      const { found, missing } = scoredCitiesIn(country, files[0].cities);
      if (missing.length > 0)
        console.log(`not in the ${country} file: ${missing.join(", ")}`);
      for (const { name } of found) {
        if (only && name !== only) continue;
        cities++;
        const startedAt = Date.now();
        for (const days of STAYS)
          for (const interests of INTERESTS)
            await runWithTripSources(sources, () =>
              runMetered(`osm-lunches ${name}`, () =>
                planTrip(name, country, days, interests, (id) =>
                  sources.place.chainOf?.(id),
                ),
              ),
            );
        // Real files take a while, so say how far along it is.
        console.log(
          `${country} ${cities}: ${name} ` +
            `(${((Date.now() - startedAt) / 1000).toFixed(1)}s)`,
        );
      }
    }
    if (cities === 0) throw new Error(`No scored city is called ${only}`);

    const withSights = rows.filter((r) => r.after !== undefined);
    const far = withSights.filter((r) => r.after! > FAR_KM);
    const known = (values: (number | undefined)[]) =>
      values.filter((v) => v !== undefined);
    console.log(`\n${cities} cities, ${trips} trips, ${rows.length} days`);
    console.log(
      `lunch to the nearer stop beside it, median km: ` +
        `${median(known(withSights.map((r) => r.before)))} before, ` +
        `${median(known(withSights.map((r) => r.after)))} after`,
    );
    console.log(
      `new lunch on ${rows.filter((r) => r.moved).length} days; ` +
        `over ${FAR_KM} km on ${far.length}; ` +
        `no lunch or no sights on ${rows.length - withSights.length}`,
    );
    console.log(`new lunches repeating a place or chain: ${repeats.length}`);
    for (const label of repeats) console.log(`  repeat: ${label}`);
    for (const r of far)
      console.log(`  far: ${r.label} ${r.after!.toFixed(1)}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
