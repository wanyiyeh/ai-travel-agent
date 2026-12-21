// PLAN-008 (#447): the comparison behind scripts/eval-place-sources.ts.
// Pure apart from the fetchers it is handed, so the tests can drive it with
// fakes. Google results live only in memory here and leave as counts and
// ratios: no Google name or field reaches the report (ADR-0004).
// Experimental: nothing on the production path imports this module.

import type { OsmPlaceCandidate } from "@/lib/experimental/osmPlaceSource";
import { unmappedTypes } from "@/lib/experimental/osmPlaceSource";
import { haversineKm } from "@/lib/geo";

/** A must-see sight within this distance of a same-named candidate counts as found. Large sites (皇居, 上野恩賜公園) put their OSM centre far from our point. */
export const MUST_SEE_MATCH_KM = 1.5;
/** A Google place and an OSM place this close with matching names are taken as the same place. */
export const GOOGLE_OSM_MATCH_KM = 0.5;
/** One name containing the other counts only when the shorter is at least this long: 明洞 would match 明洞聖堂. */
export const NAME_CONTAINS_MIN_LENGTH = 3;

/**
 * The categories compared, with the Google Nearby calls the app makes for
 * each (sights: the main pool and SUPPLEMENT_ATTRACTION_TYPES in
 * itineraryCityGen.ts). OSM is asked for the same types, as one query.
 */
export const EVAL_CATEGORIES = [
  {
    key: "sights",
    radius: 10_000,
    googleCalls: [
      ["tourist_attraction"],
      [
        "museum",
        "art_gallery",
        "park",
        "historical_landmark",
        "observation_deck",
      ],
    ],
  },
  { key: "restaurants", radius: 2_000, googleCalls: [["restaurant"]] },
  { key: "cafes", radius: 2_000, googleCalls: [["cafe"]] },
  {
    key: "stations",
    radius: 3_000,
    googleCalls: [["train_station", "subway_station"]],
  },
] as const;

/**
 * OSM tags many famous sights carry instead of tourism=attraction (淺草寺 is
 * a place of worship, 士林夜市 a marketplace). Queried separately, for the
 * must-see hit rate only, so the sights count stays like-for-like.
 */
export const OSM_EXTRA_SIGHT_TYPES = ["place_of_worship", "market"] as const;

export interface EvalCity {
  key: string;
  center: { lat: number; lng: number };
  mustSee: MustSee[];
  /**
   * The plain `name` tag is Traditional Chinese here (台北), so it counts as
   * a Chinese name; elsewhere only name:zh* tags do. A Japanese name in
   * kanji (浅草寺) is not one: travellers can't rely on it.
   */
  localNameIsZhHant?: boolean;
}

/** One of our own representative sights: names in every language it goes by. */
export interface MustSee {
  id: string;
  names: string[];
  lat: number;
  lng: number;
  /**
   * How far from lat/lng a match may be, for a sight too long for one point
   * (清溪川 runs 5.8 km; OSM puts it 1.27 km from ours, #490). Else the
   * check's own distance.
   */
  maxKm?: number;
}

/** What the evaluation reads from a Google Nearby result, in memory only. */
export interface GoogleEvalPlace {
  placeId: string;
  name: string;
  nameLanguage?: string;
  lat: number;
  lng: number;
  userRatingCount?: number;
  hasOpeningHours: boolean;
  hasWebsite: boolean;
}

interface GoogleNearbyPlace {
  id?: string;
  displayName?: { text?: string; languageCode?: string };
  location?: { latitude?: number; longitude?: number };
  userRatingCount?: number;
  regularOpeningHours?: unknown;
  websiteUri?: string;
}

export function parseGoogleNearby(body: {
  places?: GoogleNearbyPlace[];
}): GoogleEvalPlace[] {
  const out: GoogleEvalPlace[] = [];
  for (const p of body.places ?? []) {
    const name = p.displayName?.text;
    const lat = p.location?.latitude;
    const lng = p.location?.longitude;
    if (!p.id || !name || lat === undefined || lng === undefined) continue;
    out.push({
      placeId: p.id,
      name,
      ...(p.displayName?.languageCode
        ? { nameLanguage: p.displayName.languageCode }
        : {}),
      lat,
      lng,
      ...(p.userRatingCount !== undefined
        ? { userRatingCount: p.userRatingCount }
        : {}),
      hasOpeningHours: p.regularOpeningHours !== undefined,
      hasWebsite: !!p.websiteUri,
    });
  }
  return out;
}

/** Case, width, spacing and punctuation folded away: 「Tokyo Tower」 = 「tokyotower」. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, "");
}

export function namesMatch(
  a: readonly string[],
  b: readonly string[],
): boolean {
  const as = a.map(normalizeName).filter(Boolean);
  const bs = b.map(normalizeName).filter(Boolean);
  return as.some((x) =>
    bs.some((y) => {
      if (x === y) return true;
      const [short, long] = x.length <= y.length ? [x, y] : [y, x];
      return short.length >= NAME_CONTAINS_MIN_LENGTH && long.includes(short);
    }),
  );
}

/** Every name an OSM place goes by: name, name:en, name:zh-Hant, … */
export function osmNames(c: OsmPlaceCandidate): string[] {
  return [...new Set([c.name, ...Object.values(c.osm.names)])];
}

interface Located {
  lat: number;
  lng: number;
}

/** The nearest place in `pool` within `maxKm` whose names match. */
export function findNamedNear<T extends Located>(
  names: readonly string[],
  at: Located,
  pool: readonly T[],
  namesOf: (p: T) => string[],
  maxKm: number,
): T | undefined {
  let best: { p: T; km: number } | undefined;
  for (const p of pool) {
    const km = haversineKm(at.lat, at.lng, p.lat, p.lng);
    if (km > maxKm || (best && km >= best.km)) continue;
    if (namesMatch(names, namesOf(p))) best = { p, km };
  }
  return best?.p;
}

export interface HitRate {
  hits: number;
  total: number;
  /** Must-see ids not found: our own text, safe to print. */
  missed: string[];
}

export function mustSeeHitRate<T extends Located>(
  mustSee: readonly MustSee[],
  pool: readonly T[],
  namesOf: (p: T) => string[],
): HitRate {
  const missed = mustSee
    .filter(
      (m) =>
        !findNamedNear(m.names, m, pool, namesOf, m.maxKm ?? MUST_SEE_MATCH_KM),
    )
    .map((m) => m.id);
  return {
    hits: mustSee.length - missed.length,
    total: mustSee.length,
    missed,
  };
}

/** Ranks from 1, ties sharing their average rank. */
function ranks(xs: readonly number[]): number[] {
  const order = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x);
  const out = new Array<number>(xs.length);
  for (let start = 0; start < order.length;) {
    let end = start;
    while (end + 1 < order.length && order[end + 1].x === order[start].x) end++;
    const avg = (start + end) / 2 + 1;
    for (let k = start; k <= end; k++) out[order[k].i] = avg;
    start = end + 1;
  }
  return out;
}

/** Spearman's rank correlation; undefined below 3 pairs or with no spread. */
export function spearman(
  xs: readonly number[],
  ys: readonly number[],
): number | undefined {
  const n = xs.length;
  if (n !== ys.length || n < 3) return undefined;
  const rx = ranks(xs);
  const ry = ranks(ys);
  const mean = (n + 1) / 2;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (rx[i] - mean) * (ry[i] - mean);
    sxx += (rx[i] - mean) ** 2;
    syy += (ry[i] - mean) ** 2;
  }
  if (sxx === 0 || syy === 0) return undefined;
  return sxy / Math.sqrt(sxx * syy);
}

const ZH_KEYS = ["name:zh", "name:zh-Hant", "name:zh-TW", "name:zh-Hans"];
const ZH_HANT_KEYS = ["name:zh-Hant", "name:zh-TW"];

export interface OsmCoverage {
  count: number;
  /** Any Chinese name tag. */
  zhName: number;
  /** A Traditional Chinese name tag specifically. */
  zhHantName: number;
  openingHours: number;
  website: number;
  wikidata: number;
}

export function osmCoverage(
  pool: readonly OsmPlaceCandidate[],
  localNameIsZhHant = false,
): OsmCoverage {
  const local = localNameIsZhHant ? ["name"] : [];
  const has = (keys: string[]) =>
    pool.filter((c) => [...local, ...keys].some((k) => c.osm.names[k])).length;
  return {
    count: pool.length,
    zhName: has(ZH_KEYS),
    zhHantName: has(ZH_HANT_KEYS),
    openingHours: pool.filter((c) => c.osm.openingHours).length,
    website: pool.filter((c) => c.osm.website).length,
    wikidata: pool.filter((c) => c.osm.wikidata).length,
  };
}

export interface GoogleCoverage {
  count: number;
  /** Google answered zh-TW with a Chinese name rather than a local one. */
  zhName: number;
  openingHours: number;
  website: number;
}

export function googleCoverage(
  pool: readonly GoogleEvalPlace[],
): GoogleCoverage {
  return {
    count: pool.length,
    zhName: pool.filter((p) => p.nameLanguage?.startsWith("zh")).length,
    openingHours: pool.filter((p) => p.hasOpeningHours).length,
    website: pool.filter((p) => p.hasWebsite).length,
  };
}

type Coords = { lat: number; lng: number };

export interface EvalDeps {
  fetchOsm: (
    coords: Coords,
    types: readonly string[],
    radius: number,
  ) => Promise<OsmPlaceCandidate[] | undefined>;
  fetchSitelinks: (
    ids: readonly string[],
  ) => Promise<Map<string, number> | undefined>;
  /** Absent in the free run. */
  fetchGoogle?: (
    coords: Coords,
    types: readonly string[],
    radius: number,
  ) => Promise<GoogleEvalPlace[] | undefined>;
}

export interface CategoryReport {
  key: string;
  /** Undefined when Overpass failed. */
  osm?: OsmCoverage;
  /** Google types with no OSM equivalent: OSM was asked for fewer. */
  unmappedTypes: string[];
  /** Undefined when not run or any call failed. */
  google?: GoogleCoverage;
  /** Google places found in the city's OSM pools by name and distance. */
  googleInOsm?: { matched: number; total: number };
}

export interface CityReport {
  city: string;
  categories: CategoryReport[];
  /** Undefined when the pool it reads failed. */
  mustSee: {
    osm?: HitRate;
    osmWithExtra?: HitRate;
    google?: HitRate;
  };
  /** Sitelinks vs Google review count over sights found in both. */
  popularity?: { pairs: number; rho?: number };
  sitelinksFailed: boolean;
}

async function googlePool(
  fetchGoogle: NonNullable<EvalDeps["fetchGoogle"]>,
  center: Coords,
  calls: readonly (readonly string[])[],
  radius: number,
): Promise<GoogleEvalPlace[] | undefined> {
  const byId = new Map<string, GoogleEvalPlace>();
  for (const types of calls) {
    const got = await fetchGoogle(center, types, radius);
    if (!got) return undefined;
    for (const p of got) if (!byId.has(p.placeId)) byId.set(p.placeId, p);
  }
  return [...byId.values()];
}

export async function evaluateCity(
  city: EvalCity,
  deps: EvalDeps,
): Promise<CityReport> {
  const osmPools = new Map<string, OsmPlaceCandidate[] | undefined>();
  const googlePools = new Map<string, GoogleEvalPlace[] | undefined>();

  for (const cat of EVAL_CATEGORIES) {
    const types = cat.googleCalls.flat();
    osmPools.set(cat.key, await deps.fetchOsm(city.center, types, cat.radius));
    if (deps.fetchGoogle) {
      googlePools.set(
        cat.key,
        await googlePool(
          deps.fetchGoogle,
          city.center,
          cat.googleCalls,
          cat.radius,
        ),
      );
    }
  }
  const sightsRadius = EVAL_CATEGORIES[0].radius;
  const extra = await deps.fetchOsm(
    city.center,
    OSM_EXTRA_SIGHT_TYPES,
    sightsRadius,
  );

  // Every OSM place the city returned, for matching Google places that OSM
  // files under another category (a temple Google calls an attraction).
  const allOsm = new Map<string, OsmPlaceCandidate>();
  for (const pool of [...osmPools.values(), extra]) {
    for (const c of pool ?? []) allOsm.set(c.placeId, c);
  }
  const osmList = [...allOsm.values()];
  const matchInOsm = (g: GoogleEvalPlace) =>
    findNamedNear([g.name], g, osmList, osmNames, GOOGLE_OSM_MATCH_KM);

  const categories: CategoryReport[] = EVAL_CATEGORIES.map((cat) => {
    const osm = osmPools.get(cat.key);
    const google = googlePools.get(cat.key);
    return {
      key: cat.key,
      ...(osm ? { osm: osmCoverage(osm, city.localNameIsZhHant) } : {}),
      unmappedTypes: unmappedTypes(cat.googleCalls.flat()),
      ...(google
        ? {
            google: googleCoverage(google),
            googleInOsm: {
              matched: google.filter((g) => matchInOsm(g)).length,
              total: google.length,
            },
          }
        : {}),
    };
  });

  const sights = osmPools.get("sights");
  const googleSights = googlePools.get("sights");
  const mustSee: CityReport["mustSee"] = {
    ...(sights ? { osm: mustSeeHitRate(city.mustSee, sights, osmNames) } : {}),
    ...(sights && extra
      ? {
          osmWithExtra: mustSeeHitRate(
            city.mustSee,
            [...sights, ...extra],
            osmNames,
          ),
        }
      : {}),
    ...(googleSights
      ? {
          google: mustSeeHitRate(city.mustSee, googleSights, (g) => [g.name]),
        }
      : {}),
  };

  const wikidataIds = [...(sights ?? []), ...(extra ?? [])].flatMap((c) =>
    c.osm.wikidata ? [c.osm.wikidata] : [],
  );
  // Sitelinks only feed the comparison with Google's review counts.
  const sitelinks = !deps.fetchGoogle
    ? undefined
    : wikidataIds.length > 0
      ? await deps.fetchSitelinks(wikidataIds)
      : new Map<string, number>();

  let popularity: CityReport["popularity"];
  if (googleSights && sitelinks) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const g of googleSights) {
      const wikidata = matchInOsm(g)?.osm.wikidata;
      if (g.userRatingCount === undefined || !wikidata) continue;
      xs.push(sitelinks.get(wikidata) ?? 0);
      ys.push(g.userRatingCount);
    }
    const rho = spearman(xs, ys);
    popularity = { pairs: xs.length, ...(rho !== undefined ? { rho } : {}) };
  }

  return {
    city: city.key,
    categories,
    mustSee,
    ...(popularity ? { popularity } : {}),
    sitelinksFailed: !!deps.fetchGoogle && !sitelinks,
  };
}

const pct = (n: number, total: number) =>
  total === 0 ? "–" : `${Math.round((n / total) * 100)}%`;
const hitText = (h: HitRate | undefined) =>
  h ? `${h.hits}/${h.total}` : "failed";

/** A Markdown report: counts and ratios only, plus the ids of missed must-sees (our text). */
export function formatReport(reports: readonly CityReport[]): string {
  const out: string[] = [];
  for (const r of reports) {
    out.push(`## ${r.city}`, "");
    out.push(
      "| Category | OSM count | zh name | zh-Hant name | Hours | Website | Wikidata | Google count | Google zh name | Google hours | Google website | Google found in OSM |",
      "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    );
    for (const c of r.categories) {
      const o = c.osm;
      const g = c.google;
      const osmCells = o
        ? [
            o.count,
            pct(o.zhName, o.count),
            pct(o.zhHantName, o.count),
            pct(o.openingHours, o.count),
            pct(o.website, o.count),
            pct(o.wikidata, o.count),
          ]
        : ["failed", "", "", "", "", ""];
      const googleCells = g
        ? [
            g.count,
            pct(g.zhName, g.count),
            pct(g.openingHours, g.count),
            pct(g.website, g.count),
            c.googleInOsm
              ? `${c.googleInOsm.matched}/${c.googleInOsm.total}`
              : "",
          ]
        : ["–", "", "", "", ""];
      out.push(`| ${[c.key, ...osmCells, ...googleCells].join(" | ")} |`);
    }
    const unmapped = [...new Set(r.categories.flatMap((c) => c.unmappedTypes))];
    if (unmapped.length > 0) {
      out.push("", `Google types with no OSM mapping: ${unmapped.join(", ")}`);
    }
    out.push("", "Must-see hit rate:");
    const ms = r.mustSee;
    out.push(`- OSM sights: ${hitText(ms.osm)}`);
    out.push(
      `- OSM sights + places of worship and markets: ${hitText(ms.osmWithExtra)}`,
    );
    if (ms.google !== undefined || r.popularity !== undefined) {
      out.push(`- Google sights: ${hitText(ms.google)}`);
    }
    const missed = (h?: HitRate) => (h ? h.missed.join(", ") || "none" : "–");
    out.push(`- Missed by OSM (with extra): ${missed(ms.osmWithExtra)}`);
    if (ms.google) out.push(`- Missed by Google: ${missed(ms.google)}`);
    if (r.popularity) {
      const rho = r.popularity.rho;
      out.push(
        "",
        `Wikidata sitelinks vs Google review count (Spearman): ${rho === undefined ? "n/a" : rho.toFixed(2)} over ${r.popularity.pairs} sights`,
      );
    }
    if (r.sitelinksFailed) out.push("", "Wikidata sitelinks: failed");
    out.push("");
  }
  return out.join("\n");
}
