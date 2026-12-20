// PLAN-010 (#485, ADR-0026): the place descriptions a server instance has
// loaded. Descriptions are split into map tiles (placeDescriptions.ts), so a
// trip reads only the tiles its places fall in; a tile read once is kept for
// later trips in the same instance. A tile that fails to load isn't kept, so
// the next trip tries again; a place without a description simply has none.
//
// Tiles are read from R2 when the R2_* variables are set (#480, ADR-0029),
// otherwise from a local folder (development, tests).

import { readFile } from "fs/promises";
import { join } from "path";

import type { PackagedPlace, PlaceFile } from "./placeFile";
import {
  decodeDescriptionFile,
  descriptionDirName,
  descriptionTileFileName,
  descriptionTileOf,
} from "./placeDescriptions";
import {
  createR2Store,
  descriptionTileKey,
  r2ConfigFromEnv,
  type R2Store,
} from "./r2";

/** Where `npm run osm-describe` writes; OSM_DESCRIPTION_DIR overrides it. */
const DEFAULT_DESCRIPTION_DIR = join(".cache", "osm", "descriptions");

/** A tile's bytes, or undefined when there is no such tile. */
export type DescriptionTileReader = (
  dir: string,
  tile: string,
) => Promise<Buffer | undefined>;

export function localDescriptionReader(
  root = process.env.OSM_DESCRIPTION_DIR || DEFAULT_DESCRIPTION_DIR,
): DescriptionTileReader {
  return async (dir, tile) => {
    try {
      return await readFile(join(root, dir, descriptionTileFileName(tile)));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw err;
    }
  };
}

export function r2DescriptionReader(store: R2Store): DescriptionTileReader {
  return (dir, tile) => store.get(descriptionTileKey(dir, tile));
}

/** R2 when it is configured, otherwise the local folder. */
export function defaultDescriptionReader(): DescriptionTileReader {
  const config = r2ConfigFromEnv();
  return config
    ? r2DescriptionReader(createR2Store(config))
    : localDescriptionReader();
}

/** Descriptions by OSM element id (n123) for the given places; missing ones are left out. */
export type DescriptionLookup = (
  places: readonly PackagedPlace[],
) => Promise<Map<string, string>>;

/** No descriptions: a source built without description files. */
export const noDescriptions: DescriptionLookup = async () => new Map();

const loaded = new Map<string, Promise<Map<string, string>>>();

function loadTile(
  dir: string,
  tile: string,
  read: DescriptionTileReader,
): Promise<Map<string, string>> {
  const key = `${dir}/${tile}`;
  let entries = loaded.get(key);
  if (!entries) {
    entries = read(dir, tile).then((data) => {
      if (!data) return new Map();
      const file = decodeDescriptionFile(data);
      return new Map(
        Object.entries(file.entries).map(([id, e]) => [id, e.text]),
      );
    });
    entries.catch(() => loaded.delete(key));
    loaded.set(key, entries);
  }
  return entries;
}

/**
 * Looks places up in the description folders of these place files. A
 * place's tile is read from every file's folder: the countries' tiles don't
 * overlap, and a tile a folder doesn't have costs one missing-file check.
 */
export function placeDescriptionLookup(
  files: readonly Pick<PlaceFile, "country" | "version">[],
  read: DescriptionTileReader = defaultDescriptionReader(),
): DescriptionLookup {
  const dirs = files.map((f) => descriptionDirName(f.country, f.version));
  return async (places) => {
    const tiles = new Set(places.map((p) => descriptionTileOf(p.lat, p.lng)));
    const out = new Map<string, string>();
    await Promise.all(
      dirs.flatMap((dir) =>
        [...tiles].map(async (tile) => {
          try {
            const entries = await loadTile(dir, tile, read);
            for (const p of places) {
              const text = entries.get(p.id);
              if (text) out.set(p.id, text);
            }
          } catch (err) {
            console.warn(
              `[osm] descriptions ${dir}/${tile} could not be loaded:`,
              err,
            );
          }
        }),
      ),
    );
    return out;
  };
}

/** Forgets every loaded tile; for tests. */
export function clearLoadedDescriptions(): void {
  loaded.clear();
}
