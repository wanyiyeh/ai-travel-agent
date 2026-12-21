import { describe, expect, it } from "vitest";
import {
  WIKIDATA_BACKOFF_MS,
  WIKIDATA_BATCH_SIZE,
  WIKIDATA_MAX_ATTEMPTS,
  WIKIDATA_USER_AGENT,
  createSitelinkFetcher,
  createWikidataCoordsFetcher,
  parseSitelinkCounts,
  parseWikidataCoords,
  parseWikidataInfo,
  type WikidataDeps,
} from "./wikidataSitelinks";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const links = (n: number) =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [`wiki${i}`, { site: `wiki${i}` }]),
  );

/** Fake Wikidata: answers only its own host (R6). */
function fakeDeps(respond: (ids: string[]) => Response | Error) {
  const requests: Array<{ ids: string[]; headers: Record<string, string> }> =
    [];
  const sleeps: number[] = [];
  let clock = 0;
  const deps: WikidataDeps = {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.hostname !== "www.wikidata.org") {
        throw new Error(`unexpected host: ${url.hostname}`);
      }
      const ids = (url.searchParams.get("ids") ?? "").split("|");
      requests.push({ ids, headers: init?.headers as Record<string, string> });
      const r = respond(ids);
      if (r instanceof Error) throw r;
      return r;
    }) as typeof fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
  };
  return { deps, requests, sleeps };
}

const entitiesFor = (ids: string[]) =>
  json({
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, sitelinks: links(Number(id.slice(1)) % 7) }]),
    ),
  });

describe("parseSitelinkCounts", () => {
  it("counts sitelinks, follows a merged item, and gives a missing one 0", () => {
    const counts = parseSitelinkCounts(["Q1", "Q2", "Q3"], {
      entities: {
        Q1: { id: "Q1", sitelinks: links(3) },
        Q9: {
          id: "Q9",
          sitelinks: links(5),
          redirects: { from: "Q2", to: "Q9" },
        },
        Q3: { id: "Q3", missing: "" },
      },
    });
    expect([...counts]).toEqual([
      ["Q1", 3],
      ["Q2", 5],
      ["Q3", 0],
    ]);
  });
});

describe("createSitelinkFetcher", () => {
  it("splits ids into batches, dedupes, and sends a generic User-Agent", async () => {
    const ids = Array.from(
      { length: WIKIDATA_BATCH_SIZE + 3 },
      (_, i) => `Q${i + 1}`,
    );
    const { deps, requests } = fakeDeps(entitiesFor);
    const counts = await createSitelinkFetcher(deps)([...ids, "Q1"]);
    expect(requests.map((r) => r.ids.length)).toEqual([WIKIDATA_BATCH_SIZE, 3]);
    expect(requests[0].headers["User-Agent"]).toBe(WIKIDATA_USER_AGENT);
    expect(counts?.size).toBe(ids.length);
    expect(counts?.get("Q8")).toBe(1);
  });

  it("spaces batches out", async () => {
    const ids = Array.from(
      { length: WIKIDATA_BATCH_SIZE + 1 },
      (_, i) => `Q${i + 1}`,
    );
    const { deps, sleeps } = fakeDeps(entitiesFor);
    await createSitelinkFetcher(deps)(ids);
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]).toBeGreaterThan(0);
  });

  it("gives malformed ids 0 without asking Wikidata", async () => {
    const { deps, requests } = fakeDeps(entitiesFor);
    const counts = await createSitelinkFetcher(deps)(["Q1;Q2", "foo", "Q0"]);
    expect([...counts!]).toEqual([
      ["Q1;Q2", 0],
      ["foo", 0],
      ["Q0", 0],
    ]);
    expect(requests).toHaveLength(0);
  });

  it("retries a 429, a network error and maxlag, then succeeds", async () => {
    const answers: Array<Response | Error> = [
      json({}, 429),
      new Error("network"),
    ];
    const { deps, sleeps } = fakeDeps(
      (ids) => answers.shift() ?? entitiesFor(ids),
    );
    expect((await createSitelinkFetcher(deps)(["Q3"]))?.get("Q3")).toBe(3);
    expect(sleeps).toEqual([WIKIDATA_BACKOFF_MS, WIKIDATA_BACKOFF_MS * 2]);

    const lagged = fakeDeps((ids) =>
      lagged.requests.length === 1
        ? json({ error: { code: "maxlag" } })
        : entitiesFor(ids),
    );
    expect((await createSitelinkFetcher(lagged.deps)(["Q3"]))?.get("Q3")).toBe(
      3,
    );
  });

  it("returns undefined, not zeros, when a batch keeps failing", async () => {
    const { deps, requests } = fakeDeps(() => json({}, 503));
    expect(await createSitelinkFetcher(deps)(["Q1"])).toBeUndefined();
    expect(requests).toHaveLength(WIKIDATA_MAX_ATTEMPTS);
  });

  it("gives up at once on an API error other than maxlag", async () => {
    const { deps, requests } = fakeDeps(() =>
      json({ error: { code: "no-such-entity" } }),
    );
    expect(await createSitelinkFetcher(deps)(["Q1"])).toBeUndefined();
    expect(requests).toHaveLength(1);
  });

  it("returns an empty map for no ids", async () => {
    const { deps, requests } = fakeDeps(entitiesFor);
    expect((await createSitelinkFetcher(deps)([]))?.size).toBe(0);
    expect(requests).toHaveLength(0);
  });
});

describe("parseWikidataInfo", () => {
  it("prefers a Traditional label and keeps an unstated one apart", () => {
    const info = parseWikidataInfo(["Q1", "Q2", "Q3"], {
      entities: {
        Q1: {
          id: "Q1",
          sitelinks: { zhwiki: {}, enwiki: {} },
          labels: { "zh-tw": { value: "淺草寺" }, zh: { value: "浅草寺" } },
        },
        Q2: { id: "Q2", labels: { zh: { value: "首尔塔" } } },
        Q3: { id: "Q3", missing: "" },
      },
    });
    expect(info.get("Q1")).toEqual({
      sitelinks: 2,
      zhWiki: true,
      zhHant: "淺草寺",
      zh: "浅草寺",
    });
    expect(info.get("Q2")).toEqual({
      sitelinks: 0,
      zhWiki: false,
      zh: "首尔塔",
    });
    expect(info.get("Q3")).toEqual({ sitelinks: 0, zhWiki: false });
  });
});

describe("parseWikidataCoords", () => {
  it("keeps Earth coordinates and gives an item without any none", () => {
    const at = (latitude: number, longitude: number, globe?: string) => ({
      mainsnak: { datavalue: { value: { latitude, longitude, globe } } },
    });
    const coords = parseWikidataCoords(["Q1", "Q2", "Q3", "Q4"], {
      entities: {
        Q1: {
          id: "Q1",
          claims: {
            P625: [
              at(35.7, 139.8, "http://www.wikidata.org/entity/Q2"),
              at(1, 2, "http://www.wikidata.org/entity/Q405"),
              { mainsnak: {} },
            ],
          },
        },
        Q2: { id: "Q2", claims: { P31: [] } },
        Q3: { id: "Q3", missing: "" },
        Q4: { id: "Q4", claims: { P625: [at(34.6, 135.5)] } },
      },
    });
    expect(coords.get("Q1")).toEqual([[35.7, 139.8]]);
    expect(coords.get("Q2")).toEqual([]);
    expect(coords.get("Q3")).toEqual([]);
    expect(coords.get("Q4")).toEqual([[34.6, 135.5]]);
  });
});

describe("createWikidataCoordsFetcher", () => {
  it("asks for claims and gives a malformed id none", async () => {
    const { deps, requests } = fakeDeps((ids) =>
      json({ entities: Object.fromEntries(ids.map((id) => [id, { id }])) }),
    );
    const got = await createWikidataCoordsFetcher(deps)(["Q5", "Q1;Q2"]);
    expect(got?.get("Q5")).toEqual([]);
    expect(got?.get("Q1;Q2")).toEqual([]);
    expect(requests.map((r) => r.ids)).toEqual([["Q5"]]);
  });
});
