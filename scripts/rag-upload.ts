/**
 * PLAN-014 (#549, ADR-0039): upload a country's newest knowledge file and
 * every vector index built for it to R2, then point rag/current.json at that
 * version, so servers start serving it. Run after `npm run rag-build`.
 *
 *   npm run rag-upload -- <country>         what would be uploaded (reads R2, writes nothing)
 *   npm run rag-upload -- <country> --yes   upload, then switch rag/current.json last
 *
 * Needs the R2_* variables in .env with a key that can write (the server's
 * key only reads). R2 is within its free tier; no embedding, no Claude.
 */

import { readdirSync, readFileSync } from "fs";
import { join } from "path";

import {
  createR2Store,
  encodeManifest,
  MANIFEST_FORMAT,
  parseManifest,
  r2ConfigFromEnv,
  type R2Manifest,
} from "@/lib/osm/r2";
import { knowledgeFileKey, RAG_MANIFEST_KEY } from "@/lib/rag/knowledgeStore";
import { decodeVectorIndex } from "@/lib/rag/vectorIndex";

import { INDEX_DIR, loadDotEnv, newestKnowledgeFile } from "./lib/ragFiles";

const BINARY = "application/octet-stream";
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

async function main() {
  loadDotEnv();
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country || !/^[a-z]{2}$/.test(country))
    throw new Error("Usage: rag-upload <country> [--yes]");
  const yes = process.argv.includes("--yes");
  const config = r2ConfigFromEnv();
  if (!config)
    throw new Error(
      "Set R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in .env",
    );
  const r2 = createR2Store(config);

  const { path, file } = newestKnowledgeFile(country);
  const knowledge = readFileSync(path);
  const prefix = `kb-${country}-${file.version}.`;
  const indexes = readdirSync(INDEX_DIR)
    .filter((n) => n.startsWith(prefix) && n.endsWith(".vec.br"))
    .map((name) => {
      const data = readFileSync(join(INDEX_DIR, name));
      const index = decodeVectorIndex(data);
      if (
        index.source.kind !== "knowledge" ||
        index.source.country !== country ||
        index.source.version !== file.version ||
        index.ids.length !== file.chunks.length
      )
        throw new Error(`${name} doesn't match ${path}: run rag-build again`);
      return { name, data, embedder: index.embedder };
    });
  if (indexes.length === 0)
    throw new Error(
      `No index for ${path} in ${INDEX_DIR}: run npm run rag-build -- ${country} --embedder=local`,
    );

  const currentData = await r2.get(RAG_MANIFEST_KEY);
  const current: R2Manifest = currentData
    ? parseManifest(currentData)
    : { format: MANIFEST_FORMAT, countries: {} };
  console.log(`${path}: ${kb(knowledge.length)}`);
  for (const i of indexes)
    console.log(`  ${i.name}: ${i.embedder}, ${kb(i.data.length)}`);
  console.log(
    `${RAG_MANIFEST_KEY}: ${country} ${current.countries[country] ?? "(none)"} → ${file.version}`,
  );
  if (!yes) {
    console.log("nothing uploaded; add --yes to upload");
    return;
  }

  await r2.put(knowledgeFileKey(country, file.version), knowledge, BINARY);
  for (const i of indexes) await r2.put(`rag/${i.name}`, i.data, BINARY);
  console.log(`uploaded the knowledge file and ${indexes.length} indexes`);

  // Read again just before switching, so another country switched meanwhile is kept.
  const latestData = await r2.get(RAG_MANIFEST_KEY);
  const latest: R2Manifest = latestData
    ? parseManifest(latestData)
    : { format: MANIFEST_FORMAT, countries: {} };
  latest.countries[country] = file.version;
  await r2.put(RAG_MANIFEST_KEY, encodeManifest(latest), "application/json");
  console.log(`${RAG_MANIFEST_KEY} now serves ${country} ${file.version}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
