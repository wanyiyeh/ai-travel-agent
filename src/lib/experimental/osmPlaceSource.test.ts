import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  OSM_USER_AGENT,
  OVERPASS_BACKOFF_MS,
  OVERPASS_MAX_ATTEMPTS,
  buildOverpassQuery,
  createOsmPlaceSource,
  toCandidate,
  unmappedTypes,
  type OsmDeps,
  type OsmPlaceCandidate,
} from "./osmPlaceSource";

const TOKYO = { lat: 35.6812, lng: 139.7671 };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** Fake Overpass: answers only its own host (R6), one response per call. */
function fakeDeps(responses: Array<Response | Error>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const sleeps: number[] = [];
  let clock = 0;
  const deps: OsmDeps = {
    fetch: vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (new URL(url).hostname !== "overpass-api.de") {
        throw new Error(`unexpected host: ${url}`);
      }
      calls.push({ url, init });
      const next = responses.shift();
      if (!next) throw new Error("no more fake responses");
      if (next instanceof Error) throw next;
      return next;
    }) as unknown as typeof fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
  };
  return { deps, calls, sleeps };
}

const nearby = (deps: OsmDeps, types: string[], maxCount = 20) =>
  createOsmPlaceSource(deps).nearby({
    coords: TOKYO,
    types,
    radiusM: 1000,
    maxCount,
    detail: "basic",
    match: "any",
  });

describe("buildOverpassQuery", () => {
  it("asks for named nodes, ways and relations around the point", () => {
    const q = buildOverpassQuery(TOKYO, 1500.4, ["restaurant", "cafe"])!;
    expect(q).toContain(
      `nwr["amenity"="restaurant"]["name"](around:1500,35.6812,139.7671);`,
    );
    expect(q).toContain(`nwr["amenity"="cafe"]["name"]`);
    expect(q).toContain("out center tags;");
  });

  it("asks for a shared OSM tag only once", () => {
    const q = buildOverpassQuery(TOKYO, 800, [
      "subway_station",
      "train_station",
      "light_rail_station",
    ])!;
    expect(q.match(/"railway"="station"/g)).toHaveLength(1);
  });

  it("returns undefined when no type maps to OSM", () => {
    expect(buildOverpassQuery(TOKYO, 800, ["dentist"])).toBeUndefined();
    expect(unmappedTypes(["dentist", "cafe"])).toEqual(["dentist"]);
  });
});

describe("toCandidate", () => {
  it("prefers the Traditional Chinese name and keeps every name tag", () => {
    const c = toCandidate(
      {
        type: "node",
        id: 1,
        lat: 35.7,
        lon: 139.8,
        tags: {
          amenity: "cafe",
          name: "珈琲店",
          "name:en": "Coffee House",
          "name:zh-Hant": "咖啡店",
          opening_hours: "Mo-Su 08:00-20:00",
          wikidata: "Q1",
          website: "https://example.com",
        },
      },
      ["cafe", "restaurant"],
    )!;
    expect(c.name).toBe("咖啡店");
    expect(c.placeId).toBe("osm:node/1");
    expect(c.types).toEqual(["cafe"]);
    expect(c.osm).toEqual({
      names: {
        name: "珈琲店",
        "name:en": "Coffee House",
        "name:zh-Hant": "咖啡店",
      },
      wikidata: "Q1",
      openingHours: "Mo-Su 08:00-20:00",
      website: "https://example.com",
    });
  });

  it("places a way at its center and builds the address from addr tags", () => {
    const c = toCandidate(
      {
        type: "way",
        id: 2,
        center: { lat: 37.5, lon: 127 },
        tags: {
          tourism: "museum",
          name: "Museum",
          "addr:city": "Seoul",
          "addr:street": "Sejong-daero",
          "addr:housenumber": "1",
        },
      },
      ["museum"],
    )!;
    expect([c.lat, c.lng]).toEqual([37.5, 127]);
    expect(c.address).toBe("Seoul Sejong-daero 1");
  });

  it("drops an element without coordinates or a name", () => {
    expect(
      toCandidate({ type: "relation", id: 3, tags: { name: "x" } }, []),
    ).toBeUndefined();
    expect(
      toCandidate({ type: "node", id: 4, lat: 1, lon: 1, tags: {} }, []),
    ).toBeUndefined();
  });
});

describe("createOsmPlaceSource().nearby", () => {
  it("posts the query with a generic User-Agent and dedupes elements", async () => {
    const el = {
      type: "node",
      id: 9,
      lat: 35.68,
      lon: 139.76,
      tags: { amenity: "restaurant", name: "A" },
    };
    const { deps, calls } = fakeDeps([
      json({ elements: [el, el, { ...el, type: "way", center: el }] }),
    ]);
    const out = (await nearby(deps, ["restaurant"])) as OsmPlaceCandidate[];
    expect(out.map((c) => c.placeId)).toEqual(["osm:node/9", "osm:way/9"]);
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe(OSM_USER_AGENT);
    expect(String(calls[0].init?.body)).toContain("data=");
  });

  it("keeps places with Wikidata first when cutting to maxCount", async () => {
    const node = (id: number, tags: Record<string, string>) => ({
      type: "node",
      id,
      lat: 35.68,
      lon: 139.76,
      tags: { tourism: "attraction", name: `P${id}`, ...tags },
    });
    const { deps } = fakeDeps([
      json({
        elements: [
          node(1, {}),
          node(2, { "name:en": "Two" }),
          node(3, { wikidata: "Q3" }),
        ],
      }),
    ]);
    const out = await nearby(deps, ["tourist_attraction"], 2);
    expect(out?.map((c) => c.name)).toEqual(["P3", "P2"]);
  });

  it("returns [] when Overpass finds nothing", async () => {
    const { deps } = fakeDeps([json({ elements: [] })]);
    expect(await nearby(deps, ["cafe"])).toEqual([]);
  });

  it("returns [] without a request when no type maps to OSM", async () => {
    const { deps, calls } = fakeDeps([]);
    expect(await nearby(deps, ["dentist"])).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("backs off and retries after a 429, then succeeds", async () => {
    const { deps, calls, sleeps } = fakeDeps([
      json({}, 429),
      new Error("network"),
      json({ elements: [] }),
    ]);
    expect(await nearby(deps, ["cafe"])).toEqual([]);
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([OVERPASS_BACKOFF_MS, OVERPASS_BACKOFF_MS * 2]);
  });

  it("returns undefined, not [], when every attempt fails", async () => {
    const { deps, calls } = fakeDeps(
      Array.from({ length: OVERPASS_MAX_ATTEMPTS }, () => json({}, 504)),
    );
    expect(await nearby(deps, ["cafe"])).toBeUndefined();
    expect(calls).toHaveLength(OVERPASS_MAX_ATTEMPTS);
  });

  it("treats a timed-out query (200 with a runtime error) as a failure", async () => {
    const timedOut = () =>
      json({ elements: [], remark: "runtime error: Query timed out" });
    const { deps } = fakeDeps(
      Array.from({ length: OVERPASS_MAX_ATTEMPTS }, timedOut),
    );
    expect(await nearby(deps, ["cafe"])).toBeUndefined();
  });

  it("gives up at once on a 400", async () => {
    const { deps, calls } = fakeDeps([json({}, 400)]);
    expect(await nearby(deps, ["cafe"])).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("spaces consecutive requests out", async () => {
    const { deps, sleeps } = fakeDeps([
      json({ elements: [] }),
      json({ elements: [] }),
    ]);
    const source = createOsmPlaceSource(deps);
    await source.nearby({ coords: TOKYO, types: ["cafe"], radiusM: 500, maxCount: 5, detail: "basic", match: "any" });
    await source.nearby({ coords: TOKYO, types: ["cafe"], radiusM: 500, maxCount: 5, detail: "basic", match: "any" });
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]).toBeGreaterThan(0);
  });
});

describe("searchText", () => {
  it("answers undefined: OSM has no ranked text search", async () => {
    const { deps, calls } = fakeDeps([]);
    expect(
      await createOsmPlaceSource(deps).searchText({
        query: "ramen",
        coords: TOKYO,
        radiusM: 1000,
        type: "restaurant",
        detail: "basic",
      }),
    ).toBeUndefined();
    expect(calls).toHaveLength(0);
  });
});

describe("production code", () => {
  it("never imports the experimental module", () => {
    const root = path.resolve(__dirname, "../..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (full !== __dirname) walk(full);
        } else if (
          /\.tsx?$/.test(entry.name) &&
          !/\.test\.tsx?$/.test(entry.name) &&
          readFileSync(full, "utf8").includes("experimental/")
        ) {
          offenders.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
