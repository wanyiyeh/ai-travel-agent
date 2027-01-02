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
 *   npm run rag-eval -- knowledge --candidates=local     the open model a server runs (ADR-0045), on this
 *                                                        machine; RAG_LOCAL_MODEL and RAG_LOCAL_DTYPE try others,
 *                                                        RAG_LOCAL_DEVICE picks cpu, dml (Windows GPU) or webgpu
 *   npm run rag-eval -- knowledge --query=q               the Chinese questions as asked, instead of the English
 *                                                        queries the classifier wrote (rag-eval-queries, ADR-0046)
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
  localEmbedder,
  type Embedder,
} from "@/lib/rag/embed";
import {
  bestThreshold,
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
import { minSimilarityFor, searchIndex } from "@/lib/rag/retrieve";
import { buildVectorIndex } from "@/lib/rag/vectorIndex";
import { COUNTRY_ARTICLES } from "@/lib/rag/wikivoyageArticles";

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
/** Texts per progress line while the local model embeds a set. */
const PROGRESS_EVERY = 512;
const ALL_FREE = ["bm25", "hash"];
/** Countries without --country: every one the chat has articles for. */
const KNOWLEDGE_COUNTRIES = Object.keys(COUNTRY_ARTICLES);

/** A ranked list of row numbers for a query, among the allowed rows. */
interface Retriever {
  name: string;
  search(
    query: string,
    k: number,
    allow?: (row: number) => boolean,
  ): Promise<{ row: number; score: number }[]>;
  /** Similarities are comparable across questions, so a threshold means something. */
  vector: boolean;
  /** Average milliseconds per query, filled in as it runs. */
  queryMs: number[];
}

function bm25Retriever(documents: string[]): Retriever {
  const index = buildBm25(documents);
  const r: Retriever = {
    name: "bm25",
    vector: false,
    queryMs: [],
    async search(query, k, allow) {
      const t = performance.now();
      const rows = searchBm25(index, query, k, allow);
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
    vector: true,
    queryMs: [],
    async search(query, k, allow) {
      const t = performance.now();
      const [q] = await embedder.embed([query], "query");
      const rows = searchIndex(index, q, { k, allow, minScore: -1 });
      r.queryMs.push(performance.now() - t);
      return rows;
    },
  };
  return r;
}

/** The model ADR-0045 chose, with progress shown, since a first run downloads it. */
function evalLocalEmbedder(): Embedder {
  const shown = new Map<string, number>();
  const inner = localEmbedder({
    model: process.env.RAG_LOCAL_MODEL || undefined,
    dtype: process.env.RAG_LOCAL_DTYPE || undefined,
    device: process.env.RAG_LOCAL_DEVICE || undefined,
    cacheDir: process.env.RAG_MODEL_CACHE_DIR || undefined,
    onProgress(file, percent) {
      const step = Math.floor(percent / 25) * 25;
      if ((shown.get(file) ?? -1) >= step) return;
      shown.set(file, step);
      console.log(`  local: downloading ${file} ${step}%`);
    },
  });
  console.log(`  local: ${inner.id} (downloaded once)`);
  if (process.env.RAG_LOCAL_DEVICE)
    console.log(`  local: running on ${process.env.RAG_LOCAL_DEVICE}`);
  return {
    id: inner.id,
    get dims() {
      return inner.dims;
    },
    async embed(texts, kind) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += PROGRESS_EVERY) {
        if (texts.length > PROGRESS_EVERY)
          console.log(`  local: ${i}/${texts.length} texts`);
        out.push(
          ...(await inner.embed(texts.slice(i, i + PROGRESS_EVERY), kind)),
        );
      }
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
  if (name === "local") return evalLocalEmbedder();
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
  /** Top similarity of each answerable and unanswerable question (vector candidates). */
  top?: {
    answerable: number[];
    unanswerable: number[];
    /** The best piece holding the answer, which the cut must keep. */
    answer: number[];
  };
}

async function evalKnowledge(
  countries: string[],
  candidates: string[],
  paid: boolean,
): Promise<Row[]> {
  const all = readSet("knowledge-questions.json", (r) =>
    knowledgeQuestionSchema.parse(r),
  );
  const asChinese = arg("query") === "q";
  const rows: Row[] = [];
  for (const country of countries) {
    const ofCountry = all.filter((q) => q.country === country);
    // As the chat searches: a question the classifier wrote no query for
    // isn't searched at all. One the articles answer then counts as a miss.
    const asked = asChinese
      ? ofCountry
      : ofCountry.filter((q) => q.search !== "");
    if (!asked.length) continue;
    const unsearched = ofCountry.filter(
      (q) => !asked.includes(q) && q.relevant.length,
    );
    const unwritten = asChinese ? [] : asked.filter((q) => !q.search);
    if (unwritten.length)
      console.log(
        `  no English query for ${unwritten.map((q) => q.id).join(", ")}: searching the question itself (npm run rag-eval-queries)`,
      );
    const queryOf = (q: KnowledgeQuestion) => (!asChinese && q.search) || q.q;
    const questions = asked.filter((q) => q.relevant.length);
    const unanswerable = asked.filter((q) => !q.relevant.length);
    const { path, file } = newestKnowledgeFile(country);
    const chunks = file.chunks;
    const documents = chunks.map(chunkDocument);
    const scopes = new Map(file.articles.map((a) => [a.title, a.scope]));
    console.log(
      `\n${country}: ${questions.length} questions and ${unanswerable.length} it can't answer, ${chunks.length} pieces (${path})`,
    );

    for (const q of questions)
      for (const label of q.relevant)
        if (!chunks.some((c) => chunkMatches(c, label)))
          console.log(
            `  label matches no piece: ${q.id} → ${label.article} > ${label.section.join(" > ")}: ${label.text}`,
          );

    for (const candidate of candidates) {
      const retriever = await retrieverFor(
        candidate,
        documents,
        asked.map(queryOf),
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
      const served: number[] = [];
      const rr: number[] = [];
      const misses: Row["misses"] = [];
      for (const q of unsearched) {
        for (const scores of [recall, hit, served, rr]) scores.push(0);
        misses.push({ id: q.id, got: ["not classified as travel knowledge"] });
      }
      const top = {
        answerable: [] as number[],
        unanswerable: [] as number[],
        answer: [] as number[],
      };
      for (const q of unanswerable) {
        const [best] = await retriever.search(queryOf(q), 1, allowFor(q));
        top.unanswerable.push(best?.score ?? -1);
      }
      for (const q of questions) {
        const found = await retriever.search(
          queryOf(q),
          MRR_DEPTH,
          allowFor(q),
        );
        top.answerable.push(found[0]?.score ?? -1);
        const got = found.map((h) => chunks[h.row]);
        const labels = q.relevant.map(
          (l) => (c: KnowledgeChunk) => chunkMatches(c, l),
        );
        const relevant = got.map((c) => labels.some((m) => m(c)));
        recall.push(recallAtK(got, labels, K));
        hit.push(relevant.slice(0, K).some(Boolean) ? 1 : 0);
        // What the model gets to read: the cut drops the rest.
        const cut = minSimilarityFor(retriever.name);
        served.push(
          found.slice(0, K).some((h, i) => relevant[i] && h.score >= cut)
            ? 1
            : 0,
        );
        if (relevant.some(Boolean))
          top.answer.push(found[relevant.indexOf(true)].score);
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
          ...(retriever.vector ? { [`served@${K}`]: mean(served) } : {}),
          MRR: mean(rr),
        },
        ms: mean(retriever.queryMs),
        misses,
        ...(retriever.vector ? { top } : {}),
      });
    }
  }
  return rows;
}

/** The similarity cut per embedder, over every country, beside the one in use. */
function printThresholds(rows: Row[]) {
  const byCandidate = new Map<string, Row[]>();
  for (const r of rows)
    if (r.top)
      byCandidate.set(r.candidate, [
        ...(byCandidate.get(r.candidate) ?? []),
        r,
      ]);
  for (const [candidate, rs] of byCandidate) {
    const answerable = rs.flatMap((r) => r.top!.answerable);
    const unanswerable = rs.flatMap((r) => r.top!.unanswerable);
    const choice = bestThreshold(answerable, unanswerable);
    const range = (xs: number[]) =>
      xs.length
        ? `${Math.min(...xs).toFixed(3)}–${Math.max(...xs).toFixed(3)}`
        : "none";
    console.log(
      `  threshold ${candidate}: answerable top ${range(answerable)}, unanswerable top ${range(unanswerable)}, the answer itself ${range(rs.flatMap((r) => r.top!.answer))}; ` +
        (choice
          ? `best ${choice.threshold.toFixed(3)} (${choice.correct}/${choice.total} right)`
          : "needs both kinds of question") +
        `; MIN_SIMILARITY now ${minSimilarityFor(candidate).toFixed(3)}`,
    );
  }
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
        ).map((h) => places[h.row]);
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
  const countries = arg("country") ? [arg("country")!] : KNOWLEDGE_COUNTRIES;
  const paid = process.argv.includes("--yes");

  const rows =
    set === "knowledge"
      ? await evalKnowledge(countries, candidates, paid)
      : await evalPlaces(countries, candidates, paid);
  printTable(rows);
  printThresholds(rows);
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
