// PLAN-008 (#446): a popularity signal for OpenStreetMap places, which have
// no ratings or review counts. A place's `wikidata` tag names an item; the
// number of Wikipedia (and sister project) pages linked to that item
// ("sitelinks") stands in for how well known it is. Experimental: only the
// evaluation script uses it, and nothing is stored.

export const WIKIDATA_API_URL = "https://www.wikidata.org/w/api.php";
/** Generic client name: no personal or project details (CLAUDE.md). */
export const WIKIDATA_USER_AGENT = "itinerary-place-source-evaluation/0.1";
/** wbgetentities accepts at most 50 ids per request. */
export const WIKIDATA_BATCH_SIZE = 50;
export const WIKIDATA_MAX_ATTEMPTS = 3;
/** First back-off after a 429, 5xx or maxlag; doubles on each retry. */
export const WIKIDATA_BACKOFF_MS = 5_000;
/** Spacing between requests: Wikimedia asks clients to go one at a time. */
export const WIKIDATA_MIN_INTERVAL_MS = 1_000;
/** Ask Wikidata to refuse the request while its replicas lag (etiquette). */
export const WIKIDATA_MAXLAG_SECONDS = 5;

const ITEM_ID = /^Q[1-9]\d*$/;

export interface WikidataDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

const defaultDeps: WikidataDeps = {
  fetch: (...args) => globalThis.fetch(...args),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

interface WbClaim {
  mainsnak?: {
    datavalue?: {
      value?: { latitude?: unknown; longitude?: unknown; globe?: unknown };
    };
  };
}

interface WbEntity {
  id?: string;
  missing?: string;
  sitelinks?: Record<string, unknown>;
  claims?: Record<string, WbClaim[]>;
  labels?: Record<string, { value?: string }>;
  redirects?: { from: string; to: string };
}

interface WbResponse {
  entities?: Record<string, WbEntity>;
  error?: { code?: string };
}

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

const entityFor = (id: string, body: WbResponse): WbEntity | undefined => {
  // A merged item answers under its new id, with redirects.from = ours.
  const e =
    body.entities?.[id] ??
    Object.values(body.entities ?? {}).find((x) => x.redirects?.from === id);
  return e && e.missing === undefined ? e : undefined;
};

/** Sitelink counts keyed by requested id; 0 when the item doesn't exist. */
export function parseSitelinkCounts(
  ids: readonly string[],
  body: WbResponse,
): Map<string, number> {
  return new Map(
    ids.map((id) => [
      id,
      Object.keys(entityFor(id, body)?.sitelinks ?? {}).length,
    ]),
  );
}

/** What an item says about a place: how well known it is, and its Chinese name. */
export interface WikidataInfo {
  sitelinks: number;
  /** A Chinese Wikipedia article: known to the travellers the app is for. */
  zhWiki: boolean;
  /** A Traditional Chinese label. */
  zhHant?: string;
  /** A Chinese label in unstated script, possibly simplified. */
  zh?: string;
}

/** Labels asked for, Traditional first. */
const ZH_HANT_LABELS = ["zh-tw", "zh-hant", "zh-hk"];
const ZH_LABELS = ["zh", "zh-hans", "zh-cn"];

export function parseWikidataInfo(
  ids: readonly string[],
  body: WbResponse,
): Map<string, WikidataInfo> {
  return new Map(
    ids.map((id) => {
      const e = entityFor(id, body);
      const label = (langs: string[]) =>
        langs.map((l) => e?.labels?.[l]?.value).find(Boolean);
      const zhHant = label(ZH_HANT_LABELS);
      const zh = label(ZH_LABELS);
      return [
        id,
        {
          sitelinks: Object.keys(e?.sitelinks ?? {}).length,
          zhWiki: !!e?.sitelinks?.zhwiki,
          ...(zhHant ? { zhHant } : {}),
          ...(zh ? { zh } : {}),
        },
      ];
    }),
  );
}

/** Wikidata's property for "coordinate location". */
const COORDINATE_PROPERTY = "P625";
/** The globe Earth coordinates are on; others (the Moon, Mars) are left out. */
const EARTH_GLOBE = "http://www.wikidata.org/entity/Q2";

/** A coordinate an item gives, as [lat, lng]. */
export type WikidataCoord = [number, number];

/**
 * Each item's coordinates on Earth (ADR-0030). Empty when the item has none:
 * an organisation or a brand rather than a place, or a missing item.
 */
export function parseWikidataCoords(
  ids: readonly string[],
  body: WbResponse,
): Map<string, WikidataCoord[]> {
  return new Map(
    ids.map((id) => {
      const claims = entityFor(id, body)?.claims?.[COORDINATE_PROPERTY] ?? [];
      const coords: WikidataCoord[] = [];
      for (const claim of claims) {
        const v = claim.mainsnak?.datavalue?.value;
        if (
          v &&
          typeof v.latitude === "number" &&
          typeof v.longitude === "number" &&
          (v.globe === undefined || v.globe === EARTH_GLOBE)
        )
          coords.push([v.latitude, v.longitude]);
      }
      return [id, coords];
    }),
  );
}

/** Fetches items in batches, spaced out and retried; `parse` reads each answer. */
function createBatchFetcher<T>(
  deps: WikidataDeps,
  params: Record<string, string>,
  parse: (ids: readonly string[], body: WbResponse) => Map<string, T>,
  unknown: T,
) {
  let lastRequestAt = -Infinity;

  async function fetchBatch(
    ids: readonly string[],
  ): Promise<Map<string, T> | undefined> {
    const url = new URL(WIKIDATA_API_URL);
    url.search = new URLSearchParams({
      action: "wbgetentities",
      ids: ids.join("|"),
      ...params,
      format: "json",
      maxlag: String(WIKIDATA_MAXLAG_SECONDS),
    }).toString();

    let backoff = WIKIDATA_BACKOFF_MS;
    for (let attempt = 1; attempt <= WIKIDATA_MAX_ATTEMPTS; attempt++) {
      const wait = lastRequestAt + WIKIDATA_MIN_INTERVAL_MS - deps.now();
      if (wait > 0) await deps.sleep(wait);
      lastRequestAt = deps.now();
      try {
        const res = await deps.fetch(url, {
          headers: { "User-Agent": WIKIDATA_USER_AGENT },
        });
        if (res.ok) {
          const body = (await res.json()) as WbResponse;
          if (!body.error) return parse(ids, body);
          if (body.error.code !== "maxlag") return undefined;
        } else if (!RETRY_STATUSES.has(res.status)) {
          return undefined;
        }
      } catch {
        // Network error: retried like a 429.
      }
      if (attempt < WIKIDATA_MAX_ATTEMPTS) {
        await deps.sleep(backoff);
        backoff *= 2;
      }
    }
    return undefined;
  }

  return async function fetchItems(
    ids: readonly string[],
  ): Promise<Map<string, T> | undefined> {
    const out = new Map<string, T>();
    const valid: string[] = [];
    for (const id of new Set(ids)) {
      if (ITEM_ID.test(id)) valid.push(id);
      else out.set(id, unknown);
    }
    for (let i = 0; i < valid.length; i += WIKIDATA_BATCH_SIZE) {
      const batch = await fetchBatch(valid.slice(i, i + WIKIDATA_BATCH_SIZE));
      if (!batch) return undefined;
      for (const [id, value] of batch) out.set(id, value);
    }
    return out;
  };
}

/**
 * Sitelink counts for `ids`. An id that isn't a well-formed item id (OSM
 * sometimes holds "Q1;Q2") or names no item counts 0. Undefined when any
 * batch fails, so a failure is never read as "not well known".
 */
export function createSitelinkFetcher(deps: WikidataDeps = defaultDeps) {
  return createBatchFetcher(
    deps,
    { props: "sitelinks" },
    parseSitelinkCounts,
    0,
  );
}

/** Like createSitelinkFetcher, with the Chinese labels too. */
export function createWikidataInfoFetcher(deps: WikidataDeps = defaultDeps) {
  return createBatchFetcher<WikidataInfo>(
    deps,
    {
      props: "sitelinks|labels",
      languages: [...ZH_HANT_LABELS, ...ZH_LABELS].join("|"),
    },
    parseWikidataInfo,
    { sitelinks: 0, zhWiki: false },
  );
}

/**
 * Each item's coordinates (parseWikidataCoords), so a place's `wikidata` tag
 * can be checked to name the place itself (ADR-0030). Undefined when a batch
 * fails, so a failure is never read as "no coordinates".
 */
export function createWikidataCoordsFetcher(deps: WikidataDeps = defaultDeps) {
  return createBatchFetcher<WikidataCoord[]>(
    deps,
    { props: "claims" },
    parseWikidataCoords,
    [],
  );
}
