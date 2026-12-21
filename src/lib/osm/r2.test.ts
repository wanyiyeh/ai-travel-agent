import { describe, expect, it } from "vitest";

import { r2DescriptionReader } from "./descriptionStore";
import { r2PlaceFileReader } from "./placeFileStore";
import {
  createR2Store,
  CURRENT_MANIFEST_KEY,
  encodeManifest,
  MANIFEST_FORMAT,
  parseManifest,
  placeFileKey,
  r2ConfigFromEnv,
  type R2Config,
} from "./r2";

const config: R2Config = {
  accountId: "acct123",
  bucket: "osm-places",
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "secret",
};
const R2_HOST = "acct123.r2.cloudflarestorage.com";

/** A bucket in memory behind a fetch that only answers R2's own host (R6). */
function fakeBucket(objects: Record<string, string> = {}) {
  const store = new Map(Object.entries(objects).map(([k, v]) => [k, v]));
  const requests: Request[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const req = input as Request;
    requests.push(req);
    const url = new URL(req.url);
    if (url.hostname !== R2_HOST) throw new Error(`unexpected ${url.hostname}`);
    const key = decodeURIComponent(
      url.pathname.slice(`/${config.bucket}/`.length),
    );
    if (req.method === "PUT") {
      store.set(key, await req.text());
      return new Response(null, { status: 200 });
    }
    const body = store.get(key);
    return body === undefined
      ? new Response("NoSuchKey", { status: 404 })
      : new Response(body, { status: 200 });
  }) as typeof fetch;
  return { r2: createR2Store(config, fetchImpl), store, requests };
}

// Story: the server reads the place and description files from a private R2
// bucket with a signed request, and serves the version current.json names
// (ADR-0029); without R2 settings it keeps reading the local folder.
describe("r2ConfigFromEnv", () => {
  it("needs every R2 variable", () => {
    const env = {
      R2_ACCOUNT_ID: "a",
      R2_BUCKET: "b",
      R2_ACCESS_KEY_ID: "c",
      R2_SECRET_ACCESS_KEY: "d",
    };
    expect(r2ConfigFromEnv(env)).toEqual({
      accountId: "a",
      bucket: "b",
      accessKeyId: "c",
      secretAccessKey: "d",
    });
    expect(r2ConfigFromEnv({ ...env, R2_SECRET_ACCESS_KEY: "" })).toBe(
      undefined,
    );
  });
});

describe("createR2Store", () => {
  it("signs requests to the bucket and tells a missing object from an error", async () => {
    const { r2, requests } = fakeBucket({ "a/b.json": "hi" });
    expect((await r2.get("a/b.json"))?.toString()).toBe("hi");
    expect(await r2.get("missing")).toBeUndefined();
    expect(requests[0].headers.get("authorization")).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\//,
    );

    const failing = createR2Store(
      config,
      (async () => new Response("", { status: 403 })) as typeof fetch,
    );
    await expect(failing.get("x")).rejects.toThrow("HTTP 403");
  });

  it("writes objects", async () => {
    const { r2, store } = fakeBucket();
    await r2.put("current.json", Buffer.from("{}"), "application/json");
    expect(store.get("current.json")).toBe("{}");
  });
});

describe("r2PlaceFileReader", () => {
  const manifest = encodeManifest({
    format: MANIFEST_FORMAT,
    countries: { jp: "2026-12-17" },
  }).toString();

  it("reads the version current.json serves", async () => {
    const { r2 } = fakeBucket({
      [CURRENT_MANIFEST_KEY]: manifest,
      [placeFileKey("jp", "2026-12-17")]: "jp bytes",
      [placeFileKey("jp", "2026-11-01")]: "old bytes",
    });
    expect((await r2PlaceFileReader(r2)("jp")).toString()).toBe("jp bytes");
  });

  it("fails for a country current.json doesn't serve, or without current.json", async () => {
    const { r2 } = fakeBucket({ [CURRENT_MANIFEST_KEY]: manifest });
    await expect(r2PlaceFileReader(r2)("kr")).rejects.toThrow("serves no kr");
    await expect(r2PlaceFileReader(fakeBucket().r2)("jp")).rejects.toThrow(
      CURRENT_MANIFEST_KEY,
    );
  });

  it("refuses a manifest of another format", () => {
    expect(() =>
      parseManifest(Buffer.from(JSON.stringify({ format: 99, countries: {} }))),
    ).toThrow();
  });
});

describe("r2DescriptionReader", () => {
  it("reads a tile from the place file version's folder", async () => {
    const { r2 } = fakeBucket({
      "descriptions/jp-2026-12-17/142_559.json.br": "tile",
    });
    const read = r2DescriptionReader(r2);
    expect((await read("jp-2026-12-17", "142_559"))?.toString()).toBe("tile");
    expect(await read("jp-2026-12-17", "0_0")).toBeUndefined();
  });
});
