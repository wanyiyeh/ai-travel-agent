import { join } from "path";

import type { PrismaClient } from "@prisma/client";

import type { NameTask } from "@/lib/experimental/osmNames";
import { HAWKER_CENTRE_KIND } from "@/lib/osm/hawkerCentres";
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
    rows
      .map((c) => toPackagedCity(c, country))
      .filter((c): c is PackagedCity => c !== undefined),
  );
  if (missing.length > 0)
    throw new Error(`${country} has no city called ${missing.join(", ")}`);
  if (found.length === 0) throw new Error(`${country} has no popular cities`);
  return found;
}

/**
 * The places that get a name whatever their coverage: those whose kept score
 * asks for one (none before osm-score ran), and hawker centres, where most
 * days eat and few have a Wikidata entry (#687).
 */
export async function loadAlwaysNamed(
  db: PrismaClient,
  country: string,
): Promise<ReadonlySet<string>> {
  const [meta] = await db.$queryRaw<{ extract_timestamp: string }[]>`
    SELECT extract_timestamp FROM osm_import WHERE country = ${country}`;
  if (!meta) return new Set();
  const hawkers = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM osm_place WHERE country = ${country}
      AND kind->>'amenity' = ${HAWKER_CENTRE_KIND.amenity}`;
  const cache = loadSightScoreCache(
    country,
    placeFileVersion(meta.extract_timestamp),
  );
  return new Set([
    ...namedByScore(
      country,
      Object.values(cache.cities).map((c) => c.scores),
    ),
    ...hawkers.map(({ id }) => id),
  ]);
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
  const always = await loadAlwaysNamed(db, country);
  return new Set(
    tasks.filter((t) => inNameScope(t, cities, always)).map((t) => t.id),
  );
}
