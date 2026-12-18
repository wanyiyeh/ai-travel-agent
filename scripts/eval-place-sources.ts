/**
 * PLAN-008 (#447): compare Google's candidate pools with OpenStreetMap's for
 * 東京, 서울 and 台北 — same centre, radius and categories — and print a
 * Markdown report: counts per category, must-see hit rate, Chinese name /
 * opening hours / website coverage, how many Google places can be found in
 * OSM by name and distance, and the Spearman correlation between Wikidata
 * sitelinks and Google review counts.
 *
 *   npx tsx scripts/eval-place-sources.ts                    OSM + Wikidata only (free)
 *   npx tsx scripts/eval-place-sources.ts --city=tokyo       one city (tokyo, seoul, taipei)
 *   npx tsx scripts/eval-place-sources.ts --source=both      adds Google — PAID
 *
 * --source=both makes real Google Nearby Search calls (Enterprise fields,
 * for the review count, opening hours and website): 5 per city, 15 for all
 * three. Confirm before running (CLAUDE.md R1). With MOCK_PLACES=1 the
 * Google side is fake and free, for checking the script itself.
 *
 * Overpass and Wikidata are free shared services; the fetchers space their
 * requests and back off per their usage policies. Google results are only
 * compared in memory and the report holds statistics only: nothing is
 * stored (ADR-0004). No database, no Claude.
 */

import { readFileSync } from "fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "net";
import { resolve } from "path";

import { CITIES } from "@/lib/experimental/evalCities";
import type { GoogleEvalPlace } from "@/lib/experimental/placeSourceEval";

/**
 * How long Node waits on each of a host's addresses before trying the next.
 * The default 250 ms is shorter than the ~320 ms it takes to connect to
 * Overpass in Germany, so every address was dropped and every pool failed
 * (2026-12-13); curl, which waits, got through.
 */
const CONNECT_ATTEMPT_TIMEOUT_MS = 2_000;
setDefaultAutoSelectFamilyAttemptTimeout(CONNECT_ATTEMPT_TIMEOUT_MS);

/** Google fields for the comparison: review count, hours and website are Enterprise. */
const GOOGLE_EVAL_FIELD_MASK =
  "places.id,places.displayName,places.location,places.userRatingCount,places.regularOpeningHours,places.websiteUri";
const NEARBY_SEARCH_URL =
  "https://places.googleapis.com/v1/places:searchNearby";
/** Nearby Search's maximum, as the app asks for (fetchCityRestaurants.ts). */
const GOOGLE_MAX_RESULTS = 20;

function arg(name: string): string | undefined {
  const i = process.argv.findIndex(
    (a) => a === `--${name}` || a.startsWith(`--${name}=`),
  );
  if (i < 0) return undefined;
  const a = process.argv[i];
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : process.argv[i + 1];
}

function loadEnv() {
  try {
    const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
    for (const line of envContent.split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
    }
  } catch {}
}

async function main() {
  const source = arg("source") ?? "osm";
  if (source !== "osm" && source !== "both") {
    throw new Error(`--source must be osm or both, got ${source}`);
  }
  const cityKey = arg("city");
  const cities = cityKey ? CITIES.filter((c) => c.key === cityKey) : CITIES;
  if (cities.length === 0) {
    throw new Error(
      `--city must be one of ${CITIES.map((c) => c.key).join(", ")}`,
    );
  }

  // The daily call budget in googleFetch would otherwise need the database.
  process.env.SHARED_STATE = "memory";
  const { createOsmFetcher } =
    await import("@/lib/experimental/osmPlaceSource");
  const { createSitelinkFetcher } =
    await import("@/lib/experimental/wikidataSitelinks");
  const { evaluateCity, formatReport, parseGoogleNearby } =
    await import("@/lib/experimental/placeSourceEval");

  let fetchGoogle:
    | ((
        coords: { lat: number; lng: number },
        types: readonly string[],
        radius: number,
      ) => Promise<GoogleEvalPlace[] | undefined>)
    | undefined;
  if (source === "both") {
    loadEnv();
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey && process.env.MOCK_PLACES !== "1")
      throw new Error("GOOGLE_PLACES_API_KEY is not set");
    const { googleFetch } = await import("@/lib/googleFetch");
    fetchGoogle = async (coords, types, radius) => {
      try {
        const res = await googleFetch(NEARBY_SEARCH_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey ?? "",
            "X-Goog-FieldMask": GOOGLE_EVAL_FIELD_MASK,
          },
          body: JSON.stringify({
            includedTypes: types,
            maxResultCount: GOOGLE_MAX_RESULTS,
            languageCode: "zh-TW",
            locationRestriction: {
              circle: {
                center: { latitude: coords.lat, longitude: coords.lng },
                radius,
              },
            },
            rankPreference: "POPULARITY",
          }),
        });
        if (!res.ok) {
          console.warn(
            `[eval] Google Nearby HTTP ${res.status} for ${types.join(",")}`,
          );
          return undefined;
        }
        return parseGoogleNearby(await res.json());
      } catch (err) {
        console.warn("[eval] Google Nearby failed:", err);
        return undefined;
      }
    };
  }

  const deps = {
    fetchOsm: createOsmFetcher(),
    fetchSitelinks: createSitelinkFetcher(),
    ...(fetchGoogle ? { fetchGoogle } : {}),
  };

  const reports = [];
  for (const city of cities) {
    console.error(`[eval] ${city.key}…`);
    reports.push(await evaluateCity(city, deps));
  }
  console.log(
    `# Place source evaluation (${source === "both" ? "OSM vs Google" : "OSM only"})\n`,
  );
  console.log(formatReport(reports));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
