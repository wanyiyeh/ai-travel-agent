/**
 * #497: download the OSM place files and descriptions R2 serves now back
 * into .cache/osm, and rebuild the sight score cache from the place file's
 * scores (and the visitor access answers from its own), so a lost local
 * copy can be repackaged without asking Claude
 * again. The reverse of `npm run osm-upload`.
 *
 *   npm run osm-download                    every country in current.json
 *   npm run osm-download -- <country>...    only these
 *   npm run osm-download -- jp --force      overwrite local files
 *
 * Needs the R2_* variables in .env; a read-only key is enough. R2 is within
 * its free tier; no Google, no Claude. Local files are kept unless --force.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join, resolve } from "path";

import {
  decodePlaceFile,
  placeFileName,
  type PackagedPlace,
} from "@/lib/osm/placeFile";
import {
  descriptionDirName,
  descriptionTileFileName,
  descriptionTileOf,
} from "@/lib/osm/placeDescriptions";
import {
  createR2Store,
  CURRENT_MANIFEST_KEY,
  descriptionTileKey,
  parseManifest,
  placeFileKey,
  r2ConfigFromEnv,
  type R2Store,
} from "@/lib/osm/r2";
import { scoredCitiesIn } from "@/lib/osm/sightScores";
import { accessFromPlaces } from "@/lib/osm/visitorAccessList";

import {
  loadVisitorAccessCache,
  saveVisitorAccessCache,
  visitorAccessCachePath,
} from "./lib/osmVisitorAccessCache";
import {
  cacheFromPlaceFile,
  RESTORED_MODEL,
  saveSightScoreCache,
  sightScoreCachePath,
  withCachedScores,
} from "./lib/osmSightScoreCache";

try {
  const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
  for (const line of envContent.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch {}

const PACKAGE_DIR = join(".cache", "osm", "packages");
const DESCRIPTION_ROOT = join(".cache", "osm", "descriptions");
/** Tiles fetched at once: quick enough, and gentle on the API. */
const DOWNLOAD_CONCURRENCY = 8;

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

async function inPool<T>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

/** Writes the file unless it is already there (and --force is not given). */
function save(path: string, data: Buffer, force: boolean): boolean {
  if (existsSync(path) && !force) return false;
  writeFileSync(path, data);
  return true;
}

const scoreKey = (p: PackagedPlace) =>
  `${p.score ?? "-"}|${p.night ? "night" : "-"}|${p.sameAs ?? "-"}`;

/** The visitor access answers the place file holds, as a cache again (#683). */
function restoreVisitorAccess(
  country: string,
  version: string,
  places: readonly PackagedPlace[],
  force: boolean,
): void {
  const answers = accessFromPlaces(places);
  if (answers.size === 0) return;
  const path = visitorAccessCachePath(country, version);
  if (existsSync(path) && !force) {
    console.log(`${path}: kept the local file`);
    return;
  }
  const cache = loadVisitorAccessCache(country, version);
  for (const [item, answer] of answers)
    cache.items[item] = { ...answer, model: RESTORED_MODEL };
  saveVisitorAccessCache(cache);
  console.log(`${path}: ${answers.size} visitor access answers`);
}

async function downloadCountry(
  r2: R2Store,
  country: string,
  version: string,
  force: boolean,
): Promise<void> {
  const placeData = await r2.get(placeFileKey(country, version));
  if (!placeData)
    throw new Error(`R2 has no ${placeFileKey(country, version)}`);
  const file = decodePlaceFile(placeData);
  if (file.version !== version)
    throw new Error(
      `${placeFileKey(country, version)} holds version ${file.version}`,
    );
  mkdirSync(PACKAGE_DIR, { recursive: true });
  const placePath = join(PACKAGE_DIR, placeFileName(country, version));
  const wrote = save(placePath, placeData, force);
  console.log(
    `${placePath}: ${file.places.length} places, ${kb(placeData.length)}` +
      (wrote ? "" : " (kept the local file)"),
  );

  // A tile exists only where a place was described; the rest are 404s.
  const dir = descriptionDirName(country, version);
  const tileDir = join(DESCRIPTION_ROOT, dir);
  mkdirSync(tileDir, { recursive: true });
  const tiles = [
    ...new Set(file.places.map((p) => descriptionTileOf(p.lat, p.lng))),
  ];
  let found = 0;
  let written = 0;
  let bytes = 0;
  await inPool(tiles, DOWNLOAD_CONCURRENCY, async (tile) => {
    const data = await r2.get(descriptionTileKey(dir, tile));
    if (!data) return;
    found++;
    bytes += data.length;
    if (save(join(tileDir, descriptionTileFileName(tile)), data, force))
      written++;
  });
  console.log(
    `${tileDir}: ${found} of ${tiles.length} tiles on R2, ${kb(bytes)}, ` +
      `${written} written`,
  );

  restoreVisitorAccess(country, version, file.places, force);
  const { found: cities, missing } = scoredCitiesIn(country, file.cities);
  for (const name of missing) console.log(`- ${name}: city not found`);
  const cache = cacheFromPlaceFile(country, version, file.places, cities);
  const cityCount = Object.keys(cache.cities).length;
  if (cityCount === 0) {
    console.log(`${country} ${version}: no sight scores in the place file`);
    return;
  }
  // Only kept if it scores the file exactly as R2 has it.
  const unscored = file.places.map((p) => {
    const rest = { ...p };
    delete rest.score;
    delete rest.night;
    delete rest.sameAs;
    return rest;
  });
  const rebuilt = withCachedScores(unscored, cache).places;
  const differ = rebuilt.filter(
    (p, i) => scoreKey(p) !== scoreKey(file.places[i]),
  );
  if (differ.length > 0)
    throw new Error(
      `${country}: the rebuilt scores differ on ${differ.length} places ` +
        `(first ${differ[0].id}); the score cache was not written`,
    );
  const cachePath = sightScoreCachePath(country, version);
  if (existsSync(cachePath) && !force) {
    console.log(`${cachePath}: kept the local file`);
    return;
  }
  saveSightScoreCache(cache);
  console.log(
    `${cachePath}: ${cityCount} cities, matches the place file's ` +
      `${file.places.filter((p) => p.score !== undefined).length} scored places`,
  );
}

async function main() {
  const wanted = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  for (const c of wanted)
    if (!/^[a-z]{2}$/.test(c))
      throw new Error("Usage: osm-download [<country>...] [--force]");
  const force = process.argv.includes("--force");
  const config = r2ConfigFromEnv();
  if (!config)
    throw new Error(
      "Set R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in .env",
    );
  const r2 = createR2Store(config);

  const manifestData = await r2.get(CURRENT_MANIFEST_KEY);
  if (!manifestData) throw new Error(`R2 has no ${CURRENT_MANIFEST_KEY}`);
  const { countries } = parseManifest(manifestData);
  const list = wanted.length > 0 ? wanted : Object.keys(countries).sort();
  for (const country of list) {
    const version = countries[country];
    if (!version) throw new Error(`${CURRENT_MANIFEST_KEY} has no ${country}`);
    console.log(`\n## ${country} ${version}`);
    await downloadCountry(r2, country, version, force);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
