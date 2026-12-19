// PLAN-008 (#445): candidate places from OpenStreetMap through the Overpass
// API, shaped like Google's PlaceCandidate so the evaluation script
// (scripts/eval-place-sources.ts) can compare the two pools. Experimental:
// nothing on the production path imports this module (a test checks).
//
// Overpass is a free, shared service with a usage policy: keep requests
// few and spaced out, and back off on 429. A failed lookup returns
// undefined, never [], so a failure isn't taken for "nothing there"
// (.claude/rules/google-places.md).

import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";

export const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
/** Generic client name: no personal or project details (CLAUDE.md). */
export const OSM_USER_AGENT = "itinerary-place-source-evaluation/0.1";
/**
 * Server-side limit Overpass enforces on a query. 25 s failed every pool on
 * 2026-12-13: a 10 km sights query took about 100 s on the shared server.
 */
export const OVERPASS_TIMEOUT_SECONDS = 180;
/** 3 left one or two pools failing per run on 2026-12-13. */
export const OVERPASS_MAX_ATTEMPTS = 5;
/** First back-off after a 429 or timeout; doubles on each retry. */
export const OVERPASS_BACKOFF_MS = 5_000;
/** Spacing between requests, per the Overpass usage policy. */
export const OVERPASS_MIN_INTERVAL_MS = 1_000;

/** One OSM tag condition, e.g. ["amenity", "restaurant"]. */
type TagFilter = readonly [key: string, value: string];

/**
 * Google place type → the OSM tags that mean the same thing. Lossy on
 * purpose: OSM has no "breakfast restaurant", so it maps to all
 * restaurants, and the evaluation counts how much that costs.
 */
export const GOOGLE_TYPE_TO_OSM: Record<string, readonly TagFilter[]> = {
  tourist_attraction: [
    ["tourism", "attraction"],
    ["tourism", "viewpoint"],
  ],
  museum: [["tourism", "museum"]],
  art_gallery: [["tourism", "gallery"]],
  park: [["leisure", "park"]],
  garden: [["leisure", "garden"]],
  amusement_park: [["tourism", "theme_park"]],
  zoo: [["tourism", "zoo"]],
  aquarium: [["tourism", "aquarium"]],
  place_of_worship: [["amenity", "place_of_worship"]],
  shopping_mall: [["shop", "mall"]],
  market: [["amenity", "marketplace"]],
  restaurant: [["amenity", "restaurant"]],
  breakfast_restaurant: [["amenity", "restaurant"]],
  brunch_restaurant: [["amenity", "restaurant"]],
  cafe: [["amenity", "cafe"]],
  bakery: [["shop", "bakery"]],
  ice_cream_shop: [["amenity", "ice_cream"]],
  bar: [["amenity", "bar"]],
  pub: [["amenity", "pub"]],
  subway_station: [["railway", "station"]],
  train_station: [["railway", "station"]],
  light_rail_station: [["railway", "station"]],
  lodging: [
    ["tourism", "hotel"],
    ["tourism", "guest_house"],
    ["tourism", "hostel"],
  ],
  hotel: [["tourism", "hotel"]],
};

/** The Google types this module has no OSM equivalent for. */
export function unmappedTypes(types: readonly string[]): string[] {
  return types.filter((t) => !GOOGLE_TYPE_TO_OSM[t]);
}

const filtersFor = (types: readonly string[]): TagFilter[] => {
  const seen = new Set<string>();
  const out: TagFilter[] = [];
  for (const t of types) {
    for (const f of GOOGLE_TYPE_TO_OSM[t] ?? []) {
      const key = f.join("=");
      if (!seen.has(key)) {
        seen.add(key);
        out.push(f);
      }
    }
  }
  return out;
};

// Values come from GOOGLE_TYPE_TO_OSM above, never from a request, but
// quote them anyway so a future entry can't break the query.
const quote = (s: string) =>
  `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Overpass QL for named places with any of `types` within `radius` metres. */
export function buildOverpassQuery(
  coords: { lat: number; lng: number },
  radius: number,
  types: readonly string[],
): string | undefined {
  const filters = filtersFor(types);
  if (filters.length === 0) return undefined;
  const around = `(around:${Math.round(radius)},${coords.lat},${coords.lng})`;
  const lines = filters.map(
    ([k, v]) => `  nwr[${quote(k)}=${quote(v)}]["name"]${around};`,
  );
  return `[out:json][timeout:${OVERPASS_TIMEOUT_SECONDS}];\n(\n${lines.join("\n")}\n);\nout center tags;`;
}

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** What OSM adds to a candidate; the evaluation reads these. */
export interface OsmPlaceCandidate extends PlaceCandidate {
  osm: {
    names: Record<string, string>;
    wikidata?: string;
    openingHours?: string;
    website?: string;
  };
}

const NAME_KEY = /^name(:.+)?$/;
/** Traditional Chinese first: the app's travellers read it. */
const DISPLAY_NAME_KEYS = ["name:zh-Hant", "name:zh-TW", "name:zh", "name"];

const ADDRESS_KEYS = [
  "addr:province",
  "addr:city",
  "addr:district",
  "addr:suburb",
  "addr:quarter",
  "addr:neighbourhood",
  "addr:street",
  "addr:block_number",
  "addr:housenumber",
];

/** The Google types in `asked` whose OSM tags this element carries. */
const matchedTypes = (
  tags: Record<string, string>,
  asked: readonly string[],
): string[] =>
  asked.filter((t) =>
    (GOOGLE_TYPE_TO_OSM[t] ?? []).some(([k, v]) => tags[k] === v),
  );

export function toCandidate(
  el: OverpassElement,
  asked: readonly string[],
): OsmPlaceCandidate | undefined {
  const tags = el.tags ?? {};
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  const name = DISPLAY_NAME_KEYS.map((k) => tags[k]).find(Boolean);
  if (lat === undefined || lng === undefined || !name) return undefined;
  const names = Object.fromEntries(
    Object.entries(tags).filter(([k]) => NAME_KEY.test(k)),
  );
  return {
    name,
    placeId: `osm:${el.type}/${el.id}`,
    lat,
    lng,
    address: ADDRESS_KEYS.map((k) => tags[k])
      .filter(Boolean)
      .join(" "),
    types: matchedTypes(tags, asked),
    osm: {
      names,
      ...(tags.wikidata ? { wikidata: tags.wikidata } : {}),
      ...(tags.opening_hours ? { openingHours: tags.opening_hours } : {}),
      ...(tags.website ? { website: tags.website } : {}),
    },
  };
}

/**
 * OSM has no popularity, so a cut to `maxCount` keeps the places most
 * likely to matter: those with a Wikidata entry, then the most described.
 */
export function rankForCut(a: OsmPlaceCandidate, b: OsmPlaceCandidate): number {
  const wiki = Number(!!b.osm.wikidata) - Number(!!a.osm.wikidata);
  if (wiki !== 0) return wiki;
  const detail = (c: OsmPlaceCandidate) =>
    Object.keys(c.osm.names).length +
    Number(!!c.osm.openingHours) +
    Number(!!c.osm.website);
  return detail(b) - detail(a);
}

export interface OsmDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

const defaultDeps: OsmDeps = {
  fetch: (...args) => globalThis.fetch(...args),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

const RETRY_STATUSES = new Set([429, 502, 503, 504]);

/** Every named place of `types` around `coords`; undefined when Overpass fails. */
export function createOsmFetcher(deps: OsmDeps = defaultDeps) {
  let lastRequestAt = -Infinity;

  async function post(query: string): Promise<OverpassElement[] | undefined> {
    let backoff = OVERPASS_BACKOFF_MS;
    for (let attempt = 1; attempt <= OVERPASS_MAX_ATTEMPTS; attempt++) {
      const wait = lastRequestAt + OVERPASS_MIN_INTERVAL_MS - deps.now();
      if (wait > 0) await deps.sleep(wait);
      lastRequestAt = deps.now();
      try {
        const res = await deps.fetch(OVERPASS_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": OSM_USER_AGENT,
          },
          body: new URLSearchParams({ data: query }).toString(),
        });
        if (res.ok) {
          const body = (await res.json()) as {
            elements?: OverpassElement[];
            remark?: string;
          };
          // A query that ran out of time still answers 200, with a remark.
          if (!body.remark?.includes("runtime error")) {
            return body.elements ?? [];
          }
          console.warn(`[overpass] attempt ${attempt}: ${body.remark}`);
        } else {
          console.warn(`[overpass] attempt ${attempt}: HTTP ${res.status}`);
          if (!RETRY_STATUSES.has(res.status)) return undefined;
        }
      } catch (err) {
        // Network error: retried like a 429.
        const cause = (err as { cause?: { code?: string } }).cause?.code;
        console.warn(
          `[overpass] attempt ${attempt}: ${cause ?? (err as Error).message}`,
        );
      }
      if (attempt < OVERPASS_MAX_ATTEMPTS) {
        await deps.sleep(backoff);
        backoff *= 2;
      }
    }
    return undefined;
  }

  return async function fetchOsmPlaces(
    coords: { lat: number; lng: number },
    types: readonly string[],
    radius: number,
  ): Promise<OsmPlaceCandidate[] | undefined> {
    const query = buildOverpassQuery(coords, radius, types);
    if (!query) return [];
    const elements = await post(query);
    if (!elements) return undefined;
    const byId = new Map<string, OsmPlaceCandidate>();
    for (const el of elements) {
      const c = toCandidate(el, types);
      if (c && !byId.has(c.placeId)) byId.set(c.placeId, c);
    }
    return [...byId.values()];
  };
}

/** A PlaceSource over OpenStreetMap; not wired into placeSource (PLAN-008). */
export function createOsmPlaceSource(deps: OsmDeps = defaultDeps): PlaceSource {
  const fetchOsmPlaces = createOsmFetcher(deps);
  return {
    name: "osm",
    // detail and match don't apply: OSM has no billing tiers and every
    // returned tag already matches a type.
    async nearby({ coords, types, radiusM, maxCount }) {
      const all = await fetchOsmPlaces(coords, types, radiusM);
      return all && [...all].sort(rankForCut).slice(0, maxCount);
    },
    // OSM has no ranked text search like Google's; the evaluation only
    // compares Nearby pools, so this always answers "couldn't look".
    async searchText() {
      return undefined;
    },
    // Not part of the PLAN-008 evaluation either.
    async nearestStation() {
      return undefined;
    },
    async resolve() {
      return null;
    },
    async lookup() {
      return null;
    },
    async display() {
      return null;
    },
  };
}
