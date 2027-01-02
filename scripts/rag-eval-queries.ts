/**
 * PLAN-014 (ADR-0046): have the chat's real classifier write the English
 * search query of every knowledge question, and keep it in
 * scripts/rag-eval/knowledge-questions.json, so `npm run rag-eval` measures
 * the queries the chat really searches with and stays free to re-run.
 *
 *   npm run rag-eval-queries              list what it would ask, no calls
 *   npm run rag-eval-queries -- --yes     REAL Claude, one call per question
 *   npm run rag-eval-queries -- --all --yes   also those that have a query
 *
 * PAID with --yes: confirm before running (CLAUDE.md R1). It also reports
 * questions not classified as expected: one the articles answer should be
 * travel_knowledge.
 */

import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

import type { KnowledgeQuestion } from "@/lib/rag/evalSets";

import { loadDotEnv } from "./lib/ragFiles";

const FILE = join("scripts", "rag-eval", "knowledge-questions.json");
/** Requests at once: quick, and well under the API's rate limit. */
const PARALLEL = 8;
/** A trip's city when the question names none, in the app's own wording. */
const DEFAULT_CITY: Record<string, string> = {
  jp: "東京",
  kr: "首爾",
  th: "曼谷",
  sg: "新加坡",
  hk: "香港",
  mo: "澳門",
  my: "吉隆坡",
  vn: "河內",
};
const CITY_NAMES: Record<string, string> = {
  Kyoto: "京都",
  Osaka: "大阪",
  Tokyo: "東京",
  Seoul: "首爾",
  Busan: "釜山",
  Bangkok: "曼谷",
  "Chiang Mai": "清邁",
  Phuket: "普吉",
  "Kuala Lumpur": "吉隆坡",
  "George Town (Malaysia)": "檳城",
  Langkawi: "蘭卡威",
  Ipoh: "怡保",
  "Cameron Highlands": "金馬崙高原",
  Hanoi: "河內",
  "Da Nang": "峴港",
  "Hoi An": "會安",
  "Phu Quoc": "富國島",
};

async function main() {
  loadDotEnv();
  delete process.env.MOCK_AI;
  // The daily budget is counted in memory: no database needed.
  process.env.SHARED_STATE = "memory";
  const questions = JSON.parse(
    readFileSync(FILE, "utf8"),
  ) as KnowledgeQuestion[];
  const todo = questions.filter(
    (q) => process.argv.includes("--all") || q.search === undefined,
  );
  console.log(`${todo.length} questions, one Claude call each`);
  if (!process.argv.includes("--yes")) {
    console.log("Nothing sent: add --yes to run it (paid, ask first).");
    return;
  }
  const { classifyChatMessage } = await import("@/lib/chat/assistant");
  const waiting = [...todo];
  const worker = async () => {
    for (let q = waiting.shift(); q; q = waiting.shift()) {
      const cities = (q.cities ?? []).map((c) => CITY_NAMES[c] ?? c);
      const { category, searchQuery } = await classifyChatMessage({
        message: q.q,
        days: (cities.length ? cities : [DEFAULT_CITY[q.country]]).map(
          (city, i) => ({ id: `d${i}`, waypointCity: city, stops: [] }),
        ),
        departureDate: "",
        history: [],
        shownNames: [],
      });
      q.search = category === "travel_knowledge" ? searchQuery : "";
      const odd = q.relevant.length > 0 && category !== "travel_knowledge";
      console.log(
        `${odd ? "!! " : "   "}${q.id.padEnd(18)} ${category.padEnd(17)} ${q.search}`,
      );
    }
  };
  try {
    await Promise.all(Array.from({ length: PARALLEL }, worker));
  } finally {
    // Paid for: keep what came back even if a later call failed.
    writeFileSync(FILE, `${JSON.stringify(questions, null, 2)}\n`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
