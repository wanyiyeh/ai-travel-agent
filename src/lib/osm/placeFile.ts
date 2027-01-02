// PLAN-010 (#472, ADR-0021): the per-country place file. The packaging script
// builds it from the local OSM working database and the finished name
// translations; the server downloads it from R2 once per instance and filters
// it in memory. Pure, so both sides share the format and its validation.

import { brotliCompressSync, brotliDecompressSync, constants } from "zlib";

import { z } from "zod";

import { isExtraOnly } from "./extraPlaceTypes";
import {
  BOUNDARY_DISTRICT_KIND,
  CATEGORY_TAGS,
  CITY_PLACE_VALUES,
  type ImportedCity,
  type ImportedPlace,
  type PlaceCategory,
} from "./importFeatures";
import {
  localNameFirst,
  ownChineseName,
  withStationSuffix,
} from "./ownChineseNames";
import { PLACE_NAME_OVERRIDES } from "./placeNameOverrides";
import { toTraditional } from "./traditionalChinese";

/** Bumped when a field changes meaning, so an old reader refuses a new file. */
export const PLACE_FILE_FORMAT = 1;
/** ODbL: every screen showing these places carries this line. */
export const OSM_ATTRIBUTION = "© OpenStreetMap contributors";
/** Five decimals is about a metre: enough to place a pin, and much smaller. */
const COORD_DECIMALS = 5;
/** Smallest file; packaging is a one-off, so the slow setting is fine. */
const BROTLI_QUALITY = 11;
/** OSM's own Traditional Chinese names, preferred over a translation. */
const TRADITIONAL_NAME_TAGS = ["name:zh-Hant", "name:zh-TW", "name:zh-HK"];
/**
 * How many same-named places must share a Chinese name before the others
 * with that local name are given it (harmonizeChainNames).
 */
const MIN_AGREEING_NAMES = 2;

const CATEGORIES = Object.keys(CATEGORY_TAGS) as [
  PlaceCategory,
  ...PlaceCategory[],
];

const packagedPlaceSchema = z.object({
  id: z.string().regex(/^[nwr]\d+$/),
  /** The name in the local language, as OSM has it. */
  name: z.string().min(1),
  /** Traditional Chinese; absent when there is no confident one. */
  zh: z.string().min(1).optional(),
  en: z.string().min(1).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  categories: z.array(z.enum(CATEGORIES)).min(1),
  /** What the place is, by OSM key, e.g. { tourism: "museum" }. */
  kind: z.record(z.string(), z.string()),
  /** Wikipedia language editions about the place: how well known it is. */
  sitelinks: z.number().int().positive().optional(),
  /** The kept OSM tags (opening hours, website, cuisine, ...). */
  tags: z.record(z.string(), z.string()).optional(),
  /** Claude's 1-10 for a first-time visitor (ADR-0031, sightScores.ts). */
  score: z.number().int().min(1).max(10).optional(),
  /** A district Claude marked as mainly an evening out (ADR-0035). */
  night: z.literal(true).optional(),
  /** The entry this one repeats, one visit under another name (ADR-0031). */
  sameAs: z
    .string()
    .regex(/^[nwr]\d+$/)
    .optional(),
  /** The better known sights whose outline this one is inside (partOf.ts). */
  partOf: z
    .array(z.string().regex(/^[nwr]\d+$/))
    .min(1)
    .optional(),
  /**
   * The place visitors arrive at, whose position this one carries instead of
   * its own middle (arrivalPoints.ts, ADR-0065).
   */
  arrival: z
    .string()
    .regex(/^[nwr]\d+$/)
    .optional(),
  /**
   * Whether an ordinary traveler can get to a high-risk place, as Claude
   * answered (ADR-0065); absent when it was never asked.
   */
  access: z.enum(["yes", "no", "unsure"]).optional(),
  /** Months it is usually closed, ascending; only with access "yes". */
  closedMonths: z.array(z.number().int().min(1).max(12)).min(1).optional(),
});

const packagedCitySchema = z.object({
  id: z.string().regex(/^[nwr]\d+$/),
  place: z.enum(CITY_PLACE_VALUES),
  name: z.string().min(1),
  zh: z.string().min(1).optional(),
  en: z.string().min(1).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  population: z.number().int().nonnegative().optional(),
});

const placeFileSchema = z.object({
  format: z.literal(PLACE_FILE_FORMAT),
  country: z.string().regex(/^[a-z]{2}$/),
  version: z.string().min(1),
  /** When Geofabrik cut the extract the places come from. */
  extractTimestamp: z.string().min(1),
  attribution: z.literal(OSM_ATTRIBUTION),
  places: z.array(packagedPlaceSchema),
  cities: z.array(packagedCitySchema),
});

export type PackagedPlace = z.infer<typeof packagedPlaceSchema>;
export type PackagedCity = z.infer<typeof packagedCitySchema>;
export type PlaceFile = z.infer<typeof placeFileSchema>;

/** The data date, so a new extract gives a new version: "2026-12-17". */
export function placeFileVersion(extractTimestamp: string): string {
  const date = /^\d{4}-\d{2}-\d{2}/.exec(extractTimestamp)?.[0];
  if (!date) throw new Error(`Not a timestamp: ${extractTimestamp}`);
  return date;
}

/**
 * "jp-2026-12-17.json.br". A draft (translations not finished) gets its own
 * name, so it can't be uploaded in place of a real file by mistake.
 */
export function placeFileName(
  country: string,
  version: string,
  { draft = false } = {},
): string {
  return `${country}-${version}${draft ? "-draft" : ""}.json.br`;
}

/**
 * The religions whose places of worship are sights (ADR-0030): the long-
 * established ones, and their denominations as mappers write them locally.
 * New religions' halls and training centres are not sights for a trip, even
 * when they are well known. A place without a religion tag is kept: most are
 * shrines and temples tagged without one.
 */
export const WORSHIP_RELIGIONS: ReadonlySet<string> = new Set([
  "shinto",
  "buddhist",
  "christian",
  "muslim",
  "taoist",
  "confucian",
  "jewish",
  "hindu",
  "sikh",
  "jain",
  "ryukyuan",
  // Vietnam's village and hero temples, such as 玉山祠 in Hanoi (#612).
  "vietnamese_folk",
  // Most of Taiwan's known temples, 艋舺龍山寺 among them (#773).
  "chinese_folk",
  "taiwanese_folk",
  "folk",
  "道教",
  "shrine",
  "protestant",
  "soto",
  "曹洞宗",
  "浄土真宗",
  "真宗大谷派",
  "日蓮宗",
  "修験道",
  "神仏習合",
  "개신교",
  "천주교",
  "기독교",
]);

/** Whether a place of worship of this `religion` tag is a sight. */
export function isAllowedReligion(religion: string | undefined): boolean {
  const values = (religion ?? "")
    .split(";")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return values.length === 0 || values.every((v) => WORSHIP_RELIGIONS.has(v));
}

/**
 * The place with `worship` taken out when its religion is not allowed
 * (isAllowedReligion), or undefined when nothing else is left of it, so it is
 * not packaged. Other categories, such as a sight, stay.
 */
export function withAllowedWorship<T extends ImportedPlace>(
  place: T,
): T | undefined {
  if (!place.categories.includes("worship")) return place;
  if (isAllowedReligion(place.tags.religion)) return place;
  const categories = place.categories.filter((c) => c !== "worship");
  return categories.length > 0 ? { ...place, categories } : undefined;
}

/**
 * The places without the boundary districts (ADR-0041) and landmarks
 * (ADR-0043) that add nothing: one whose Wikidata entry another place
 * already has (the node is where mappers put the area, a museum's tags say
 * more than its building's, and either would be listed twice), or one left
 * with no entry once ADR-0030's check dropped a wrong link. Run after that
 * check: a node with a wrong link (the 명동 node near 金海, Q484407) must not
 * keep the right boundary out.
 */
export function withoutRedundantBoundaries<T extends ImportedPlace>(
  places: readonly T[],
): { places: T[]; dropped: number } {
  const isBoundary = (p: T) =>
    p.kind.boundary === BOUNDARY_DISTRICT_KIND.boundary ||
    p.categories.includes("landmarks");
  const heldElsewhere = new Set(
    places
      .filter((p) => !isBoundary(p) && p.tags.wikidata)
      .map((p) => p.tags.wikidata),
  );
  const kept = places.filter(
    (p) =>
      !isBoundary(p) ||
      (!!p.tags.wikidata && !heldElsewhere.has(p.tags.wikidata)),
  );
  return { places: kept, dropped: places.length - kept.length };
}

const roundCoord = (n: number) => Number(n.toFixed(COORD_DECIMALS));
const nonEmpty = (s: string | undefined | null) => s?.trim() || undefined;

function traditionalName(names: Record<string, string>): string | undefined {
  for (const tag of TRADITIONAL_NAME_TAGS) {
    const name = nonEmpty(names[tag]);
    // Mappers put Simplified names in these tags too (#609).
    if (name) return toTraditional(name);
  }
  return undefined;
}

/**
 * A packaged place. The Chinese name is the one corrected by hand
 * (PLACE_NAME_OVERRIDES), else OSM's own Traditional name if it has one, else
 * the translation by OSM id (`translated` holds confident ones whose
 * original still matches, see translatedNames in the names script), else in
 * Hong Kong and Macau the local Chinese name (ownChineseName). Stations
 * there get their 「站」 (withStationSuffix). In Taiwan the local name comes
 * before OSM's Traditional tags (localNameFirst).
 */
export function toPackagedPlace(
  place: ImportedPlace & { sitelinks: number },
  translated: ReadonlyMap<string, string>,
  country: string,
): PackagedPlace {
  const out: PackagedPlace = {
    id: place.id,
    name: place.names.name,
    lat: roundCoord(place.lat),
    lng: roundCoord(place.lng),
    categories: place.categories,
    kind: place.kind,
  };
  const override = PLACE_NAME_OVERRIDES[place.id]?.zh;
  const local = localNameFirst(place.names, country);
  const zh =
    (local
      ? (translated.get(place.id) ?? local)
      : traditionalName(place.names)) ??
    translated.get(place.id) ??
    ownChineseName(place.names, country);
  if (override) out.zh = override;
  else if (zh) out.zh = withStationSuffix(zh, place.categories, country);
  const en = nonEmpty(place.names["name:en"]);
  if (en) out.en = en;
  if (place.sitelinks > 0) out.sitelinks = place.sitelinks;
  if (Object.keys(place.tags).length > 0) out.tags = place.tags;
  return out;
}

/**
 * The kinds of place a name is shared within, as the translations group them
 * (loadNameTasks): a station called 清水 is 清水站 while a park of that name
 * is not, but a chain's restaurants and fast-food branches are one chain.
 */
function chainKey(place: PackagedPlace): string {
  const has = (...cs: PlaceCategory[]) =>
    cs.some((c) => place.categories.includes(c));
  const group = has(
    "sights",
    "worship",
    "markets",
    "shopping",
    "districts",
    "landmarks",
  )
    ? "sight"
    : has("lodging")
      ? "lodging"
      : has("stations")
        ? "station"
        : // Apart from food, whose Chinese names they must not change.
          isExtraOnly(place)
          ? "extra"
          : "food";
  return `${group}\u0000${place.name}`;
}

/** One Chinese name harmonizeChainNames replaced, and at how many places. */
export interface ChainNameFix {
  name: string;
  from: string;
  to: string;
  count: number;
}

/**
 * Places of one kind with the same local name are mostly one chain's
 * branches (chainKey). OSM's
 * own Chinese tag wins over a translation (toPackagedPlace), so one mapper's
 * typo shows at every branch they tagged: 20 of 大阪王将's were tagged
 * 「大叛王將」 while the rest read 「大阪王將」. Where at least
 * MIN_AGREEING_NAMES places agree on a Chinese name and no other is as
 * common, the others with that local name take it. Places without a Chinese
 * name are left as they are; a tie changes nothing. A name corrected by hand
 * (PLACE_NAME_OVERRIDES) is about that one place: it has no say and stays.
 */
export function harmonizeChainNames(places: readonly PackagedPlace[]): {
  places: PackagedPlace[];
  fixes: ChainNameFix[];
} {
  const counts = new Map<string, Map<string, number>>();
  for (const p of places) {
    if (!p.zh || PLACE_NAME_OVERRIDES[p.id]) continue;
    const key = chainKey(p);
    const byZh = counts.get(key) ?? new Map<string, number>();
    byZh.set(p.zh, (byZh.get(p.zh) ?? 0) + 1);
    counts.set(key, byZh);
  }

  const winners = new Map<string, string>();
  for (const [key, byZh] of counts) {
    if (byZh.size < 2) continue;
    const [first, second] = [...byZh].sort((a, b) => b[1] - a[1]);
    if (first[1] >= MIN_AGREEING_NAMES && first[1] > second[1])
      winners.set(key, first[0]);
  }

  const fixes = new Map<string, ChainNameFix>();
  const out = places.map((p) => {
    const to = winners.get(chainKey(p));
    if (!p.zh || !to || p.zh === to || PLACE_NAME_OVERRIDES[p.id]) return p;
    const key = `${p.name}\u0000${p.zh}`;
    const fix = fixes.get(key) ?? { name: p.name, from: p.zh, to, count: 0 };
    fix.count++;
    fixes.set(key, fix);
    return { ...p, zh: to };
  });
  return {
    places: out,
    fixes: [...fixes.values()].sort((a, b) => b.count - a.count),
  };
}

/** A packaged city, or undefined for a settlement this app can't use. */
export function toPackagedCity(
  city: ImportedCity,
  country: string,
): PackagedCity | undefined {
  const name = nonEmpty(city.names.name);
  const place = CITY_PLACE_VALUES.find((p) => p === city.place);
  if (!name || !place) return undefined;
  const out: PackagedCity = {
    id: city.id,
    place,
    name,
    lat: roundCoord(city.lat),
    lng: roundCoord(city.lng),
  };
  const zh =
    localNameFirst(city.names, country) ??
    traditionalName(city.names) ??
    ownChineseName(city.names, country);
  if (zh) out.zh = zh;
  const en = nonEmpty(city.names["name:en"]);
  if (en) out.en = en;
  // OSM population is free text ("12,345", "about 3000"); keep plain numbers.
  const population = Number(city.population?.replace(/[,\s]/g, ""));
  if (city.population && Number.isInteger(population) && population >= 0)
    out.population = population;
  return out;
}

export function encodePlaceFile(file: PlaceFile): Buffer {
  const json = JSON.stringify(placeFileSchema.parse(file));
  return brotliCompressSync(json, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
      [constants.BROTLI_PARAM_SIZE_HINT]: Buffer.byteLength(json),
    },
  });
}

/** Throws on a damaged file or one in another format: callers fall back. */
export function decodePlaceFile(data: Buffer): PlaceFile {
  const json: unknown = JSON.parse(brotliDecompressSync(data).toString("utf8"));
  return placeFileSchema.parse(json);
}
