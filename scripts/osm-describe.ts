/**
 * PLAN-010 (#485, ADR-0026): write the descriptions shown under OpenStreetMap
 * places known enough to describe (KNOWN_MIN_SITELINKS), after
 * `npm run osm-package`. Claude writes them from the packaged
 * place file's own data; they are kept in tile files next to the place
 * files, and a description whose place hasn't changed is carried over, so a
 * new place file only pays for new or changed places.
 *
 *   npm run osm-describe -- <country>                     free: what would be written, and the cost
 *   npm run osm-describe -- <country> --near=35.68,139.76,30
 *                                                          only places within 30 km of a point
 *   npm run osm-describe -- <country> --sample=40 --yes   REAL Claude, one request: places spread over
 *                                                          the list; every reply and real usage
 *   npm run osm-describe -- <country> --submit --yes      REAL Claude, Message Batches for every place to write
 *   npm run osm-describe -- <country> --collect           a submitted batch's results, once it has ended;
 *                                                          writes the tile files (free)
 *
 * REAL Claude with --yes: confirm before running (CLAUDE.md R1); the free
 * run prints the estimate to confirm. Reads the newest finished place file
 * in .cache/osm/packages; writes .cache/osm/descriptions/<country>-<version>/
 * (not in git). No Google, no upload.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "fs";
import { join, resolve } from "path";

import { haversineKm } from "@/lib/geo";
import { decodePlaceFile, type PackagedPlace } from "@/lib/osm/placeFile";
import {
  acceptedDescriptions,
  decodeDescriptionFile,
  DESCRIPTION_FILE_FORMAT,
  DESCRIPTION_SYSTEM_PROMPT,
  descriptionDirName,
  descriptionHash,
  descriptionInput,
  descriptionReplySchema,
  descriptionTileFileName,
  descriptionTileOf,
  descriptionUserMessage,
  encodeDescriptionFile,
  isDescribed,
  PLACES_PER_REQUEST,
  type DescriptionInput,
} from "@/lib/osm/placeDescriptions";
import { localPlaceFileReader } from "@/lib/osm/placeFileStore";

import { LOCAL_POSTGRES } from "./lib/osmDb";

try {
  const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
  for (const line of envContent.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch {}
// The usage meter writes a row per metered run: the local app database,
// never Neon. Set before anything imports src/lib/db.ts.
process.env.DATABASE_URL = `${LOCAL_POSTGRES}/travel`;
process.env.SHARED_STATE = "memory";
delete process.env.MOCK_AI;

const DESCRIPTION_ROOT = join(".cache", "osm", "descriptions");

// claude-haiku-5-5 list prices per million tokens (claude-api reference,
// 2026-11); Message Batches bill half.
const INPUT_USD_PER_MTOK = 0.1;
const OUTPUT_USD_PER_MTOK = 0.5;
const BATCH_DISCOUNT = 0.5;
// The free run's guess before a sample has measured it: a Chinese character
// is about a token, other text about three characters a token; a
// description is about 60 characters plus its JSON, and a request's prompt
// and thinking add to that.
const ASCII_CHARS_PER_TOKEN = 3;
const OUTPUT_TOKENS_PER_PLACE_GUESS = 100;
const PROMPT_TOKENS_PER_REQUEST_GUESS = 500;
const SAMPLE_SHOWN = 10;

interface BatchState {
  batchId: string;
  createdAt: string;
  /** Request id → the places asked about, with the hash each was asked under. */
  requests: Record<string, { inputs: DescriptionInput[]; hashes: string[] }>;
}

type Entry = { text: string; hash: string };

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

function estimateTokens(text: string): number {
  let cjk = 0;
  for (const ch of text) if (ch.charCodeAt(0) > 0x2e80) cjk++;
  return cjk + Math.ceil((text.length - cjk) / ASCII_CHARS_PER_TOKEN);
}

const usd = (n: number) => `US$${n.toFixed(2)}`;

/** Every description already written for the country, newest place file first. */
function previousEntries(country: string, version: string): Map<string, Entry> {
  const out = new Map<string, Entry>();
  if (!existsSync(DESCRIPTION_ROOT)) return out;
  const dirs = readdirSync(DESCRIPTION_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith(`${country}-`))
    .map((d) => d.name)
    // This version's own folder first (a re-run), then the newest older one.
    .sort((a, b) =>
      a === descriptionDirName(country, version)
        ? -1
        : b === descriptionDirName(country, version)
          ? 1
          : b.localeCompare(a),
    );
  for (const dir of dirs) {
    for (const name of readdirSync(join(DESCRIPTION_ROOT, dir))) {
      if (!name.endsWith(".json.br")) continue;
      const file = decodeDescriptionFile(
        readFileSync(join(DESCRIPTION_ROOT, dir, name)),
      );
      for (const [id, entry] of Object.entries(file.entries))
        if (!out.has(id)) out.set(id, entry);
    }
  }
  return out;
}

/** `count` items spread evenly over `items`, so a sample isn't one corner of the list. */
function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  return Array.from(
    { length: count },
    (_, k) => items[Math.floor((k * items.length) / count)],
  );
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
}

function writeTiles(
  country: string,
  version: string,
  places: readonly PackagedPlace[],
  entries: Map<string, Entry>,
): { tiles: number; written: number } {
  const dir = join(DESCRIPTION_ROOT, descriptionDirName(country, version));
  mkdirSync(dir, { recursive: true });
  // A tile an earlier run wrote but this one has nothing for is written
  // empty rather than deleted: upload overwrites it on R2, where it would
  // otherwise keep serving descriptions of places no longer described
  // (ADR-0030). `entries` were read before.
  const earlier = readdirSync(dir)
    .filter((name) => name.endsWith(".json.br"))
    .map((name) => name.slice(0, -".json.br".length));
  const byTile = new Map<string, Record<string, Entry>>();
  for (const p of places) {
    const entry = entries.get(p.id);
    if (!entry) continue;
    const tile = descriptionTileOf(p.lat, p.lng);
    const tileEntries = byTile.get(tile) ?? {};
    tileEntries[p.id] = entry;
    byTile.set(tile, tileEntries);
  }
  for (const tile of earlier) if (!byTile.has(tile)) byTile.set(tile, {});
  let written = 0;
  for (const [tile, tileEntries] of byTile) {
    const data = encodeDescriptionFile({
      format: DESCRIPTION_FILE_FORMAT,
      country,
      tile,
      entries: tileEntries,
    });
    // Read back, so a file that doesn't decode is caught here.
    decodeDescriptionFile(data);
    writeFileSync(join(dir, descriptionTileFileName(tile)), data);
    written += Object.keys(tileEntries).length;
  }
  return { tiles: byTile.size, written };
}

async function main() {
  const country = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!country) throw new Error("Usage: osm-describe <country> [options]");
  const yes = process.argv.includes("--yes");
  const sample = Number(arg("sample") ?? 0);
  const submit = process.argv.includes("--submit");
  const collect = process.argv.includes("--collect");
  const near = arg("near")?.split(",").map(Number);

  const file = decodePlaceFile(await localPlaceFileReader()(country));
  const statePath = join(
    DESCRIPTION_ROOT,
    `${descriptionDirName(country, file.version)}.batch.json`,
  );
  let places = file.places.filter(isDescribed);
  if (near) {
    const [lat, lng, km] = near;
    places = places.filter((p) => haversineKm(lat, lng, p.lat, p.lng) <= km);
  }

  const previous = previousEntries(country, file.version);
  const entries = new Map<string, Entry>();
  const todo: { input: DescriptionInput; hash: string }[] = [];
  /** The places described now, by id, with their data's hash. */
  const currentHash = new Map<string, string>();
  for (const p of places) {
    const input = descriptionInput(p);
    const hash = descriptionHash(input);
    currentHash.set(p.id, hash);
    const old = previous.get(p.id);
    if (old?.hash === hash) entries.set(p.id, old);
    else todo.push({ input, hash });
  }
  console.log(
    `${country} ${file.version}: ${places.length} places to describe; ` +
      `${entries.size} carried over, ${todo.length} to write`,
  );

  const {
    createLlmBatch,
    generateObject,
    llmBatchRequest,
    llmBatchResults,
    retrieveLlmBatch,
  } = await import("@/lib/llm");
  const request = (inputs: DescriptionInput[]) => ({
    system: DESCRIPTION_SYSTEM_PROMPT,
    user: descriptionUserMessage(inputs),
    schema: descriptionReplySchema,
  });

  if (collect) {
    if (existsSync(statePath)) {
      const state = JSON.parse(readFileSync(statePath, "utf8")) as BatchState;
      const batch = await retrieveLlmBatch(state.batchId);
      if (batch.processing_status !== "ended") {
        console.log(
          `batch ${state.batchId}: ${batch.processing_status}, ` +
            `${JSON.stringify(batch.request_counts)}; run --collect again later`,
        );
        return;
      }
      let input = 0;
      let output = 0;
      let failed = 0;
      for await (const result of llmBatchResults(
        state.batchId,
        descriptionReplySchema,
      )) {
        const asked = state.requests[result.customId];
        if (!asked) continue;
        if (!result.ok) {
          failed++;
          console.log(`- ${result.customId}: ${result.error}`);
          continue;
        }
        input += result.usage.input_tokens;
        output += result.usage.output_tokens;
        const accepted = acceptedDescriptions(result.value, asked.inputs);
        asked.inputs.forEach((i, k) => {
          const text = accepted.get(i.id);
          // A batch outlives the place file it was written for: a place no
          // longer described (ADR-0030 took its fame) or whose data changed
          // keeps no description from it.
          if (text && currentHash.get(i.id) === asked.hashes[k])
            entries.set(i.id, { text, hash: asked.hashes[k] });
        });
      }
      const cost =
        ((input * INPUT_USD_PER_MTOK + output * OUTPUT_USD_PER_MTOK) / 1e6) *
        BATCH_DISCOUNT;
      console.log(
        `batch ${state.batchId}: ${failed} requests failed; ` +
          `${input} input + ${output} output tokens, about ${usd(cost)}`,
      );
    }
    const { tiles, written } = writeTiles(
      country,
      file.version,
      file.places,
      entries,
    );
    const missing = places.filter((p) => !entries.has(p.id)).length;
    console.log(
      `wrote ${written} descriptions in ${tiles} tiles; ` +
        `${missing} places still have none (written on the next --submit)`,
    );
    return;
  }

  if (sample > 0) {
    if (!yes) throw new Error("--sample calls Claude: add --yes once agreed");
    const inputs = spread(
      todo.map((t) => t.input),
      sample,
    );
    const { runMetered, currentTally } = await import("@/lib/usageMeter");
    const { reply, usage } = await runMetered(
      `osm-describe sample ${country}`,
      async () => ({
        reply: await generateObject(request(inputs)),
        usage: { ...currentTally()!.llm },
      }),
    );
    const accepted = acceptedDescriptions(reply, inputs);
    for (const i of inputs)
      console.log(
        `- ${i.name}［${i.kind}${i.cuisine ? `；${i.cuisine}` : ""}］：` +
          (accepted.get(i.id) ?? "（沒有）"),
      );
    console.log(`accepted ${accepted.size}/${inputs.length}`);
    const perPlace = {
      input: usage.inputTokens / inputs.length,
      output: usage.outputTokens / inputs.length,
    };
    const all =
      ((todo.length * perPlace.input * INPUT_USD_PER_MTOK +
        todo.length * perPlace.output * OUTPUT_USD_PER_MTOK) /
        1e6) *
      BATCH_DISCOUNT;
    console.log(
      `sample: ${usage.inputTokens} input + ${usage.outputTokens} output tokens ` +
        `for ${inputs.length} places; all ${todo.length} by batch: about ${usd(all)}`,
    );
    return;
  }

  const groups = chunks(todo, PLACES_PER_REQUEST);
  const inputTokens = groups.reduce(
    (sum, g) =>
      sum +
      PROMPT_TOKENS_PER_REQUEST_GUESS +
      estimateTokens(descriptionUserMessage(g.map((t) => t.input))),
    0,
  );
  const outputTokens = todo.length * OUTPUT_TOKENS_PER_PLACE_GUESS;
  const estimate =
    ((inputTokens * INPUT_USD_PER_MTOK + outputTokens * OUTPUT_USD_PER_MTOK) /
      1e6) *
    BATCH_DISCOUNT;
  console.log(
    `${groups.length} requests; about ${inputTokens} input + ${outputTokens} ` +
      `output tokens, about ${usd(estimate)} by batch (a guess: --sample measures it)`,
  );

  if (!submit) {
    if (groups[0]) {
      console.log("\nfirst request's user message:\n");
      console.log(
        descriptionUserMessage(
          groups[0].slice(0, SAMPLE_SHOWN).map((t) => t.input),
        ),
      );
    }
    return;
  }
  if (!yes) throw new Error("--submit calls Claude: add --yes once agreed");
  if (groups.length === 0) {
    console.log("nothing to write; run --collect to carry the rest over");
    return;
  }
  const requests: BatchState["requests"] = {};
  const batchRequests = groups.map((g, i) => {
    const id = `r${i}`;
    requests[id] = {
      inputs: g.map((t) => t.input),
      hashes: g.map((t) => t.hash),
    };
    return llmBatchRequest(id, request(requests[id].inputs));
  });
  const batch = await createLlmBatch(batchRequests);
  mkdirSync(DESCRIPTION_ROOT, { recursive: true });
  const state: BatchState = {
    batchId: batch.id,
    createdAt: new Date().toISOString(),
    requests,
  };
  writeFileSync(statePath, JSON.stringify(state));
  console.log(
    `submitted batch ${batch.id} (${groups.length} requests); ` +
      `run --collect when it has ended (usually within an hour)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
