/**
 * PLAN-010 (#472, ADR-0021): package one country's places into the file the
 * server loads from R2.
 *
 *   npm run osm-package -- <country> <translations.csv>
 *   npm run osm-package -- <country> <translations.csv> --draft
 *
 * Reads the local working database (npm run osm-import, npm run osm-names --
 * wikidata) and a finished translation file (id,name,zh,source,confident).
 * The translations must pass the same check as `osm-names check`; --draft
 * skips that and names the file *-draft so it can't be uploaded by mistake.
 * Same-named places whose Chinese names disagree take the most common one
 * (harmonizeChainNames), and the script lists what it changed.
 * ADR-0030: a `wikidata` tag counts only when the item has a coordinate near
 * the place (osm-names wikidata fetches them); otherwise the place has no
 * fame, and a translation that copied the item's label shows the original
 * name until it is translated again (listed in <country>-retranslate.csv).
 * Places of worship of a religion not in WORSHIP_RELIGIONS lose that
 * category, and are left out when nothing else is left.
 * ADR-0031: Claude sight scores kept for this version (npm run osm-score)
 * are written in again, without calling Claude.
 * #656: a scored sight's outline says which sights are inside it (partOf).
 * #682: a lake or national park takes the position visitors arrive at.
 * #683: Claude's visitor access answers kept for this version (npm run
 * osm-access) are written in again, without calling Claude.
 * Writes .cache/osm/packages/<country>-<extract date>.json.br (not in git)
 * and reads it back to make sure it decodes.
 *
 * No Google, no Claude, no upload.
 */

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

import { PrismaClient } from "@prisma/client";

import {
  checkTranslations,
  CSV_BOM,
  humanTranslatedIds,
  parseCsv,
  toCsv,
  translatedNames,
} from "@/lib/experimental/osmNames";
import type { ImportedCity, ImportedPlace } from "@/lib/osm/importFeatures";
import {
  decodePlaceFile,
  encodePlaceFile,
  harmonizeChainNames,
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  placeFileName,
  placeFileVersion,
  toPackagedCity,
  toPackagedPlace,
  withAllowedWorship,
  withoutRedundantBoundaries,
  type PackagedCity,
} from "@/lib/osm/placeFile";
import { applyVisitorAccess } from "@/lib/osm/visitorAccessList";
import { copiesRejectedLabel } from "@/lib/osm/wikidataLink";

import { withArrivals } from "./lib/osmArrivals";
import { OSM_DB_URL } from "./lib/osmDb";
import { loadRequiredNames } from "./lib/osmNameScope";
import { loadNameTasks } from "./lib/osmNameTasks";
import { NO_EXPORT_NOTE, withPartOf } from "./lib/osmPartOf";
import {
  loadSightScoreCache,
  withCachedScores,
} from "./lib/osmSightScoreCache";
import { answersOf, loadVisitorAccessCache } from "./lib/osmVisitorAccessCache";
import {
  loadWikidataItems,
  wikidataLinkOf,
  withoutWikidata,
} from "./lib/osmWikidataLinks";

const OUT_DIR = join(".cache", "osm", "packages");
const MAX_ERRORS_SHOWN = 20;
const MAX_FIXES_SHOWN = 20;
const MAX_REJECTED_SHOWN = 30;

const db = new PrismaClient({ datasources: { db: { url: OSM_DB_URL } } });

const share = (done: number, total: number) =>
  `${done}/${total} (${total ? ((100 * done) / total).toFixed(1) : "100"}%)`;

type PlaceRow = ImportedPlace & { sitelinks: number };

/**
 * ADR-0030: drops `wikidata` links that name something else than the place,
 * and the translations copied from those items' labels (deleted from
 * `translated`, returned to translate again) unless the user confirmed them
 * (ADR-0032); then drops places of worship of
 * a religion not allowed. Prints what it changed.
 */
function checkWikidataLinks(
  imported: readonly PlaceRow[],
  translated: Map<string, string>,
  confirmed: ReadonlySet<string>,
  items: Parameters<typeof wikidataLinkOf>[1],
) {
  const rejected: { place: PlaceRow; distanceKm?: number }[] = [];
  const retranslate: { id: string; name: string; zh: string }[] = [];
  let keptConfirmed = 0;
  const linked = imported.map((place) => {
    const link = wikidataLinkOf(place, items);
    if (link.kind !== "rejected") return place;
    rejected.push({ place, distanceKm: link.distanceKm });
    const zh = translated.get(place.id);
    const isConfirmed = confirmed.has(place.id);
    if (zh && copiesRejectedLabel(zh, link.item.labels, isConfirmed)) {
      translated.delete(place.id);
      retranslate.push({ id: place.id, name: place.names.name, zh });
    } else if (zh && isConfirmed && link.item.labels.includes(zh)) {
      keptConfirmed++;
    }
    return { ...place, sitelinks: 0, tags: withoutWikidata(place.tags) };
  });

  const noCoords = rejected.filter((r) => r.distanceKm === undefined).length;
  console.log(
    `wikidata: ${rejected.length} links rejected (${noCoords} items without ` +
      `coordinates, ${rejected.length - noCoords} too far); ` +
      `${retranslate.length} translations to redo, ${keptConfirmed} kept ` +
      `as confirmed by the user (source=human)`,
  );
  for (const r of [...rejected]
    .sort((a, b) => b.place.sitelinks - a.place.sitelinks)
    .slice(0, MAX_REJECTED_SHOWN)) {
    const where =
      r.distanceKm === undefined
        ? "no coordinates"
        : `${r.distanceKm.toFixed(1)} km`;
    console.log(
      `- ${r.place.id} ${r.place.names.name} (${r.place.tags.wikidata}, ` +
        `${r.place.sitelinks} sitelinks, ${where})`,
    );
  }

  const places: PlaceRow[] = [];
  let trimmed = 0;
  for (const place of linked) {
    const kept = withAllowedWorship(place);
    if (kept !== place) trimmed++;
    if (kept) places.push(kept);
  }
  console.log(
    `worship: ${trimmed} places of a religion not allowed; ` +
      `${linked.length - places.length} left out, the rest keep other categories`,
  );
  return { places, retranslate };
}

/** The translations to redo, for the user's translation program. */
function writeRetranslateList(
  country: string,
  rows: readonly { id: string; name: string; zh: string }[],
) {
  mkdirSync(OUT_DIR, { recursive: true });
  const out = join(OUT_DIR, `${country}-retranslate.csv`);
  writeFileSync(out, CSV_BOM + toCsv(rows, ["id", "name", "zh"]));
  console.log(`${out}: ${rows.length} places`);
}

async function main() {
  const args = process.argv.slice(2);
  const draft = args.includes("--draft");
  const [country, translationFile] = args.filter((a) => !a.startsWith("--"));
  if (!country || !translationFile) {
    throw new Error(
      "Usage: osm-package <country> <translations.csv> [--draft]",
    );
  }

  const [meta] = await db.$queryRaw<{ extract_timestamp: string }[]>`
    SELECT extract_timestamp FROM osm_import WHERE country = ${country}`;
  if (!meta) throw new Error(`${country} is not imported; run osm-import`);

  const translations = parseCsv(readFileSync(translationFile, "utf8"));
  const tasks = await loadNameTasks(db, country);
  const report = checkTranslations(
    tasks,
    translations,
    await loadRequiredNames(db, country, tasks),
  );
  for (const e of report.errors.slice(0, MAX_ERRORS_SHOWN))
    console.log(`- ${e}`);
  const { known, other } = report.coverage;
  console.log(
    `translations: ${report.errors.length} errors; well-known named ` +
      `${share(known.done, known.total)}, others ${share(other.done, other.total)}`,
  );
  if (!report.ok && !draft) {
    throw new Error(
      "Translations are not ready (osm-names check); finish them, or pass --draft",
    );
  }

  const imported = await db.$queryRaw<
    (ImportedPlace & { sitelinks: number })[]
  >`
    SELECT p.id, p.lat, p.lng, p.names, p.kind, p.tags, p.categories,
      COALESCE(w.sitelinks, 0)::int AS sitelinks
    FROM osm_place p LEFT JOIN osm_wikidata w ON w.id = p.tags->>'wikidata'
    WHERE p.country = ${country} ORDER BY p.id`;
  const cities = await db.$queryRaw<ImportedCity[]>`
    SELECT id, place, lat, lng, names, population
    FROM osm_city WHERE country = ${country} ORDER BY id`;

  const translated = translatedNames(translations, imported);
  const { places, retranslate } = checkWikidataLinks(
    imported,
    translated,
    humanTranslatedIds(translations, imported),
    await loadWikidataItems(db),
  );
  writeRetranslateList(country, retranslate);
  const boundaries = withoutRedundantBoundaries(places);
  console.log(
    `boundaries: ${boundaries.dropped} boundary districts left out ` +
      `(their Wikidata entry is another place's, or was rejected)`,
  );
  const chains = harmonizeChainNames(
    boundaries.places.map((p) => toPackagedPlace(p, translated, country)),
  );
  const fixedCount = chains.fixes.reduce((sum, f) => sum + f.count, 0);
  console.log(
    `chain names: ${fixedCount} places took their chain's Chinese name`,
  );
  for (const f of chains.fixes.slice(0, MAX_FIXES_SHOWN))
    console.log(`- ${f.name}: ${f.from} -> ${f.to} (${f.count})`);
  const version = placeFileVersion(meta.extract_timestamp);
  const scored = withCachedScores(
    chains.places,
    loadSightScoreCache(country, version),
  );
  console.log(
    scored.cities > 0
      ? `sight scores: ${scored.scored} places from ${scored.cities} cities`
      : "sight scores: none kept for this version; run osm-score",
  );
  const packagedCities = cities
    .map((c) => toPackagedCity(c, country))
    .filter((c): c is PackagedCity => c !== undefined);
  const arrived = await withArrivals(country, scored.places, packagedCities);
  for (const line of arrived?.arrivals ?? []) console.log(`- ${line}`);
  console.log(
    arrived?.summary ?? "arrivals: no osm-import export here, so none",
  );
  const placed = arrived?.places ?? scored.places;
  const inside = await withPartOf(country, placed);
  console.log(inside?.summary ?? NO_EXPORT_NOTE);
  const withAccess = applyVisitorAccess(
    inside?.places ?? placed,
    answersOf(loadVisitorAccessCache(country, version)),
  );
  console.log(
    `visitor access: ${withAccess.filter((p) => p.access).length} places have ` +
      `an answer (npm run osm-access asks for them)`,
  );
  const file = {
    format: PLACE_FILE_FORMAT,
    country,
    version,
    extractTimestamp: meta.extract_timestamp,
    attribution: OSM_ATTRIBUTION,
    places: withAccess,
    cities: packagedCities,
  } as const;

  const data = encodePlaceFile(file);
  const decoded = decodePlaceFile(data);
  if (decoded.places.length !== file.places.length) {
    throw new Error("The packaged file does not read back the same");
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const out = join(OUT_DIR, placeFileName(country, version, { draft }));
  writeFileSync(out, data);

  const withZh = file.places.filter((p) => p.zh).length;
  console.log(
    `${out}: ${file.places.length} places (Chinese name ` +
      `${share(withZh, file.places.length)}), ${file.cities.length} cities, ` +
      `${(data.length / 1e6).toFixed(2)} MB`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
