/**
 * Real-Claude acceptance run for the chat assistant (PLAN-007 #409).
 *
 * Sends a fixed set of messages through the same path the chat route takes
 * (sendChatMessage, streamed; decideProposal to confirm), against copies of
 * itineraries already in the local travel_mock database. Google is faked
 * (MOCK_PLACES=1); Claude is real. Each case runs on its own copy owned by a
 * throwaway admin account (admins skip the chat quota), and everything the
 * run created is deleted at the end.
 *
 * Per case it records the category, the progress lines, the reply, the
 * change plan (or why there was none), the Claude calls and tokens of the
 * answer and of the confirmation, and how long each took.
 *
 * REAL Claude calls — confirm before running (CLAUDE.md R1).
 *
 *   npm run eval-chat -- --dry-run             list the cases, no API calls
 *   npm run eval-chat                          run every case
 *   npm run eval-chat -- --only=k-route-swap,t-move
 *
 * Writes the full results to eval-results/chat-<timestamp>.json.
 */

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { resolve } from "path";

try {
  const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
  for (const line of envContent.split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch {}
// The same split as `npm run dev:mock`: fake Google, its own database.
process.env.MOCK_PLACES = "1";
process.env.DATABASE_URL =
  process.env.MOCK_DATABASE_URL ??
  "postgresql://travel:travel@localhost:5432/travel_mock";
delete process.env.MOCK_AI;

/** Itineraries in travel_mock the cases copy. */
const FIXTURES = {
  korea: "4427dd60-f91d-46d5-9f41-ff7ddd175912", // 首爾 3 → 釜山 3, ICN in, PUS out
  kansai: "1f892280-74c3-4138-8458-50a7cc568563", // 大阪 4 → 京都 2 → 東京 3, KIX in, NRT out
  tokyo: "aaae1dc1-05c9-400b-833f-55b83cf6bbdb", // 東京 5, NRT both ways
} as const;

/** What a case should end in, to check the answer against. */
type Expect = "answer" | "plan" | "explain" | "fixed";

interface Case {
  id: string;
  trip: keyof typeof FIXTURES;
  message: string;
  expect: Expect;
  /** Confirm the plan, if one comes, through decideProposal. */
  confirm?: boolean;
  note?: string;
}

// The k-route-* cases are five ways of asking for a route change, in the
// spirit of ADR-0016's background (the tester's actual words weren't read).
const CASES: Case[] = [
  {
    id: "k-flight",
    trip: "korea",
    message: "哪天回台灣？幾點的飛機？",
    expect: "answer",
  },
  {
    id: "k-mixed-day",
    trip: "korea",
    message: "第二天好趕，幫我少一個景點，晚上改吃拉麵",
    expect: "plan",
    confirm: true,
  },
  {
    id: "k-route-add",
    trip: "korea",
    message: "中間想去慶州一天",
    expect: "plan",
  },
  {
    id: "k-route-shift",
    trip: "korea",
    message: "釜山想多待一天，首爾少一天",
    expect: "plan",
  },
  {
    id: "k-route-swap",
    trip: "korea",
    message: "可以先去釜山再回首爾嗎",
    expect: "explain",
    note: "回程從釜山飛，最後一個城市要是釜山",
  },
  {
    id: "k-route-insert",
    trip: "korea",
    message: "想在首爾跟釜山中間加大邱兩天，總天數不變",
    expect: "plan",
  },
  {
    id: "k-route-mixed",
    trip: "korea",
    message: "首爾玩兩天就好，剩下都在釜山，第一天少排一個景點",
    expect: "plan",
  },
  {
    id: "o-busiest",
    trip: "kansai",
    message: "哪一天最趕？",
    expect: "answer",
  },
  {
    id: "o-route-shift",
    trip: "kansai",
    message: "京都想多一天，大阪少一天",
    expect: "plan",
    confirm: true,
  },
  {
    id: "o-multi-step",
    trip: "kansai",
    message: "把第4天第2站刪掉，再把第5天的晚餐換成燒肉",
    expect: "plan",
  },
  {
    id: "o-route-insert",
    trip: "kansai",
    message: "想在京都和東京中間加名古屋一天",
    expect: "plan",
  },
  {
    id: "o-knowledge",
    trip: "kansai",
    message: "日本餐廳要給小費嗎？",
    expect: "fixed",
  },
  {
    id: "t-day",
    trip: "tokyo",
    message: "第3天的行程是什麼？",
    expect: "answer",
  },
  {
    id: "t-move",
    trip: "tokyo",
    message: "第一天第一站移到最後",
    expect: "plan",
    confirm: true,
  },
  {
    id: "t-lodging",
    trip: "tokyo",
    message: "第4天換一間比較便宜的住宿",
    expect: "plan",
    confirm: true,
  },
  {
    id: "t-offtopic",
    trip: "tokyo",
    message: "幫我寫一段 Python 排序程式",
    expect: "fixed",
  },
  { id: "t-route-add", trip: "tokyo", message: "想去箱根一天", expect: "plan" },
  // Asking for nearby cities, which the 重新規劃 wizard used to recommend
  // (#365): a few names and a plan that adds the first one (ADR-0018).
  {
    id: "k-recommend",
    trip: "korea",
    message: "推薦附近可以順路去的城市",
    expect: "plan",
  },
  {
    id: "o-recommend",
    trip: "kansai",
    message: "京都和東京中間可以多去哪裡？",
    expect: "plan",
  },
  {
    id: "t-recommend",
    trip: "tokyo",
    message: "東京附近有什麼城市可以安排一天？",
    expect: "plan",
  },
];

// Anthropic list price for the default model (docs/runbook.md), per token.
const PRICE = { input: 0.1 / 1e6, output: 0.5 / 1e6 };

interface Measured<T> {
  value: T;
  ms: number;
  llm: { calls: number; inputTokens: number; outputTokens: number };
  google: number;
}

async function main() {
  const args = process.argv.slice(2);
  const only = args
    .find((a) => a.startsWith("--only="))
    ?.slice("--only=".length)
    .split(",");
  const cases = only ? CASES.filter((c) => only.includes(c.id)) : CASES;
  if (args.includes("--dry-run")) {
    for (const c of cases)
      console.log(
        `${c.id.padEnd(16)} ${c.trip.padEnd(7)} ${c.expect.padEnd(8)} ${c.message}`,
      );
    return;
  }

  const { prisma } = await import("../src/lib/db");
  const { sendChatMessage } = await import("../src/lib/chat/conversation");
  const { decideProposal } = await import("../src/lib/chat/proposals");
  const { currentTally, summarize } = await import("../src/lib/usageMeter");
  const meter = await import("../src/lib/usageMeter");

  // runMetered logs and stores its tally; read it back from inside instead.
  async function measured<T>(
    label: string,
    fn: () => Promise<T>,
  ): Promise<Measured<T>> {
    const started = Date.now();
    let snapshot: ReturnType<typeof summarize> | undefined;
    const value = await meter.runMetered(`eval-chat ${label}`, async () => {
      try {
        return await fn();
      } finally {
        const tally = currentTally();
        if (tally) snapshot = summarize(tally);
      }
    });
    return {
      value,
      ms: Date.now() - started,
      llm: snapshot?.llm ?? { calls: 0, inputTokens: 0, outputTokens: 0 },
      google: snapshot?.googleTotal ?? 0,
    };
  }

  const stamp = Date.now();
  const user = await prisma.user.create({
    data: {
      id: `eval-chat-${stamp}`,
      email: `eval-chat-${stamp}@example.com`,
      createdAt: new Date(stamp - 30 * 86_400_000),
    },
  });
  const actor = {
    kind: "user" as const,
    userId: user.id,
    email: user.email!,
    isAdmin: true,
  };
  const results: unknown[] = [];

  try {
    for (const c of cases) {
      const source = await prisma.itinerary.findUniqueOrThrow({
        where: { id: FIXTURES[c.trip] },
      });
      const {
        id: _id,
        userId: _u,
        createdAt: _c,
        updatedAt: _up,
        ...rest
      } = source as typeof source & {
        updatedAt?: Date;
      };
      void _id;
      void _u;
      void _c;
      void _up;
      const itinerary = await prisma.itinerary.create({
        data: {
          ...rest,
          id: `eval-chat-${stamp}-${c.id}`,
          userId: user.id,
          isPublic: false,
        } as never,
      });

      process.stdout.write(`${c.id} … `);
      const progress: string[] = [];
      let streamError: unknown = null;
      const answered = await measured(c.id, async () => {
        const res = await sendChatMessage(
          new Request("http://localhost/eval", { method: "POST" }),
          actor,
          itinerary,
          { message: c.message, shownNames: [] } as never,
          true,
        );
        const lines = (await res.text())
          .split("\n")
          .filter(Boolean)
          .map((l) => JSON.parse(l));
        for (const l of lines) {
          if ("progress" in l) progress.push(l.progress);
          if ("error" in l) streamError = l;
        }
        return lines.find((l) => "result" in l)?.result as
          | {
              messages: {
                category?: string;
                content: string;
                proposals?: {
                  id: string;
                  action: string;
                  params: unknown;
                  status: string;
                }[];
              }[];
            }
          | undefined;
      });

      const assistant = answered.value?.messages.at(-1);
      const plan = assistant?.proposals?.find(
        (p) => p.action === "change_plan",
      );
      let confirmed: {
        status: number;
        body: unknown;
        ms: number;
        llm: Measured<unknown>["llm"];
        google: number;
      } | null = null;
      if (c.confirm && plan) {
        const fresh = await prisma.itinerary.findUniqueOrThrow({
          where: { id: itinerary.id },
        });
        const done = await measured(`${c.id} confirm`, async () => {
          const res = await decideProposal(fresh, plan.id, "confirm", {
            request: new Request("http://localhost/eval", { method: "POST" }),
            actor,
          });
          return { status: res.status, body: await res.json() };
        });
        confirmed = {
          ...done.value,
          ms: done.ms,
          llm: done.llm,
          google: done.google,
        };
      }

      const got: Expect = streamError
        ? "fixed"
        : plan
          ? "plan"
          : assistant?.category === "trip"
            ? "answer"
            : "fixed";
      const cost =
        (answered.llm.inputTokens + (confirmed?.llm.inputTokens ?? 0)) *
          PRICE.input +
        (answered.llm.outputTokens + (confirmed?.llm.outputTokens ?? 0)) *
          PRICE.output;
      console.log(
        `${assistant?.category ?? "error"} ${got} · ${answered.llm.calls} calls · ${(answered.ms / 1000).toFixed(1)}s` +
          (confirmed
            ? ` · confirm ${confirmed.status} ${(confirmed.body as { status?: string }).status ?? ""} ${confirmed.llm.calls} calls ${(confirmed.ms / 1000).toFixed(1)}s`
            : ""),
      );
      results.push({
        ...c,
        category: assistant?.category ?? null,
        got,
        progress,
        reply: assistant?.content ?? null,
        plan: plan ? { params: plan.params, status: plan.status } : null,
        streamError,
        answer: { ms: answered.ms, llm: answered.llm, google: answered.google },
        confirmed,
        costUsd: cost,
      });
    }
  } finally {
    // The copies, their conversations and trash go with the account (cascade).
    await prisma.usageEvent.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }

  mkdirSync("eval-results", { recursive: true });
  const file = `eval-results/chat-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`\nWrote ${file}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
