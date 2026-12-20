/**
 * PLAN-010 (#480, ADR-0029): upload a country's packaged place file and its
 * descriptions to R2, then point current.json at that version, so servers
 * start serving it. Run after `npm run osm-package` and `npm run osm-describe`.
 *
 *   npm run osm-upload -- <country>         what would be uploaded (reads R2, writes nothing)
 *   npm run osm-upload -- <country> --yes   upload, then switch current.json last
 *
 * Needs the R2_* variables in .env with a key that can write (the server's
 * key only reads). R2 is within its free tier; no Google, no Claude.
 * Uploads the newest finished place file in .cache/osm/packages and
 * .cache/osm/descriptions/<country>-<version>/.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { join, resolve } from "path";

import { decodePlaceFile, placeFileName } from "@/lib/osm/placeFile";
import { descriptionDirName } from "@/lib/osm/placeDescriptions";
import { localPlaceFileReader } from "@/lib/osm/placeFileStore";
import {
  createR2Store,
  CURRENT_MANIFEST_KEY,
  descriptionTileKey,
  encodeManifest,
  MANIFEST_FORMAT,
  parseManifest,
  placeFileKey,
  r2ConfigFromEnv,
  type R2Manifest,
} from "@/lib/osm/r2";

try {
  const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
  for (const line of envContent.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch {}

const DESCRIPTION_ROOT = join(".cache", "osm", "descriptions");
/** Tiles uploaded at once: quick enough, and gentle on the API. */
const UPLOAD_CONCURRENCY = 8;
const BINARY = "application/octet-stream";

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

async function main() {
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country || !/^[a-z]{2}$/.test(country))
    throw new Error("Usage: osm-upload <country> [--yes]");
  const yes = process.argv.includes("--yes");
  const config = r2ConfigFromEnv();
  if (!config)
    throw new Error(
      "Set R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in .env",
    );
  const r2 = createR2Store(config);

  const placeBytes = await localPlaceFileReader()(country);
  const { version } = decodePlaceFile(placeBytes);
  const dir = descriptionDirName(country, version);
  const tileDir = join(DESCRIPTION_ROOT, dir);
  if (!existsSync(tileDir))
    throw new Error(
      `No descriptions for ${dir}: run npm run osm-describe -- ${country} first`,
    );
  const tiles = readdirSync(tileDir)
    .filter((n) => n.endsWith(".json.br"))
    .map((n) => n.slice(0, -".json.br".length));
  const tileBytes = tiles.reduce(
    (sum, t) => sum + statSync(join(tileDir, `${t}.json.br`)).size,
    0,
  );

  const currentData = await r2.get(CURRENT_MANIFEST_KEY);
  const current: R2Manifest = currentData
    ? parseManifest(currentData)
    : { format: MANIFEST_FORMAT, countries: {} };
  console.log(
    `${placeFileName(country, version)}: place file ${kb(placeBytes.length)}, ` +
      `${tiles.length} description tiles ${kb(tileBytes)}`,
  );
  console.log(
    `${CURRENT_MANIFEST_KEY}: ${country} ${current.countries[country] ?? "(none)"} → ${version}`,
  );
  if (!yes) {
    console.log("nothing uploaded; add --yes to upload");
    return;
  }

  await r2.put(placeFileKey(country, version), placeBytes, BINARY);
  let done = 0;
  await inPool(tiles, UPLOAD_CONCURRENCY, async (tile) => {
    await r2.put(
      descriptionTileKey(dir, tile),
      readFileSync(join(tileDir, `${tile}.json.br`)),
      BINARY,
    );
    done++;
  });
  console.log(`uploaded the place file and ${done} tiles`);

  // Read again just before switching, so another country switched meanwhile is kept.
  const latestData = await r2.get(CURRENT_MANIFEST_KEY);
  const latest: R2Manifest = latestData
    ? parseManifest(latestData)
    : { format: MANIFEST_FORMAT, countries: {} };
  latest.countries[country] = version;
  await r2.put(
    CURRENT_MANIFEST_KEY,
    encodeManifest(latest),
    "application/json",
  );
  console.log(`${CURRENT_MANIFEST_KEY} now serves ${country} ${version}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
