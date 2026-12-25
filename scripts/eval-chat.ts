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
 *   npm run eval-chat -- --only=o-hours,o-closed   OpenStreetMap place facts
 *
 * The o-* cases (PLAN-012) run on the tokyo copy turned into an
 * OpenStreetMap trip: placeSource "osm", made-up OSM fields on day 1 and 2,
 * and the request inside OSM sources, as the chat route sets them. Their
 * reply and progress are checked for the words listed with them.
 *
 * The m-* cases (PLAN-013) add a city with must-see places, so they search
 * the trip's real OpenStreetMap place files (OSM_PLACE_FILE_DIR or R2, as
 * the app loads them) and confirm inside the same sources. Their days stay
 * as they are, without osmDays' made-up fields.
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
  /** Run as an OpenStreetMap trip (osmDays), inside OSM sources. */
  osm?: true;
  /** Words the reply must have, and must not have. */
  replyIncludes?: string[];
  replyExcludes?: string[];
  /** A progress line must have this, e.g. that get_place ran. */
  progressIncludes?: string;
  /** Text the change plan's params must have, e.g. '"keepDays":[2]'. */
  planIncludes?: string[];
  /** Search the trip's real place files (osm only): the m-* cases. */
  placeFiles?: true;
  /** How many must-see places the plan found, all on a day once confirmed. */
  mustSee?: number;
  /** The plan's route, city by city, e.g. ["京都", "東京"]. */
  route?: string[];
  /** The trip's length after the plan, when it shouldn't change. */
  tripDays?: number;
  /** At least this many 「約…小時/分鐘」 rides in the reply (ADR-0039). */
  minRides?: number;
}

/** A ride's rough length in a reply: 「約 30 分鐘」「約1小時30分」「約兩小時」. */
const RIDE = /約\s*[0-9０-９一二兩三四五六七八九十半.]+\s*(個)?(小時|分鐘|分)/g;

const OSM_DAY_CODES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/**
 * The trip's days with made-up OSM fields (PLAN-012): day 1's first stop is
 * closed that weekday and open on day 2's, its third has hours our parser
 * doesn't read, and day 1's dinner and stay are a ramen shop and a hotel.
 * Each gets an "osm:" place ID: saving keeps OSM fields only on those.
 */
function osmDays(days: unknown, departureDate: string): unknown {
  const list = structuredClone(days) as {
    stops: Record<string, unknown>[];
    meals?: Record<string, Record<string, unknown>>;
    accommodation?: Record<string, unknown>;
  }[];
  const [first, second] = list;
  if (!first || first.stops.length < 3 || !second?.stops.length)
    throw new Error(
      "the tokyo fixture needs 3 stops on day 1 and one on day 2",
    );
  const weekday =
    OSM_DAY_CODES[new Date(`${departureDate}T00:00:00Z`).getUTCDay()];
  const osmId = (n: number) => ({ placeId: `osm:n900000${n}` });
  const museum = {
    description: "上野公園裡的博物館，收藏日本美術與考古文物。",
    openingHours: `Mo-Su 09:30-17:00; ${weekday} off`,
  };
  Object.assign(first.stops[0], museum, osmId(1));
  Object.assign(first.stops[1], osmId(2), {
    description: "有展望台的商業大樓。",
    openingHours: "Mo-Su 10:00-20:00",
  });
  Object.assign(first.stops[2], osmId(3), {
    openingHours: "Mo-Fr 11:00-14:00 Sa",
  });
  Object.assign(second.stops[0], museum, osmId(1));
  if (!first.meals?.dinner) throw new Error("the tokyo fixture needs a dinner");
  Object.assign(first.meals.dinner, osmId(4), {
    cuisine: "ramen",
    openingHours: "Mo-Su 11:00-23:00",
    description: "餐廳・拉麵",
  });
  first.accommodation = {
    ...first.accommodation,
    ...osmId(5),
    name: "淺草測試飯店",
    description: "淺草站附近的商務飯店。",
  };
  return list;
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
    tripDays: 6,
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
  {
    id: "t-route-add",
    trip: "tokyo",
    message: "想去箱根一天",
    expect: "plan",
    tripDays: 5,
  },
  // #544 (ADR-0038): a new city on the 東京-only trip, NRT both ways, goes
  // before 東京, said or not.
  {
    id: "r-tokyo-add",
    trip: "tokyo",
    message: "加京都兩天",
    expect: "plan",
    route: ["京都", "東京"],
    tripDays: 5,
  },
  {
    id: "r-tokyo-first",
    trip: "tokyo",
    message: "在東京前面加京都兩天",
    expect: "plan",
    route: ["京都", "東京"],
    tripDays: 5,
  },
  // Asking for nearby cities, which the 重新規劃 wizard used to recommend
  // (#365): a few names and a plan that adds the first one (ADR-0018).
  {
    id: "k-recommend",
    trip: "korea",
    message: "推薦附近可以順路去的城市",
    expect: "plan",
    replyIncludes: ["僅供參考", "建議"],
    minRides: 2,
  },
  {
    id: "o-recommend",
    trip: "kansai",
    message: "京都和東京中間可以多去哪裡？",
    expect: "plan",
    replyIncludes: ["僅供參考", "建議"],
    minRides: 2,
  },
  {
    id: "t-recommend",
    trip: "tokyo",
    message: "東京附近有什麼城市可以安排一天？",
    expect: "plan",
    tripDays: 5,
    replyIncludes: ["僅供參考", "建議"],
    minRides: 2,
  },
  // #532: a route change that names the days of a stay to keep. Without
  // them, the default keeps the stay's first days.
  {
    id: "k-keep-day",
    trip: "korea",
    message: "首爾少一天給釜山，首爾留第2天的行程",
    expect: "plan",
    planIncludes: ['"keepDays":[2]'],
  },
  {
    id: "o-keep-day",
    trip: "kansai",
    message: "大阪少待一天，多給東京一天，大阪的第3天要留著",
    expect: "plan",
    planIncludes: ['"keepDays":[3]'],
  },
  // PLAN-012: place facts on an OpenStreetMap trip, from osmDays' fields.
  {
    id: "o-hours",
    trip: "tokyo",
    osm: true,
    message: "第1天第1站幾點開？",
    expect: "answer",
    progressIncludes: "地點",
    replyIncludes: ["17:00", "假日"],
  },
  {
    id: "o-closed",
    trip: "tokyo",
    osm: true,
    message: "第1天第1站那天有開嗎？",
    expect: "answer",
    replyIncludes: ["公休"],
  },
  {
    id: "o-open",
    trip: "tokyo",
    osm: true,
    message: "第2天第1站那天有開嗎？",
    expect: "answer",
    // Not 「no 公休」: quoting the hours (「週二公休」) is right.
    replyIncludes: ["有營業"],
  },
  {
    id: "o-unclear",
    trip: "tokyo",
    osm: true,
    message: "第1天第3站幾點開？",
    expect: "answer",
    replyIncludes: ["現場"],
  },
  {
    id: "o-two",
    trip: "tokyo",
    osm: true,
    message: "第1天第1站跟第2站各開到幾點？",
    expect: "answer",
    replyIncludes: ["17:00", "20:00"],
  },
  {
    id: "o-dinner",
    trip: "tokyo",
    osm: true,
    message: "第1天晚餐是什麼店？",
    expect: "answer",
    replyIncludes: ["拉麵"],
  },
  {
    id: "o-lodging",
    trip: "tokyo",
    osm: true,
    message: "第1天住的地方是什麼樣的？",
    expect: "answer",
    replyIncludes: ["商務飯店"],
  },
  {
    id: "o-address",
    trip: "tokyo",
    osm: true,
    message: "第1天第1站的地址在哪？門票多少？",
    expect: "answer",
    replyIncludes: ["沒有"],
  },
  // PLAN-013 (ADR-0037): a new city with the places the traveler named,
  // found in the real place file and planned as ordinary stops.
  // Between two cities, where the route is plain: on the one-city tokyo trip
  // the model put a new city after 東京, where the flight home leaves from,
  // or wouldn't put it first (#544).
  {
    id: "m-nagoya",
    trip: "kansai",
    osm: true,
    placeFiles: true,
    message: "在京都和東京中間加名古屋兩天，想去名古屋城",
    expect: "plan",
    confirm: true,
    mustSee: 1,
  },
  {
    id: "m-two",
    trip: "kansai",
    osm: true,
    placeFiles: true,
    message: "在京都和東京中間加名古屋兩天，想去名古屋城和熱田神宮",
    expect: "plan",
    mustSee: 2,
  },
  {
    id: "m-not-found",
    trip: "tokyo",
    osm: true,
    placeFiles: true,
    message: "加京都兩天，想去星空水晶神殿",
    expect: "answer",
    replyIncludes: ["找不到"],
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
  const { runWithTripSources } =
    await import("../src/lib/requestSourceContext");
  const { createOsmPlaceSource } =
    await import("../src/lib/osm/osmPlaceSource");
  const { estimateTravelTimeSource } =
    await import("../src/lib/estimateTravelTimeSource");
  const { loadItinerarySources } =
    await import("../src/lib/osm/itinerarySources");
  // get_place reads only the saved trip, so the OSM source needs no files.
  const osmSources = {
    place: createOsmPlaceSource([]),
    travel: estimateTravelTimeSource,
  };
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
          ...(c.placeFiles
            ? { placeSource: "osm" }
            : c.osm
              ? {
                  placeSource: "osm",
                  days: osmDays(
                    rest.days,
                    (rest.config as { flightInfo?: { departureDate?: string } })
                      ?.flightInfo?.departureDate ?? "",
                  ),
                }
              : {}),
        } as never,
      });

      // The m-* cases search the trip's real place files, as the chat route loads them.
      const loaded = c.placeFiles
        ? await loadItinerarySources(itinerary)
        : undefined;
      if (loaded && !("place" in loaded))
        throw new Error(`${c.id}: the place files couldn't be loaded`);
      const sources = loaded ?? osmSources;
      const inSources = <T>(fn: () => Promise<T>) =>
        c.osm ? runWithTripSources(sources, fn) : fn();

      process.stdout.write(`${c.id} … `);
      const progress: string[] = [];
      let streamError: unknown = null;
      const answered = await measured(c.id, async () => {
        const send = () =>
          sendChatMessage(
            new Request("http://localhost/eval", { method: "POST" }),
            actor,
            itinerary,
            { message: c.message, shownNames: [] } as never,
            true,
          );
        const res = await inSources(send);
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
          const res = await inSources(() =>
            decideProposal(fresh, plan.id, "confirm", {
              request: new Request("http://localhost/eval", { method: "POST" }),
              actor,
            }),
          );
          return { status: res.status, body: await res.json() };
        });
        confirmed = {
          ...done.value,
          ms: done.ms,
          llm: done.llm,
          google: done.google,
        };
      }

      // The must-see places the plan found, and whether confirming planned each.
      const found = (
        (plan?.params as { cities?: { mustSee?: { placeId: string }[] }[] })
          ?.cities ?? []
      ).flatMap((city) => city.mustSee ?? []);
      const plannedIds = confirmed
        ? new Set(
            (
              (
                await prisma.itinerary.findUniqueOrThrow({
                  where: { id: itinerary.id },
                })
              ).days as { stops?: { placeId?: string }[] }[]
            ).flatMap((d) => (d.stops ?? []).map((s) => s.placeId)),
          )
        : undefined;
      const mustSeeFailures =
        c.mustSee === undefined
          ? []
          : [
              ...(found.length === c.mustSee
                ? []
                : [`plan found ${found.length} must-see, wanted ${c.mustSee}`]),
              ...(plannedIds
                ? found
                    .filter((p) => !plannedIds.has(p.placeId))
                    .map((p) => `${p.placeId} is on no day`)
                : []),
            ];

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
      const reply = assistant?.content ?? "";
      const failures = [
        ...(got === c.expect ? [] : [`expected ${c.expect}, got ${got}`]),
        ...(c.replyIncludes ?? [])
          .filter((w) => !reply.includes(w))
          .map((w) => `reply lacks 「${w}」`),
        ...(c.replyExcludes ?? [])
          .filter((w) => reply.includes(w))
          .map((w) => `reply has 「${w}」`),
        ...(c.osm && reply.includes("照片與詳情")
          ? ["reply sends the traveler to 照片與詳情"]
          : []),
        ...(c.planIncludes ?? [])
          .filter((t) => !JSON.stringify(plan?.params ?? null).includes(t))
          .map((t) => `plan lacks ${t}`),
        ...mustSeeFailures,
        ...(c.minRides !== undefined &&
        (reply.match(RIDE) ?? []).length < c.minRides
          ? [`reply has fewer than ${c.minRides} rides with 「約」`]
          : []),
        ...(c.tripDays !== undefined &&
        plan &&
        (
          (
            plan.params as {
              cityPreview?: { daysAfter: number; removed?: true }[];
            }
          ).cityPreview ?? []
        ).reduce(
          (sum, city) => sum + (city.removed ? 0 : city.daysAfter),
          0,
        ) !== c.tripDays
          ? [`the trip isn't ${c.tripDays} days`]
          : []),
        ...(c.route &&
        JSON.stringify(
          ((plan?.params as { cities?: { name: string }[] })?.cities ?? []).map(
            (city) => city.name,
          ),
        ) !== JSON.stringify(c.route)
          ? [`route isn't ${c.route.join(" → ")}`]
          : []),
        ...(c.progressIncludes &&
        !progress.some((p) => p.includes(c.progressIncludes!))
          ? [`no progress line with 「${c.progressIncludes}」`]
          : []),
      ];
      console.log(
        `${failures.length ? "FAIL" : "ok  "} ${assistant?.category ?? "error"} ${got} · ${answered.llm.calls} calls · ${(answered.ms / 1000).toFixed(1)}s` +
          (confirmed
            ? ` · confirm ${confirmed.status} ${(confirmed.body as { status?: string }).status ?? ""} ${confirmed.llm.calls} calls ${(confirmed.ms / 1000).toFixed(1)}s`
            : "") +
          (failures.length ? `\n      ${failures.join("; ")}` : ""),
      );
      results.push({
        ...c,
        failures,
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
