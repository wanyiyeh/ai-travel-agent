// #683: Claude's visitor access answers for one place file version, by
// Wikidata item, kept in .cache/osm/visitor-access (not in git). Asked once,
// and `npm run osm-package` writes them into a repackaged file for free.
// Apart from the sight scores, so these are never at risk of being rewritten.

import { existsSync, readFileSync } from "fs";
import { join } from "path";

import { z } from "zod";

import type { VisitorAccess } from "@/lib/osm/visitorAccess";
import { withAccessOverrides } from "@/lib/osm/visitorAccessOverrides";

import { writeFileMakingDir } from "./ragFiles";

export const ACCESS_DIR = join(".cache", "osm", "visitor-access");
const CACHE_FORMAT = 1;

const cacheSchema = z.object({
  format: z.literal(CACHE_FORMAT),
  country: z.string(),
  version: z.string(),
  items: z.record(
    z.string().regex(/^Q\d+$/),
    z.object({
      /** For a reader of the file; the item is what counts. */
      name: z.string(),
      model: z.string(),
      access: z.enum(["yes", "no", "unsure"]),
      closedMonths: z.array(z.number().int().min(1).max(12)),
    }),
  ),
});
export type VisitorAccessCache = z.infer<typeof cacheSchema>;

export const visitorAccessCachePath = (country: string, version: string) =>
  join(ACCESS_DIR, `${country}-${version}.json`);

/** The version's answers so far; an empty cache when none are kept. */
export function loadVisitorAccessCache(
  country: string,
  version: string,
): VisitorAccessCache {
  const path = visitorAccessCachePath(country, version);
  if (!existsSync(path))
    return { format: CACHE_FORMAT, country, version, items: {} };
  return cacheSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

export function saveVisitorAccessCache(cache: VisitorAccessCache): void {
  writeFileMakingDir(
    visitorAccessCachePath(cache.country, cache.version),
    JSON.stringify(cache, null, 1),
  );
}

/** Claude's kept answers, with the user's corrections over them (#684). */
export const answersOf = (
  cache: VisitorAccessCache,
): Map<string, VisitorAccess> =>
  withAccessOverrides(new Map(Object.entries(cache.items)));
