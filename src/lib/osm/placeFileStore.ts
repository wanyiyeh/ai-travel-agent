// PLAN-010 (#477, ADR-0021): the country place files a server instance has
// loaded. The first trip that needs a country downloads, decompresses and
// parses its file; later ones in the same instance reuse it. A failed load
// isn't kept, so the next trip tries again.
//
// Files are read from R2 when the R2_* variables are set (#480, ADR-0029),
// otherwise from a local folder (development, tests).

import { readdir, readFile } from "fs/promises";
import { join } from "path";

import { decodePlaceFile, type PlaceFile } from "./placeFile";
import {
  createR2Store,
  CURRENT_MANIFEST_KEY,
  parseManifest,
  placeFileKey,
  r2ConfigFromEnv,
  type R2Store,
} from "./r2";

/** Where `npm run osm-package` writes; OSM_PLACE_FILE_DIR overrides it. */
const DEFAULT_PLACE_FILE_DIR = join(".cache", "osm", "packages");

/** The bytes of a country's newest place file. Throws when there is none. */
export type PlaceFileReader = (country: string) => Promise<Buffer>;

const FILE_NAME = /^([a-z]{2})-(\d{4}-\d{2}-\d{2})(-draft)?\.json\.br$/;

/**
 * The newest file for the country in `dir`. A draft (translations not
 * finished, placeFileName) is taken only with OSM_PLACE_FILE_DRAFTS=1, so a
 * development machine can try one but a real server never serves one.
 */
export function localPlaceFileReader(
  dir = process.env.OSM_PLACE_FILE_DIR || DEFAULT_PLACE_FILE_DIR,
): PlaceFileReader {
  return async (country) => {
    const drafts = process.env.OSM_PLACE_FILE_DRAFTS === "1";
    const newest = (await readdir(dir))
      .map((name) => ({ name, match: FILE_NAME.exec(name) }))
      .filter(
        ({ match }) => match && match[1] === country && (drafts || !match[3]),
      )
      .sort(
        (a, b) =>
          b.match![2].localeCompare(a.match![2]) ||
          Number(!!a.match![3]) - Number(!!b.match![3]),
      )[0];
    if (!newest) throw new Error(`No place file for ${country} in ${dir}`);
    return readFile(join(dir, newest.name));
  };
}

/** The version current.json serves for the country, read from R2. */
export function r2PlaceFileReader(store: R2Store): PlaceFileReader {
  return async (country) => {
    const manifest = await store.get(CURRENT_MANIFEST_KEY);
    if (!manifest) throw new Error(`R2 has no ${CURRENT_MANIFEST_KEY}`);
    const version = parseManifest(manifest).countries[country];
    if (!version)
      throw new Error(`${CURRENT_MANIFEST_KEY} serves no ${country} file`);
    const key = placeFileKey(country, version);
    const data = await store.get(key);
    if (!data) throw new Error(`R2 has no ${key}`);
    return data;
  };
}

/** R2 when it is configured, otherwise the local folder. */
export function defaultPlaceFileReader(): PlaceFileReader {
  const config = r2ConfigFromEnv();
  return config
    ? r2PlaceFileReader(createR2Store(config))
    : localPlaceFileReader();
}

const loaded = new Map<string, Promise<PlaceFile>>();

/**
 * The files for these countries (lowercase codes), or undefined when any of
 * them can't be read or is damaged: a trip uses one source throughout, so
 * half a set is no use.
 */
export async function loadPlaceFiles(
  countries: readonly string[],
  read: PlaceFileReader = defaultPlaceFileReader(),
): Promise<PlaceFile[] | undefined> {
  try {
    return await Promise.all(
      countries.map((country) => {
        let file = loaded.get(country);
        if (!file) {
          file = read(country).then((data) => {
            const parsed = decodePlaceFile(data);
            if (parsed.country !== country)
              throw new Error(`The ${country} file holds ${parsed.country}`);
            return parsed;
          });
          file.catch(() => loaded.delete(country));
          loaded.set(country, file);
        }
        return file;
      }),
    );
  } catch (err) {
    console.warn(
      `[osm] place files for ${countries.join(",")} could not be loaded:`,
      err,
    );
    return undefined;
  }
}

/** Forgets every loaded file; for tests. */
export function clearLoadedPlaceFiles(): void {
  loaded.clear();
}
