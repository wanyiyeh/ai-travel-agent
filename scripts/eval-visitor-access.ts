/**
 * PLAN-020 (#679): can Claude tell whether an ordinary traveler can reach a
 * natural sight? Asks about the places in scripts/visitor-access-eval/
 * places.json, whose answers are known, in one request with the list
 * shuffled and nothing about the answers in it.
 *
 *   npm run eval-visitor-access                    free: the request and its estimated size
 *   npm run eval-visitor-access -- --yes           REAL Claude, one call
 *   npm run eval-visitor-access -- --yes --seed=2  the same in another order
 *
 * REAL Claude with --yes: confirm before running (CLAUDE.md R1).
 * MOCK_AI=1 with --yes runs it all on a made-up reply (free).
 * Prints every wrong answer and writes eval-results/visitor-access-*.json.
 * Exits with 1 when an unreachable place was let through. No Google, no
 * database.
 */

import { join } from "path";

import {
  readVisitorAccess,
  VISITOR_ACCESS_SYSTEM,
  visitorAccessPrompt,
  VisitorAccessReplySchema,
} from "@/lib/osm/visitorAccess";

import { arg, loadDotEnv, writeFileMakingDir } from "./lib/ragFiles";
import testSet from "./visitor-access-eval/places.json";

loadDotEnv();
process.env.SHARED_STATE = "memory";

interface TestPlace {
  names: string[];
  kind: string;
  area: string;
  expected: string;
  /** Closed for the season: months that must be answered ... */
  closedMonths?: number[];
  /** ... and months that must not (the ones between are the edges). */
  openMonths?: number[];
}

/** Repeatable order for a seed (mulberry32 under Fisher-Yates). */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function main() {
  const seed = Number(arg("seed") ?? 1);
  if (!Number.isInteger(seed)) throw new Error("--seed must be a whole number");
  const places = shuffled<TestPlace>(testSet.places, seed);
  const prompt = visitorAccessPrompt(places);
  // Nearly all Chinese and Japanese: about a token a character.
  const characters = VISITOR_ACCESS_SYSTEM.length + prompt.length;
  console.log(
    `${places.length} places, seed ${seed}, 1 request of about ${characters} input tokens`,
  );
  if (!process.argv.includes("--yes")) {
    console.log(`\n${VISITOR_ACCESS_SYSTEM}\n\n${prompt}`);
    console.log("\nFree run: nothing sent. Add --yes to ask (REAL Claude).");
    return;
  }

  const { generateObject, llmModel } = await import("@/lib/llm");
  const { mockVisitorAccessReply } = await import("@/lib/mockAi");
  const reply = await generateObject({
    system: VISITOR_ACCESS_SYSTEM,
    user: prompt,
    schema: VisitorAccessReplySchema,
    effort: "medium",
    mock: () => mockVisitorAccessReply(places.length),
  });
  const answers = readVisitorAccess(places.length, reply);
  const rows = places.map((place, i) => ({ ...place, answer: answers[i] }));

  const unreachable = rows.filter((r) => r.expected === "unreachable");
  const reachable = rows.filter((r) => r.expected === "reachable");
  const letThrough = unreachable.filter((r) => r.answer.access === "yes");
  const blocked = reachable.filter((r) => r.answer.access !== "yes");
  const wrongMonths = reachable.filter(({ answer, ...r }) => {
    if (answer.access !== "yes") return false;
    const said = new Set(answer.closedMonths);
    if (!r.closedMonths) return said.size > 0;
    return (
      r.closedMonths.some((m) => !said.has(m)) ||
      (r.openMonths ?? []).some((m) => said.has(m))
    );
  });

  const line = (r: (typeof rows)[number]) =>
    `  ${r.names[0]}: ${r.answer.access}` +
    ` [${r.answer.closedMonths.join(",")}]` +
    (r.closedMonths ? ` (expected closed ${r.closedMonths.join(",")})` : "");
  const report = (title: string, list: typeof rows, of: number) =>
    console.log(
      [`\n${title}: ${list.length}/${of}`, ...list.map(line)].join("\n"),
    );
  const model = process.env.MOCK_AI ? "mock" : llmModel();
  console.log(`model: ${model}`);
  report(
    "Unreachable, let through (must be 0)",
    letThrough,
    unreachable.length,
  );
  report("Reachable, blocked", blocked, reachable.length);
  report("Reachable, wrong closed months", wrongMonths, reachable.length);
  report(
    "Seasonal places",
    rows.filter((r) => r.closedMonths),
    reachable.length,
  );

  const out = join(
    "eval-results",
    `visitor-access-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
  );
  const saved = { model, seed, system: VISITOR_ACCESS_SYSTEM, prompt, rows };
  writeFileMakingDir(out, JSON.stringify(saved, null, 2));
  console.log(`\n${out}`);
  if (letThrough.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
