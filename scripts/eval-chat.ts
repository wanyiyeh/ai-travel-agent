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
 *   npm run eval-chat -- --only=f-rain,f-ramen   a place found by description
 *   npm run eval-chat -- --only=o-knowledge,w-onsen   travel knowledge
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
 * The f-* cases (ADR-0048) describe a place to find, in the same real files.
 * The tokyo copy's stops have no coordinates, so each is put near Asakusa.
 * What was found is printed: whether a sight fits is for a person to judge.
 *
 * The travel-knowledge cases (o-knowledge, w-*; PLAN-014) search the real
 * knowledge files (R2 or .cache/rag, npm run rag-build) with the embedding
 * model run on this machine, loaded before the first case. The w-th-*,
 * w-sg-*, w-hk-*, w-mo-*, w-my-* and w-vn-* ones (#757, #764) fly the tokyo
 * copy there: only its airports and city names are read for them.
 *
 * Knowledge comes from R2 when .env has the R2_* variables. Add
 * --local-knowledge to try the files rag-build wrote here before rag-upload.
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
// Never sent: without any key, the Google source counts as not configured.
process.env.GOOGLE_PLACES_API_KEY ||= "mock";
process.env.DATABASE_URL =
  process.env.MOCK_DATABASE_URL ??
  "postgresql://travel:travel@localhost:5432/travel_mock";
delete process.env.MOCK_AI;
// Production's embedder; the default one can't match meaning.
process.env.RAG_EMBEDDER ||= "local";

/** Itineraries in travel_mock the cases copy. */
const FIXTURES = {
  korea: "4427dd60-f91d-46d5-9f41-ff7ddd175912", // 首爾 3 → 釜山 3, ICN in, PUS out
  kansai: "1f892280-74c3-4138-8458-50a7cc568563", // 大阪 4 → 京都 2 → 東京 3, KIX in, NRT out
  tokyo: "aaae1dc1-05c9-400b-833f-55b83cf6bbdb", // 東京 5, NRT both ways
} as const;

/** What a case should end in, to check the answer against. */
type Expect = "answer" | "plan" | "explain" | "fixed" | "cited";

interface Case {
  id: string;
  trip: keyof typeof FIXTURES;
  message: string;
  expect: Expect;
  /** The conversation before the message, oldest first. */
  history?: [role: "user" | "assistant", content: string][];
  /** Articles of which the reply must cite at least one. */
  cites?: string[];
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
  /** Put every stop near Asakusa, with an OSM place ID (placeFiles only). */
  nearAsakusa?: true;
  /** What the JSON of the one place found for the plan must match. */
  picked?: RegExp;
  /** Fly the copy here instead, with every day in this city. */
  flyTo?: { airport: string; city: string };
  /** How many must-see places the plan found, all on a day once confirmed. */
  mustSee?: number;
  /** The plan's route, city by city, e.g. ["京都", "東京"]. */
  route?: string[];
  /** The trip's length after the plan, when it shouldn't change. */
  tripDays?: number;
  /** At least this many 「約…小時/分鐘」 rides in the reply (ADR-0039). */
  minRides?: number;
}

/** The trip's flights and days moved to another city, its stops left alone. */
function flownTo(
  { airport, city }: NonNullable<Case["flyTo"]>,
  trip: { config: unknown; days: unknown },
) {
  const config = structuredClone(trip.config) as {
    flightInfo: Record<string, unknown>;
  };
  config.flightInfo.arrivalCity = airport;
  config.flightInfo.returnDepartureCity = airport;
  const days = (trip.days as Record<string, unknown>[]).map((d) => ({
    ...d,
    waypointCity: city,
  }));
  return { config, days };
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

const ASAKUSA = { lat: 35.7118, lng: 139.7967 };

/** The days with every stop a made-up OSM place around Asakusa. */
function asakusaDays(days: unknown): unknown {
  const list = structuredClone(days) as { stops?: Record<string, unknown>[] }[];
  list.forEach((day, d) =>
    day.stops?.forEach((stop, s) =>
      Object.assign(stop, {
        placeId: `osm:n9100${d}${s}`,
        lat: ASAKUSA.lat + s / 1000,
        lng: ASAKUSA.lng,
      }),
    ),
  );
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
  // Travel knowledge (PLAN-014 #553), from the real Wikivoyage files with the
  // real embedding model, as production answers it.
  {
    id: "o-knowledge",
    trip: "kansai",
    message: "日本餐廳要給小費嗎？",
    expect: "cited",
    cites: ["Japan"],
  },
  {
    id: "w-onsen",
    trip: "tokyo",
    message: "泡溫泉有什麼禮儀？",
    expect: "cited",
    cites: ["Japan"],
    replyIncludes: ["洗"],
  },
  {
    id: "w-police",
    trip: "tokyo",
    message: "在日本報警要打幾號？",
    expect: "cited",
    cites: ["Japan"],
    replyIncludes: ["110"],
  },
  {
    id: "w-day-pass",
    trip: "tokyo",
    message: "東京的地鐵一日券怎麼買？",
    expect: "cited",
    cites: ["Tokyo"],
    replyIncludes: ["24"],
    // The article says the 1-Day Ticket does cover Roppongi and Odaiba.
    replyExcludes: ["不包含", "不包括", "不涵蓋"],
  },
  {
    id: "w-tmoney",
    trip: "korea",
    message: "T-money 卡在哪裡買？",
    expect: "cited",
    cites: ["South Korea", "Seoul"],
    replyIncludes: ["便利商店"],
  },
  {
    id: "w-drinking",
    trip: "korea",
    message: "跟韓國人喝酒要注意什麼禮節？",
    expect: "cited",
    cites: ["South Korea"],
    replyIncludes: ["倒"],
    // The article says to turn your head away from seniors, not toward them.
    replyExcludes: ["轉向長輩", "朝向長輩", "面向長輩"],
  },
  {
    id: "w-follow-osaka",
    trip: "kansai",
    history: [
      ["user", "京都的市區公車怎麼搭？"],
      ["assistant", "京都的公車路線很多，可以用 IC 卡付車資。"],
    ],
    message: "那大阪的地鐵呢？",
    expect: "cited",
    cites: ["Osaka"],
  },
  {
    id: "w-follow-tattoo",
    trip: "tokyo",
    history: [
      ["user", "泡溫泉有什麼禮儀？"],
      ["assistant", "進浴池前要先把身體洗乾淨。"],
    ],
    message: "那有刺青可以嗎？",
    expect: "cited",
    cites: ["Japan"],
    replyIncludes: ["刺青"],
  },
  // The articles don't say: the reply must be the fixed "no data" text.
  {
    id: "w-geisha",
    trip: "kansai",
    message: "在京都祇園看到藝妓可以拍照嗎？",
    expect: "fixed",
    replyIncludes: ["知識庫裡沒有"],
  },
  {
    id: "w-rush-hour",
    trip: "tokyo",
    message: "東京的通勤尖峰時間是幾點到幾點？",
    expect: "fixed",
    replyIncludes: ["知識庫裡沒有"],
  },
  {
    id: "w-th-tipping",
    trip: "tokyo",
    flyTo: { airport: "BKK", city: "曼谷" },
    message: "在泰國餐廳要給小費嗎？",
    expect: "cited",
    cites: ["Thailand"],
  },
  {
    id: "w-th-vape",
    trip: "tokyo",
    flyTo: { airport: "BKK", city: "曼谷" },
    message: "可以帶電子菸去泰國嗎？",
    expect: "cited",
    cites: ["Thailand", "Bangkok"],
  },
  {
    id: "w-th-bts",
    trip: "tokyo",
    flyTo: { airport: "BKK", city: "曼谷" },
    message: "曼谷搭 BTS 要怎麼買票？",
    expect: "cited",
    cites: ["Bangkok"],
  },
  {
    id: "w-th-songthaew",
    trip: "tokyo",
    flyTo: { airport: "CNX", city: "清邁" },
    message: "清邁的紅色雙條車怎麼搭？",
    expect: "cited",
    cites: ["Chiang Mai"],
  },
  {
    id: "w-th-toilet",
    trip: "tokyo",
    flyTo: { airport: "BKK", city: "曼谷" },
    message: "泰國的廁所可以把衛生紙丟進馬桶嗎？",
    expect: "fixed",
    replyIncludes: ["知識庫裡沒有"],
  },
  {
    id: "w-sg-vape",
    trip: "tokyo",
    flyTo: { airport: "SIN", city: "新加坡" },
    message: "可以帶電子菸去新加坡嗎？",
    expect: "cited",
    cites: ["Singapore"],
    replyIncludes: ["罰"],
  },
  {
    id: "w-sg-mrt-pay",
    trip: "tokyo",
    flyTo: { airport: "SIN", city: "新加坡" },
    message: "在新加坡搭地鐵可以直接刷信用卡嗎？",
    expect: "cited",
    cites: ["Singapore"],
    replyIncludes: ["信用卡"],
  },
  {
    id: "w-hk-octopus",
    trip: "tokyo",
    flyTo: { airport: "HKG", city: "香港" },
    message: "香港的八達通要去哪裡買、多少錢？",
    expect: "cited",
    cites: ["Hong Kong"],
    replyIncludes: ["150"],
  },
  {
    id: "w-hk-typhoon",
    trip: "tokyo",
    flyTo: { airport: "HKG", city: "香港" },
    message: "香港掛八號風球的時候還有計程車可以搭嗎？",
    expect: "cited",
    cites: ["Hong Kong"],
  },
  {
    id: "w-mo-hkd",
    trip: "tokyo",
    flyTo: { airport: "MFM", city: "澳門" },
    message: "在澳門可以用港幣付錢嗎？",
    expect: "cited",
    cites: ["Macau"],
    replyIncludes: ["港幣"],
  },
  {
    id: "w-mo-casino-age",
    trip: "tokyo",
    flyTo: { airport: "MFM", city: "澳門" },
    message: "澳門的賭場幾歲才可以進去？",
    expect: "cited",
    cites: ["Macau"],
    replyIncludes: ["21"],
  },
  {
    id: "w-my-manners",
    trip: "tokyo",
    flyTo: { airport: "KUL", city: "吉隆坡" },
    message: "在馬來西亞有哪些動作不禮貌？",
    expect: "cited",
    cites: ["Malaysia", "Kuala Lumpur"],
    replyIncludes: ["左手"],
  },
  {
    id: "w-my-free-bus",
    trip: "tokyo",
    flyTo: { airport: "PEN", city: "檳城" },
    message: "檳城喬治市有免費公車嗎？",
    expect: "cited",
    cites: ["George Town (Malaysia)"],
    replyIncludes: ["免費"],
  },
  {
    id: "w-my-vape",
    trip: "tokyo",
    flyTo: { airport: "KUL", city: "吉隆坡" },
    message: "可以帶電子菸去馬來西亞嗎？",
    expect: "fixed",
    // The article doesn't say.
    replyIncludes: ["知識庫裡沒有"],
  },
  {
    id: "w-vn-licence",
    trip: "tokyo",
    flyTo: { airport: "HAN", city: "河內" },
    message: "在越南可以用台灣駕照租機車嗎？",
    expect: "cited",
    cites: ["Vietnam"],
  },
  {
    id: "w-vn-phuquoc",
    trip: "tokyo",
    flyTo: { airport: "PQC", city: "富國島" },
    message: "搭飛機去富國島要簽證嗎？",
    expect: "cited",
    cites: ["Phu Quoc"],
    replyIncludes: ["30"],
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
  // #552 (ADR-0048): a place found by description, before the confirm.
  {
    id: "f-rain",
    trip: "tokyo",
    osm: true,
    placeFiles: true,
    nearAsakusa: true,
    message: "第2天加一個下雨也能去的景點",
    expect: "plan",
    confirm: true,
    picked: /"placeId":"osm:/,
    progressIncludes: "找符合的地點",
  },
  {
    id: "f-replace",
    trip: "tokyo",
    osm: true,
    placeFiles: true,
    nearAsakusa: true,
    message: "第3天第1站換成可以看夜景的地方",
    expect: "plan",
    picked: /"placeId":"osm:/,
  },
  {
    id: "f-ramen",
    trip: "tokyo",
    osm: true,
    placeFiles: true,
    nearAsakusa: true,
    message: "第2天晚餐想吃拉麵",
    expect: "plan",
    confirm: true,
    picked: /ramen|拉麵|ラーメン/i,
  },
  {
    id: "f-quiet-cafe",
    trip: "tokyo",
    osm: true,
    placeFiles: true,
    nearAsakusa: true,
    message: "第2天附近找間安靜的咖啡廳",
    expect: "plan",
    picked: /cafe|coffee|咖啡/i,
    replyIncludes: ["沒辦法確認「安靜」"],
  },
  {
    id: "f-none",
    trip: "tokyo",
    osm: true,
    placeFiles: true,
    nearAsakusa: true,
    message: "第2天加一個可以滑雪的景點",
    expect: "answer",
    replyIncludes: ["找不到"],
  },
];

// Anthropic list price for the default model (docs/runbook.md), per token.
const PRICE = { input: 0.1 / 1e6, output: 0.5 / 1e6 };
// The model that answers travel knowledge (ADR-0047).
const SONNET_PRICE = { input: 2 / 1e6, output: 10 / 1e6 };

/**
 * What Sonnet's replies cost above PRICE. The usage tally doesn't tell models
 * apart, so they are counted here, as they come back.
 */
let sonnetExtraUsd = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const res = await realFetch(input, init);
  const url = input instanceof Request ? input.url : String(input);
  if (new URL(url).hostname === "api.anthropic.com") {
    const reply = (await res
      .clone()
      .json()
      .catch(() => null)) as {
      model?: string;
      usage?: { input_tokens: number; output_tokens: number };
    } | null;
    if (reply?.model?.startsWith("claude-sonnet") && reply.usage)
      sonnetExtraUsd +=
        reply.usage.input_tokens * (SONNET_PRICE.input - PRICE.input) +
        reply.usage.output_tokens * (SONNET_PRICE.output - PRICE.output);
  }
  return res;
};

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
  const { knowledgeCountries, warmTripKnowledge } =
    await import("../src/lib/chat/knowledge");
  const { loadKnowledgeBase, localKnowledgeReader } =
    await import("../src/lib/rag/knowledgeStore");
  const { embedderFromEnv } = await import("../src/lib/rag/embed");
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
            ? {
                placeSource: "osm",
                ...(c.nearAsakusa ? { days: asakusaDays(rest.days) } : {}),
              }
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
          ...(c.flyTo ? flownTo(c.flyTo, rest) : {}),
        } as never,
      });

      if (c.history)
        await prisma.chatMessage.createMany({
          data: c.history.map(([role, content], i) => ({
            itineraryId: itinerary.id,
            role,
            content,
            createdAt: new Date(stamp - (c.history!.length - i) * 1000),
          })),
        });
      // Loaded first, the local files are what warmTripKnowledge then finds.
      if (args.includes("--local-knowledge"))
        for (const country of knowledgeCountries(itinerary.config))
          await loadKnowledgeBase(
            country,
            embedderFromEnv(),
            localKnowledgeReader(),
          );
      // Opening the chat panel does this; once per country, then kept.
      await warmTripKnowledge(itinerary.config);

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
      sonnetExtraUsd = 0;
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
                cards?: { sources?: { article: string }[] };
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

      // The places found for what the traveler described (ADR-0048).
      const picked = (
        (
          plan?.params as {
            steps?: { params: { picked?: { name: string } } }[];
          }
        )?.steps ?? []
      ).flatMap((s) => s.params.picked ?? []);

      const cited = (assistant?.cards?.sources ?? []).map((s) => s.article);
      const got: Expect = streamError
        ? "fixed"
        : plan
          ? "plan"
          : cited.length
            ? "cited"
            : assistant?.category === "trip"
              ? "answer"
              : "fixed";
      const cost =
        (answered.llm.inputTokens + (confirmed?.llm.inputTokens ?? 0)) *
          PRICE.input +
        (answered.llm.outputTokens + (confirmed?.llm.outputTokens ?? 0)) *
          PRICE.output +
        sonnetExtraUsd;
      const reply = assistant?.content ?? "";
      const failures = [
        ...(got === c.expect ? [] : [`expected ${c.expect}, got ${got}`]),
        ...(c.cites && !c.cites.some((a) => cited.includes(a))
          ? [
              `cites ${cited.join(", ") || "nothing"}, wanted ${c.cites.join(" or ")}`,
            ]
          : []),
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
        ...(c.picked &&
        !(picked.length === 1 && c.picked.test(JSON.stringify(picked[0])))
          ? [`plan found ${picked.length} places, or not ${c.picked}`]
          : []),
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
          (picked.length
            ? ` · found ${picked.map((p) => p.name).join("、")}`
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
        cited,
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
