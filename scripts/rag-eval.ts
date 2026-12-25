/**
 * PLAN-014 (#546): compare retrievers on the hand-labelled sets in
 * scripts/rag-eval/, for the ADR on which embedder and storage to use.
 *
 *   npm run rag-eval -- knowledge                        free: bm25 and hash
 *   npm run rag-eval -- places                           free: bm25 and hash
 *   npm run rag-eval -- knowledge --candidates=bm25,hash,voyage
 *                                                        free: the token count Voyage would bill
 *   npm run rag-eval -- knowledge --candidates=voyage --yes
 *                                                        REAL Voyage calls (VOYAGE_API_KEY, VOYAGE_MODEL)
 *   npm run rag-eval -- knowledge --candidates=local     an open-source model run on this machine;
 *                                                        needs `npm i --no-save @huggingface/transformers`
 *                                                        (RAG_LOCAL_MODEL picks it, RAG_LOCAL_DTYPE its precision: q8 by default,
 *                                                        RAG_LOCAL_DEVICE picks cpu, dml (Windows GPU) or webgpu)
 *   npm run rag-eval -- knowledge --country=jp           one country only
 *   npm run rag-eval -- places --max-places=20000        more places per city than the
 *                                                        default nearest PLACE_EVAL_MAX_PER_CITY
 *
 * PAID with voyage --yes: confirm before running (CLAUDE.md R1). Vectors
 * already made are reused from .cache/rag/embeddings/, so a re-run only pays
 * for new text. "local" downloads its model once (free) from Hugging Face.
 *
 * Knowledge reads the newest .cache/rag/knowledge files (npm run
 * rag-fetch-wikivoyage); places read the newest OSM place files and their
 * descriptions. Prints a table and writes eval-results/rag-<set>-<time>.json.
 * No Claude, no Google.
 */

import { readFileSync } from "fs";
import { join } from "path";

import { haversineKm } from "@/lib/geo";
import {
  localDescriptionReader,
  placeDescriptionLookup,
} from "@/lib/osm/descriptionStore";
import { decodePlaceFile, type PackagedPlace } from "@/lib/osm/placeFile";
import { localPlaceFileReader } from "@/lib/osm/placeFileStore";
import {
  embedderFromEnv,
  hashEmbedder,
  normalize,
  type Embedder,
} from "@/lib/rag/embed";
import {
  buildBm25,
  mean,
  precisionAtK,
  recallAtK,
  reciprocalRank,
  searchBm25,
} from "@/lib/rag/evalMetrics";
import {
  chunkMatches,
  knowledgeQuestionSchema,
  placeMatches,
  placeQuerySchema,
  type KnowledgeQuestion,
} from "@/lib/rag/evalSets";
import { chunkDocument, type KnowledgeChunk } from "@/lib/rag/knowledgeFile";
import { placeDocument } from "@/lib/rag/placeDocuments";
import { searchIndex } from "@/lib/rag/retrieve";
import { buildVectorIndex } from "@/lib/rag/vectorIndex";

import {
  arg,
  cachedEmbedder,
  loadDotEnv,
  newestKnowledgeFile,
  roughTokens,
  writeFileMakingDir,
} from "./lib/ragFiles";

/** The k the acceptance numbers are reported at. */
const K = 5;
/** Ranks looked at for reciprocal rank. */
const MRR_DEPTH = 10;
/** Places searched for a query: those this close to the city's centre ... */
const PLACE_EVAL_RADIUS_KM = 10;
/**
 * ... at most this many, nearest first, to keep a paid run small. In big
 * cities it is reached well inside the radius, so a sight a few km out (an
 * aquarium by the port) may not be searched: --max-places raises it.
 */
const PLACE_EVAL_MAX_PER_CITY = 3000;
const DEFAULT_LOCAL_MODEL = "Xenova/multilingual-e5-small";
const DEFAULT_LOCAL_DTYPE = "q8";
const ALL_FREE = ["bm25", "hash"];

/** A ranked list of row numbers for a query, among the allowed rows. */
interface Retriever {
  name: string;
  search(
    query: string,
    k: number,
    allow?: (row: number) => boolean,
  ): Promise<number[]>;
  /** Average milliseconds per query, filled in as it runs. */
  queryMs: number[];
}

function bm25Retriever(documents: string[]): Retriever {
  const index = buildBm25(documents);
  const r: Retriever = {
    name: "bm25",
    queryMs: [],
    async search(query, k, allow) {
      const t = performance.now();
      const rows = searchBm25(index, query, k, allow).map((h) => h.row);
      r.queryMs.push(performance.now() - t);
      return rows;
    },
  };
  return r;
}

async function vectorRetriever(
  embedder: Embedder,
  documents: string[],
): Promise<Retriever> {
  const vectors = await embedder.embed(documents, "document");
  const index = buildVectorIndex(
    embedder.id,
    { kind: "knowledge", country: "xx", version: "eval" },
    vectors.map((vector, i) => ({ id: String(i), vector })),
  );
  const r: Retriever = {
    name: embedder.id,
    queryMs: [],
    async search(query, k, allow) {
      const t = performance.now();
      const [q] = await embedder.embed([query], "query");
      const rows = searchIndex(index, q, { k, allow }).map((h) => h.row);
      r.queryMs.push(performance.now() - t);
      return rows;
    },
  };
  return r;
}

/** e5 models want a "query: " or "passage: " prefix. */
async function localEmbedder(): Promise<Embedder> {
  const model = process.env.RAG_LOCAL_MODEL || DEFAULT_LOCAL_MODEL;
  const moduleName = "@huggingface/transformers";
  let lib: {
    pipeline: (
      task: string,
      model: string,
      options: object,
    ) => Promise<
      (texts: string[], options: object) => Promise<{ tolist(): number[][] }>
    >;
  };
  try {
    lib = await import(moduleName);
  } catch (cause) {
    throw new Error(`"local" needs: npm i --no-save ${moduleName}`, {
      cause,
    });
  }
  console.log(`  local: loading ${model} (downloaded once)`);
  // The 8-bit model is a quarter of the download and memory of the full one.
  const dtype = process.env.RAG_LOCAL_DTYPE || DEFAULT_LOCAL_DTYPE;
  const shown = new Map<string, number>();
  // RAG_LOCAL_DEVICE picks the execution provider. Node offers cpu (the
  // default), dml (DirectML, a Windows GPU) and webgpu; there is no wasm.
  // dml is worth a try where cpu crashes on Windows (0xC0000005).
  const device = process.env.RAG_LOCAL_DEVICE || undefined;
  if (device) console.log(`  local: running on ${device}`);
  const extract = await lib.pipeline("feature-extraction", model, {
    dtype,
    ...(device ? { device } : {}),
    progress_callback: (p: {
      status: string;
      file?: string;
      progress?: number;
    }) => {
      if (p.status !== "progress" || !p.file || p.progress === undefined)
        return;
      const step = Math.floor(p.progress / 25) * 25;
      if ((shown.get(p.file) ?? -1) >= step) return;
      shown.set(p.file, step);
      console.log(`  local: downloading ${p.file} ${step}%`);
    },
  });
  console.log("  local: model loaded");
  let dims = 0;
  return {
    id: `local-${model.replace(/[^\w.-]/g, "_")}-${dtype}`,
    get dims() {
      return dims;
    },
    async embed(texts, kind) {
      const prefix = /e5/i.test(model)
        ? kind === "query"
          ? "query: "
          : "passage: "
        : "";
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += 32) {
        if (texts.length > 32 && i % 512 === 0)
          console.log(`  local: ${i}/${texts.length} texts`);
        const batch = texts.slice(i, i + 32).map((t) => prefix + t);
        const rows = (
          await extract(batch, { pooling: "mean", normalize: true })
        ).tolist();
        for (const row of rows) out.push(normalize(Float32Array.from(row)));
      }
      dims = out[0]?.length ?? dims;
      return out;
    },
  };
}

async function makeEmbedder(name: string): Promise<Embedder> {
  if (name === "hash") return hashEmbedder();
  if (name === "voyage")
    return embedderFromEnv({
      ...process.env,
      MOCK_AI: undefined,
      RAG_EMBEDDER: "voyage",
    });
  if (name === "local") return localEmbedder();
  throw new Error(`Unknown candidate ${name}`);
}

function readSet<T>(file: string, parse: (row: unknown) => T): T[] {
  const rows = JSON.parse(
    readFileSync(join("scripts", "rag-eval", file), "utf8"),
  ) as unknown[];
  return rows.map(parse);
}

interface Row {
  candidate: string;
  country: string;
  scores: Record<string, number>;
  ms: number;
  misses: { id: string; got: string[] }[];
}

async function evalKnowledge(
  countries: string[],
  candidates: string[],
  paid: boolean,
): Promise<Row[]> {
  const all = readSet("knowledge-questions.json", (r) =>
    knowledgeQuestionSchema.parse(r),
  );
  const rows: Row[] = [];
  for (const country of countries) {
    const questions = all.filter((q) => q.country === country);
    if (!questions.length) continue;
    const { path, file } = newestKnowledgeFile(country);
    const chunks = file.chunks;
    const documents = chunks.map(chunkDocument);
    const scopes = new Map(file.articles.map((a) => [a.title, a.scope]));
    console.log(
      `\n${country}: ${questions.length} questions, ${chunks.length} pieces (${path})`,
    );

    for (const q of questions)
      for (const label of q.relevant)
        if (!chunks.some((c) => chunkMatches(c, label)))
          console.log(
            `  label matches no piece: ${q.id} → ${label.article} > ${label.section.join(" > ")}`,
          );

    for (const candidate of candidates) {
      const retriever = await retrieverFor(
        candidate,
        documents,
        questions.map((q) => q.q),
        paid,
      );
      if (!retriever) continue;
      const allowFor = (q: KnowledgeQuestion) => {
        const cities = new Set(q.cities.map((c) => c.toLowerCase()));
        return (row: number) =>
          scopes.get(chunks[row].article) === "country" ||
          cities.has(chunks[row].article.toLowerCase());
      };
      const recall: number[] = [];
      const hit: number[] = [];
      const rr: number[] = [];
      const misses: Row["misses"] = [];
      for (const q of questions) {
        const got = (await retriever.search(q.q, MRR_DEPTH, allowFor(q))).map(
          (row) => chunks[row],
        );
        const labels = q.relevant.map(
          (l) => (c: KnowledgeChunk) => chunkMatches(c, l),
        );
        const relevant = got.map((c) => labels.some((m) => m(c)));
        recall.push(recallAtK(got, labels, K));
        hit.push(relevant.slice(0, K).some(Boolean) ? 1 : 0);
        rr.push(reciprocalRank(relevant));
        if (!hit.at(-1))
          misses.push({
            id: q.id,
            got: got
              .slice(0, 3)
              .map((c) => [c.article, ...c.section].join(" > ")),
          });
      }
      rows.push({
        candidate: retriever.name,
        country,
        scores: {
          [`recall@${K}`]: mean(recall),
          [`hit@${K}`]: mean(hit),
          MRR: mean(rr),
        },
        ms: mean(retriever.queryMs),
        misses,
      });
    }
  }
  return rows;
}

async function evalPlaces(
  countries: string[],
  candidates: string[],
  paid: boolean,
): Promise<Row[]> {
  const all = readSet("place-queries.json", (r) => placeQuerySchema.parse(r));
  const rows: Row[] = [];
  for (const country of countries) {
    let queries = all.filter((q) => q.country === country);
    if (!queries.length) continue;
    const file = decodePlaceFile(await localPlaceFileReader()(country));
    const describe = placeDescriptionLookup([file], localDescriptionReader());
    const maxPlaces = Number(arg("max-places") ?? PLACE_EVAL_MAX_PER_CITY);

    // One shared document list: the places near any queried city.
    const places: PackagedPlace[] = [];
    const rowsByCity = new Map<string, Set<number>>();
    for (const cityName of new Set(queries.map((q) => q.city))) {
      const city = file.cities
        .filter((c) => c.en === cityName)
        .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0];
      if (!city) {
        console.log(
          `  ${country} place file has no city named ${cityName}: its queries are skipped`,
        );
        continue;
      }
      const near = file.places
        .filter((p) => !p.sameAs)
        .map((p) => ({ p, km: haversineKm(city.lat, city.lng, p.lat, p.lng) }))
        .filter((x) => x.km <= PLACE_EVAL_RADIUS_KM)
        .sort((a, b) => a.km - b.km)
        .slice(0, maxPlaces);
      const set = new Set<number>();
      for (const { p } of near) {
        let row = places.indexOf(p);
        if (row === -1) row = places.push(p) - 1;
        set.add(row);
      }
      rowsByCity.set(cityName, set);
    }
    queries = queries.filter((q) => rowsByCity.has(q.city));
    const descriptions = await describe(places);
    const documents = places.map((p) =>
      placeDocument(p, descriptions.get(p.id)),
    );
    console.log(
      `\n${country}: ${queries.length} queries, ${places.length} places (${descriptions.size} described)`,
    );

    for (const candidate of candidates) {
      const retriever = await retrieverFor(
        candidate,
        documents,
        queries.map((q) => q.q),
        paid,
      );
      if (!retriever) continue;
      const precision: number[] = [];
      const rr: number[] = [];
      const misses: Row["misses"] = [];
      for (const q of queries) {
        const allowed = rowsByCity.get(q.city)!;
        const got = (
          await retriever.search(q.q, MRR_DEPTH, (row) => allowed.has(row))
        ).map((row) => places[row]);
        const relevant = got.map((p) =>
          q.relevant.some((m) => placeMatches(p, m)),
        );
        precision.push(precisionAtK(relevant, K));
        rr.push(reciprocalRank(relevant));
        if (!relevant.slice(0, K).some(Boolean))
          misses.push({
            id: q.id,
            got: got.slice(0, 3).map((p) => p.zh ?? p.en ?? p.name),
          });
      }
      rows.push({
        candidate: retriever.name,
        country,
        scores: { [`precision@${K}`]: mean(precision), MRR: mean(rr) },
        ms: mean(retriever.queryMs),
        misses,
      });
    }
  }
  return rows;
}

/** undefined when a paid candidate is only being priced. */
async function retrieverFor(
  candidate: string,
  documents: string[],
  queries: string[],
  paid: boolean,
): Promise<Retriever | undefined> {
  console.log(`  ${candidate}: indexing ${documents.length} texts`);
  if (candidate === "bm25") return bm25Retriever(documents);
  if (candidate === "voyage" && !paid) {
    console.log(
      `  voyage: ~${roughTokens([...documents, ...queries])} tokens before the cache; add --yes to run`,
    );
    return undefined;
  }
  const embedder = cachedEmbedder(await makeEmbedder(candidate));
  try {
    return await vectorRetriever(embedder, documents);
  } finally {
    embedder.save();
    if (embedder.misses)
      console.log(`  ${candidate}: embedded ${embedder.misses} new texts`);
  }
}

function printTable(rows: Row[]) {
  const metrics = [...new Set(rows.flatMap((r) => Object.keys(r.scores)))];
  console.log(`\n| candidate | country | ${metrics.join(" | ")} | ms/query |`);
  console.log(`| --- | --- | ${metrics.map(() => "---").join(" | ")} | --- |`);
  for (const r of rows)
    console.log(
      `| ${r.candidate} | ${r.country} | ${metrics.map((m) => (r.scores[m] ?? 0).toFixed(3)).join(" | ")} | ${r.ms.toFixed(1)} |`,
    );
}

async function main() {
  loadDotEnv();
  const set = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (set !== "knowledge" && set !== "places")
    throw new Error(
      "Usage: rag-eval <knowledge|places> [--candidates=bm25,hash,voyage,local] [--country=jp] [--yes]",
    );
  const candidates = (arg("candidates") ?? ALL_FREE.join(",")).split(",");
  const countries = arg("country") ? [arg("country")!] : ["jp", "kr"];
  const paid = process.argv.includes("--yes");

  const rows =
    set === "knowledge"
      ? await evalKnowledge(countries, candidates, paid)
      : await evalPlaces(countries, candidates, paid);
  printTable(rows);
  for (const r of rows)
    for (const m of r.misses)
      console.log(`  miss ${r.candidate} ${m.id}: ${m.got.join(" | ")}`);

  const out = join(
    "eval-results",
    `rag-${set}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
  );
  writeFileMakingDir(
    out,
    JSON.stringify({ set, candidates, k: K, rows }, null, 2),
  );
  console.log(`\n→ ${out}`);
}

// A failure inside the model runtime can surface outside main's promise;
// print it either way, with its stack and cause, instead of exiting silently.
function fail(err: unknown) {
  console.error("rag-eval failed:");
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  if (err instanceof Error && err.cause) console.error("cause:", err.cause);
  process.exit(1);
}
process.on("unhandledRejection", fail);
process.on("uncaughtException", fail);
main().catch(fail);
