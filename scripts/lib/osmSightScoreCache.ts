// PLAN-010 (#474, ADR-0031): the Claude sight scores of one place file
// version, kept in .cache/osm/sight-scores (not in git) so a city is paid
// for once, and so `npm run osm-package` can write them into a repackaged
// file without calling Claude.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import { z } from "zod";

import { haversineKm } from "@/lib/geo";
import type { PackagedPlace } from "@/lib/osm/placeFile";
import {
  applySightScores,
  mergeCityScores,
  type CityScores,
} from "@/lib/osm/sightScores";
import { withScoreOverrides } from "@/lib/osm/sightScoreOverrides";

const SCORE_DIR = join(".cache", "osm", "sight-scores");
const CACHE_FORMAT = 1;

const cacheSchema = z.object({
  format: z.literal(CACHE_FORMAT),
  country: z.string(),
  version: z.string(),
  cities: z.record(
    z.string(),
    z.object({
      cityId: z.string(),
      model: z.string(),
      center: z.object({ lat: z.number(), lng: z.number() }),
      // Claude was asked which of the city's district sights are night ones
      // (ADR-0035); those carry night on their score.
      nightAsked: z.literal(true).optional(),
      scores: z.record(
        z.string(),
        z.object({
          score: z.number().int().min(1).max(10),
          night: z.literal(true).optional(),
          sameAs: z.string().optional(),
        }),
      ),
    }),
  ),
});
export type SightScoreCache = z.infer<typeof cacheSchema>;
export type CachedCity = SightScoreCache["cities"][string] & CityScores;

export const sightScoreCachePath = (country: string, version: string) =>
  join(SCORE_DIR, `${country}-${version}.json`);

/** The version's scores so far; an empty cache when none are kept. */
export function loadSightScoreCache(
  country: string,
  version: string,
): SightScoreCache {
  const path = sightScoreCachePath(country, version);
  if (!existsSync(path))
    return { format: CACHE_FORMAT, country, version, cities: {} };
  return cacheSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

export function saveSightScoreCache(cache: SightScoreCache): void {
  mkdirSync(SCORE_DIR, { recursive: true });
  writeFileSync(
    sightScoreCachePath(cache.country, cache.version),
    JSON.stringify(cache, null, 1),
  );
}

/** Model recorded for scores read back from a place file, not from Claude. */
export const RESTORED_MODEL = "restored-from-place-file";

/**
 * A cache rebuilt from a scored place file (#497): each scored place goes to
 * the nearest scored city, the one whose score merging keeps. Today's
 * shortlists are not used: a place scored on an earlier list keeps its score
 * in the file even when it has dropped off.
 */
export function cacheFromPlaceFile(
  country: string,
  version: string,
  places: readonly PackagedPlace[],
  cities: readonly {
    name: string;
    city: { id: string; lat: number; lng: number };
  }[],
): SightScoreCache {
  const cache: SightScoreCache = {
    format: CACHE_FORMAT,
    country,
    version,
    cities: {},
  };
  if (cities.length === 0) return cache;
  // A file with night marks went through the night step for every city it
  // scored; one without any is asked again (ADR-0035).
  const nightAsked = places.some((p) => p.night);
  for (const p of places) {
    if (p.score === undefined) continue;
    let nearest = cities[0];
    let nearestKm = Infinity;
    for (const c of cities) {
      const km = haversineKm(c.city.lat, c.city.lng, p.lat, p.lng);
      if (km < nearestKm) [nearest, nearestKm] = [c, km];
    }
    const { name, city } = nearest;
    cache.cities[name] ??= {
      cityId: city.id,
      model: RESTORED_MODEL,
      center: { lat: city.lat, lng: city.lng },
      ...(nightAsked ? { nightAsked: true as const } : {}),
      scores: {},
    };
    cache.cities[name].scores[p.id] = {
      score: p.score,
      ...(p.night ? { night: true as const } : {}),
      ...(p.sameAs ? { sameAs: p.sameAs } : {}),
    };
  }
  return cache;
}

/**
 * The places with the cache's scores written in, corrected by hand where
 * sightScoreOverrides.ts says so, and how many got one.
 */
export function withCachedScores(
  places: readonly PackagedPlace[],
  cache: SightScoreCache,
): { places: PackagedPlace[]; scored: number; cities: number } {
  const cities = Object.values(cache.cities);
  const out = applySightScores(
    places,
    withScoreOverrides(mergeCityScores(places, cities)),
  );
  return {
    places: out,
    scored: out.filter((p) => p.score !== undefined).length,
    cities: cities.length,
  };
}
