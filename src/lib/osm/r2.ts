// PLAN-010 (#480, ADR-0021, ADR-0029): the Cloudflare R2 bucket the place
// and description files are served from. Reads and writes go through the S3
// API, signed by aws4fetch; the server has a read-only key, and only the
// upload script (scripts/osm-upload.ts) has one that writes. Which version of
// each country is served is kept in current.json, written last by the upload,
// so a server never reads a version that is half uploaded.

import { AwsClient } from "aws4fetch";
import { z } from "zod";

import { placeFileName } from "./placeFile";
import { descriptionTileFileName } from "./placeDescriptions";

/** The object that says which version of each country is served. */
export const CURRENT_MANIFEST_KEY = "current.json";
/** Bumped when the manifest's fields change meaning. */
export const MANIFEST_FORMAT = 1;

export interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** The bucket from R2_* variables, or undefined when any is missing: files are then read locally. */
export function r2ConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): R2Config | undefined {
  const accountId = env.R2_ACCOUNT_ID;
  const bucket = env.R2_BUCKET;
  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY;
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey)
    return undefined;
  return { accountId, bucket, accessKeyId, secretAccessKey };
}

export const placeFileKey = (country: string, version: string) =>
  `places/${placeFileName(country, version)}`;

export const descriptionTileKey = (dir: string, tile: string) =>
  `descriptions/${dir}/${descriptionTileFileName(tile)}`;

const manifestSchema = z.object({
  format: z.literal(MANIFEST_FORMAT),
  /** Lowercase country → the place file version served, e.g. { jp: "2026-12-17" }. */
  countries: z.record(
    z.string().regex(/^[a-z]{2}$/),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ),
});
export type R2Manifest = z.infer<typeof manifestSchema>;

export function parseManifest(data: Buffer): R2Manifest {
  return manifestSchema.parse(JSON.parse(data.toString("utf8")));
}

export function encodeManifest(manifest: R2Manifest): Buffer {
  return Buffer.from(JSON.stringify(manifest, null, 2));
}

export interface R2Store {
  /** The object's bytes, or undefined when there is no such object. */
  get(key: string): Promise<Buffer | undefined>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
}

export function createR2Store(
  config: R2Config,
  fetchImpl: typeof fetch = fetch,
): R2Store {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  });
  const base = `https://${config.accountId}.r2.cloudflarestorage.com/${encodeURIComponent(config.bucket)}`;
  const url = (key: string) =>
    `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const send = async (key: string, init: RequestInit) =>
    fetchImpl(await client.sign(url(key), init));

  return {
    async get(key) {
      const res = await send(key, { method: "GET" });
      if (res.status === 404) return undefined;
      if (!res.ok) throw new Error(`R2 GET ${key}: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    async put(key, body, contentType) {
      const res = await send(key, {
        method: "PUT",
        body: new Uint8Array(body),
        headers: { "content-type": contentType },
      });
      if (!res.ok) throw new Error(`R2 PUT ${key}: HTTP ${res.status}`);
    },
  };
}
