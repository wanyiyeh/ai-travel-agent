/**
 * PLAN-014 (#549): embed a country's newest knowledge file into a vector
 * index, .cache/rag/index/kb-<country>-<version>.<embedder>.vec.br (not in
 * git). `npm run rag-upload` then puts it on R2 (ADR-0039).
 *
 *   npm run rag-build -- jp                         the free hashing embedder (dev:free, MOCK_AI)
 *   npm run rag-build -- jp --embedder=local        free: the model a server runs (ADR-0039), on this machine
 *   npm run rag-build -- jp --embedder=voyage       free: the pieces and a rough token count
 *   npm run rag-build -- jp --embedder=voyage --yes REAL Voyage calls (VOYAGE_API_KEY, VOYAGE_MODEL)
 *
 * PAID with --embedder=voyage --yes: confirm before running (CLAUDE.md R1).
 * Vectors already made are reused from .cache/rag/embeddings/.
 */

import { join } from "path";

import { embedderFromEnv } from "@/lib/rag/embed";
import { chunkDocument } from "@/lib/rag/knowledgeFile";
import {
  buildVectorIndex,
  encodeVectorIndex,
  indexFileName,
} from "@/lib/rag/vectorIndex";

import {
  arg,
  cachedEmbedder,
  INDEX_DIR,
  loadDotEnv,
  newestKnowledgeFile,
  roughTokens,
  writeFileMakingDir,
} from "./lib/ragFiles";

async function main() {
  loadDotEnv();
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country)
    throw new Error(
      "Usage: rag-build <country> [--embedder=hash|local|voyage] [--yes]",
    );
  const which = arg("embedder") ?? "hash";
  const { path, file } = newestKnowledgeFile(country);
  const documents = file.chunks.map(chunkDocument);
  console.log(
    `${path}: ${file.articles.length} articles, ${documents.length} pieces`,
  );

  if (which === "voyage" && !process.argv.includes("--yes")) {
    console.log(
      `~${roughTokens(documents)} tokens to embed with ${which}. Add --yes to pay for it.`,
    );
    return;
  }
  const embedder = cachedEmbedder(
    embedderFromEnv({
      ...process.env,
      MOCK_AI: undefined,
      RAG_EMBEDDER: which,
    }),
  );
  const vectors = await embedder.embed(documents, "document");
  embedder.save();
  const source = { kind: "knowledge" as const, country, version: file.version };
  const index = buildVectorIndex(
    embedder.id,
    source,
    file.chunks.map((c, i) => ({ id: c.id, vector: vectors[i] })),
  );
  const out = join(INDEX_DIR, indexFileName(source, embedder.id));
  writeFileMakingDir(out, encodeVectorIndex(index));
  console.log(`${embedder.misses} new vectors, ${index.dims} dims → ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
