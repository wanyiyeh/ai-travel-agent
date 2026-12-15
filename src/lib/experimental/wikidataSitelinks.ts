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

interface WbEntity {
  id?: string;
  missing?: string;
  sitelinks?: Record<string, unknown>;
  redirects?: { from: string; to: string };
}

interface WbResponse {
  entities?: Record<string, WbEntity>;
  error?: { code?: string };
}

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

/** Sitelink counts keyed by requested id; 0 when the item doesn't exist. */
export function parseSitelinkCounts(
  ids: readonly string[],
  body: WbResponse,
): Map<string, number> {
  const entities = Object.values(body.entities ?? {});
  const out = new Map<string, number>();
  for (const id of ids) {
    // A merged item answers under its new id, with redirects.from = ours.
    const e =
      body.entities?.[id] ?? entities.find((x) => x.redirects?.from === id);
    out.set(
      id,
      e && e.missing === undefined ? Object.keys(e.sitelinks ?? {}).length : 0,
    );
  }
  return out;
}

export function createSitelinkFetcher(deps: WikidataDeps = defaultDeps) {
  let lastRequestAt = -Infinity;

  async function fetchBatch(
    ids: readonly string[],
  ): Promise<Map<string, number> | undefined> {
    const url = new URL(WIKIDATA_API_URL);
    url.search = new URLSearchParams({
      action: "wbgetentities",
      ids: ids.join("|"),
      props: "sitelinks",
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
          if (!body.error) return parseSitelinkCounts(ids, body);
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

  /**
   * Sitelink counts for `ids`. An id that isn't a well-formed item id (OSM
   * sometimes holds "Q1;Q2") or names no item counts 0. Undefined when any
   * batch fails, so a failure is never read as "not well known".
   */
  return async function fetchSitelinkCounts(
    ids: readonly string[],
  ): Promise<Map<string, number> | undefined> {
    const out = new Map<string, number>();
    const valid: string[] = [];
    for (const id of new Set(ids)) {
      if (ITEM_ID.test(id)) valid.push(id);
      else out.set(id, 0);
    }
    for (let i = 0; i < valid.length; i += WIKIDATA_BATCH_SIZE) {
      const batch = await fetchBatch(valid.slice(i, i + WIKIDATA_BATCH_SIZE));
      if (!batch) return undefined;
      for (const [id, n] of batch) out.set(id, n);
    }
    return out;
  };
}
