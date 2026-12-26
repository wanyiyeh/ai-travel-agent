import { join } from "path";

import type { PrismaClient } from "@prisma/client";

import type { NameTask } from "@/lib/experimental/osmNames";
import type { ImportedCity } from "@/lib/osm/importFeatures";
import {
  inNameScope,
  namedByScore,
  SESSION_NAMED_COUNTRIES,
} from "@/lib/experimental/nameBatches";
import {
  placeFileVersion,
  toPackagedCity,
  type PackagedCity,
} from "@/lib/osm/placeFile";
import { scoredCitiesIn } from "@/lib/osm/sightScores";

import { loadSightScoreCache } from "./osmSightScoreCache";

/** Where a session-named country's translation file is kept (not in git). */
export const sessionNamesFile = (country: string) =>
  join(".cache", "osm", "names", `${country}.csv`);

/** The country's popular cities; throws when the import lacks one. */
export async function loadPopularCities(
  db: PrismaClient,
  country: string,
): Promise<{ name: string; city: PackagedCity }[]> {
  const rows = await db.$queryRaw<ImportedCity[]>`
    SELECT id, place, lat, lng, names, population
    FROM osm_city WHERE country = ${country} ORDER BY id`;
  const { found, missing } = scoredCitiesIn(
    country,
    rows.map(toPackagedCity).filter((c): c is PackagedCity => c !== undefined),
  );
  if (missing.length > 0)
    throw new Error(`${country} has no city called ${missing.join(", ")}`);
  if (found.length === 0) throw new Error(`${country} has no popular cities`);
  return found;
}

/** The places whose kept score asks for a name; none before osm-score ran. */
export async function loadNamedByScore(
  db: PrismaClient,
  country: string,
): Promise<ReadonlySet<string>> {
  const [meta] = await db.$queryRaw<{ extract_timestamp: string }[]>`
    SELECT extract_timestamp FROM osm_import WHERE country = ${country}`;
  if (!meta) return new Set();
  const cache = loadSightScoreCache(
    country,
    placeFileVersion(meta.extract_timestamp),
  );
  return namedByScore(
    country,
    Object.values(cache.cities).map((c) => c.scores),
  );
}

/**
 * The ids a translation file must answer for, or undefined for a country
 * whose whole list is translated (Japan, Korea).
 */
export async function loadRequiredNames(
  db: PrismaClient,
  country: string,
  tasks: readonly NameTask[],
): Promise<ReadonlySet<string> | undefined> {
  if (!SESSION_NAMED_COUNTRIES.includes(country)) return undefined;
  const cities = await loadPopularCities(db, country);
  const byScore = await loadNamedByScore(db, country);
  return new Set(
    tasks.filter((t) => inNameScope(t, cities, byScore)).map((t) => t.id),
  );
}
