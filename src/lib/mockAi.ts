/**
 * Mock AI helper — 在 .env.local 設定 MOCK_AI 來控制 AI 呼叫行為。
 *
 * MOCK_AI=error    → 所有 AI 路由立即回傳 500（測試 F3 fallback/error UI）
 * MOCK_AI=slow     → 等待 3.5 秒後回傳 fixture（測試 loading spinner）
 * MOCK_AI=1        → 立即回傳 fixture，不呼叫真實 API（最快測試）
 *
 * Two layers: a few routes return a fixture before reaching the model
 * (MOCK_FIXTURES below), and the generation pipeline's own calls pass a
 * `mock` reply to generateObject (llm.ts), built here from the call's inputs
 * so the caller's real checks and repair code still run. Anything left
 * unmocked is refused by llm.ts instead of billing.
 */

import { mockPlaceId } from "@/lib/mockPlaces";

export type MockMode = "error" | "slow" | "fixture" | null;

export function getMockMode(): MockMode {
  const v = process.env.MOCK_AI;
  if (!v) return null;
  if (v === "error") return "error";
  if (v === "slow") return "slow";
  return "fixture";
}

export async function mockDelay(ms = 3500): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

export const MOCK_FIXTURES = {
  accommodation: {
    name: "Mock Hotel Central",
    area: "測試市中心區",
  },

  accommodationCandidates: [
    {
      name: "Mock Hotel Central",
      area: "測試市中心區",
      placeId: "mock-hotel-current",
      lat: 35.01,
      lng: 135.77,
      address: "Mock City, Central St 1",
      rating: 4.3,
      isCurrent: true,
    },
    {
      name: "Mock Hotel Riverside",
      area: "測試河岸區",
      placeId: "mock-hotel-a",
      lat: 35.015,
      lng: 135.775,
      address: "Mock City, Riverside Ave 2",
      rating: 4.6,
    },
    {
      name: "Mock Hostel Downtown",
      area: "測試鬧區",
      placeId: "mock-hotel-b",
      lat: 35.02,
      lng: 135.78,
      address: "Mock City, Downtown Rd 3",
      rating: 4.1,
    },
  ],

  mealCandidates: [
    {
      name: "Mock Current Diner",
      placeId: "mock-meal-current",
      lat: 35.01,
      lng: 135.77,
      address: "Mock City, Central St 1",
      rating: 4.3,
      isCurrent: true,
    },
    {
      name: "Mock Breakfast Cafe",
      placeId: "mock-meal-a",
      lat: 35.015,
      lng: 135.775,
      address: "Mock City, Riverside Ave 2",
      rating: 4.6,
    },
    {
      name: "Mock Local Eatery",
      placeId: "mock-meal-b",
      lat: 35.02,
      lng: 135.78,
      address: "Mock City, Downtown Rd 3",
      rating: 4.1,
    },
  ],

  stopCandidates: [
    {
      name: "Mock 候選景點 A",
      description: "這是 MOCK_AI 模式下產生的模擬候選景點 A。",
      duration_minutes: 90,
      placeId: "mock-place-a",
      lat: 35.01,
      lng: 135.77,
      address: "Mock City, Mock St 1",
      rating: 4.5,
    },
    {
      name: "Mock 候選景點 B",
      description: "這是 MOCK_AI 模式下產生的模擬候選景點 B。",
      duration_minutes: 60,
      placeId: "mock-place-b",
      lat: 35.02,
      lng: 135.78,
      address: "Mock City, Mock St 2",
      rating: 4.2,
    },
    {
      name: "Mock 候選景點 C",
      description: "這是 MOCK_AI 模式下產生的模擬候選景點 C。",
      duration_minutes: 120,
      placeId: "mock-place-c",
      lat: 35.03,
      lng: 135.79,
      address: "Mock City, Mock St 3",
      rating: 4.8,
    },
  ],
};

/**
 * The meal picker's candidates under MOCK_AI. A request (「想吃拉麵」 from the
 * chat) adds a place named after it right after the current one, as the
 * real route ranks its text-search hits first, so dev:free shows it worked.
 */
export function mockMealCandidates(wanted?: string) {
  const [current, ...rest] = MOCK_FIXTURES.mealCandidates;
  if (!wanted) return MOCK_FIXTURES.mealCandidates;
  const at = { lat: 35.012, lng: 135.772 };
  const name = `Mock ${wanted}`;
  const match = {
    name,
    // In mockPlaces' format, so once picked (and stored as an id only) its
    // name comes back from the mock Place Details.
    placeId: mockPlaceId(`meal-wanted:${wanted}`, name, at),
    ...at,
    address: "Mock City, Noodle Ln 4",
    rating: 4.5,
  };
  return [current, match, ...rest];
}

const MOCK_NOTE = "（模擬）";

/** planTrip: the arrival city, any city a 固定行程 needs, then the return city. */
export function mockTripPlanReply(input: {
  arrivalCity: string;
  returnCity: string;
  requiredCities: string[];
  daysToAllocate: number;
  currency: string;
}) {
  const names = [
    ...new Set([input.arrivalCity, ...input.requiredCities, input.returnCity]),
  ].slice(0, Math.max(1, input.daysToAllocate));
  const base = Math.floor(input.daysToAllocate / names.length);
  const extra = input.daysToAllocate % names.length;
  return {
    title: `${input.arrivalCity} ${input.daysToAllocate + 1} 天${MOCK_NOTE}`,
    currency: input.currency,
    cities: names.map((name, i) => ({
      name,
      days: base + (i < extra ? 1 : 0),
    })),
  };
}

const mockStop = (
  name: string,
  time_of_day: "morning" | "afternoon" | "evening",
  duration_minutes = 60,
) => ({
  name,
  description: `${name}${MOCK_NOTE}`,
  duration_minutes,
  time_of_day,
  transport_from_prev: "步行約 10 分鐘",
  estimated_cost: 0,
});

/** planTransitDay: a two-hour ride, arriving early afternoon. */
export function mockTransitPlanReply(fromCity: string, toCity: string) {
  return {
    transitStop: {
      ...mockStop(`從 ${fromCity || "出發地"} 前往 ${toCity}`, "morning", 120),
      transport_from_prev: "搭乘電車約 2 小時",
    },
    arrivalTime: "13:00",
  };
}

/** generateTransitDayStopsWithLLM (the fallback): the ride and one stop on arrival. */
export function mockTransitDayStopsReply(fromCity: string, toCity: string) {
  return {
    stops: [
      {
        ...mockStop(
          `從 ${fromCity || "出發地"} 前往 ${toCity}`,
          "morning",
          120,
        ),
        transport_from_prev: "搭乘電車約 2 小時",
      },
      mockStop(`${toCity} 模擬景點`, "afternoon"),
    ],
  };
}

/** generateDayStopsWithLLM (the fallback): three stops a day. */
export function mockDayStopsReply(cityName: string, stayDays: number) {
  return {
    days: Array.from({ length: stayDays }, (_, d) => ({
      stops: (["morning", "afternoon", "evening"] as const).map((slot, i) =>
        mockStop(`${cityName} 模擬景點 ${d + 1}-${i + 1}`, slot),
      ),
    })),
  };
}

/** scoreSights (PLAN-009): one middling score per listed place. */
export function mockSightScoresReply(count: number) {
  return {
    places: Array.from({ length: count }, (_, i) => ({
      n: i + 1,
      score: 5,
      sameAs: null,
    })),
  };
}

/** osm-score's night step (ADR-0035): no district is a night one. */
export function mockNightDistrictsReply(count: number) {
  return {
    places: Array.from({ length: count }, (_, i) => ({
      n: i + 1,
      night: false,
    })),
  };
}

/** eval-visitor-access (PLAN-020): nothing is known to be reachable. */
export function mockVisitorAccessReply(count: number) {
  return {
    places: Array.from({ length: count }, (_, i) => ({
      n: i + 1,
      access: "unsure",
      closedMonths: [],
    })),
  };
}

/** askMealsAndLodging: invented names, as for a city with no candidates. */
export function mockMealsAndLodgingReply(cityName: string, stayDays: number) {
  const meal = (label: string) => ({
    name: `${cityName} 模擬${label}`,
    description: `模擬${label}${MOCK_NOTE}`,
    estimated_cost: 0,
  });
  return {
    accommodation: { name: `${cityName} 模擬住宿`, area: `${cityName} 市中心` },
    meals: Array.from({ length: stayDays }, () => ({
      breakfast: meal("早餐"),
      lunch: meal("午餐"),
      dinner: meal("晚餐"),
      snack: meal("點心"),
    })),
  };
}

// The chat assistant (src/lib/chat/assistant.ts). Classification and the
// kind of reply go by keyword so dev:free can reach every output; replies
// point at day 1.
type ChatMockCategory = "trip" | "travel_knowledge" | "off_topic";

const CHAT_MOCK_KEYWORDS: [ChatMockCategory, RegExp][] = [
  ["off_topic", /程式|code|作業|股票/i],
  ["travel_knowledge", /小費|簽證|習俗|插座|禮儀|退稅|交通卡/],
];

const PLACE_FACT_WORDS = /幾點開|營業|地址|評價|門票/;
const ROUTE_WORDS = /多待|少待|天數|加一個城市|城市/;
// 「加京都兩天，想去清水寺、伏見稻荷」: a new city with must-see places (ADR-0037).
const MUST_SEE_WORDS =
  /加(\S{1,8}?)([1-9]|[一二兩三四五])天[，,、\s]*想去([^。！!？?]+)/;
const CHINESE_DAYS: Record<string, number> = {
  一: 1,
  二: 2,
  兩: 2,
  三: 3,
  四: 4,
  五: 5,
};
const EDIT_WORDS = /刪|換|移到|加一個|加回|不要|想吃/;

const MOCK_MEAL_WORDS: [string, string][] = [
  ["早餐", "breakfast"],
  ["午餐", "lunch"],
  ["晚餐", "dinner"],
  ["點心", "snack"],
];

const MOVE_TO_ANOTHER_DAY = /移到(?:第\S{1,3}天|別天|其他天)/;

// Day 1, read from the words: a meal or the hotel or a stop; swap, remove,
// restore, move or add. Rough, but enough for dev:free to show every card.
function mockEditReply(message: string, days: unknown) {
  const firstDay = Array.isArray(days)
    ? (days[0] as { stops?: unknown[] } | undefined)
    : undefined;
  const stopCount = Array.isArray(firstDay?.stops) ? firstDay.stops.length : 0;
  const wanted =
    /(?:想吃|換成)([^，。！？,.!?\s]{1,20})/.exec(message)?.[1] ?? null;
  // 「想吃拉麵」 names no meal: dinner, as the likeliest.
  const meal =
    MOCK_MEAL_WORDS.find(([word]) => message.includes(word)) ??
    (/想吃/.test(message) ? ["晚餐", "dinner"] : undefined);
  const said = (text: string, actions: unknown[]) => ({
    reply: `${text}確認後才會修改。${MOCK_NOTE}`,
    actions,
  });

  if (MOVE_TO_ANOTHER_DAY.test(message)) {
    return {
      reply: `目前只能在同一天內調整順序；要移到其他天，可以按景點右邊的「移到別天」。${MOCK_NOTE}`,
      actions: [],
    };
  }
  if (meal) {
    const [word, mealType] = meal;
    if (/加回/.test(message))
      return said(`建議加回第1天的${word}，`, [
        { action: "restore_meal", dayNumber: 1, mealType },
      ]);
    if (/刪|不要/.test(message))
      return said(`建議刪除第1天的${word}，`, [
        { action: "remove_meal", dayNumber: 1, mealType },
      ]);
    return said(
      `建議換掉第1天的${word}${wanted ? `，找「${wanted}」` : ""}，`,
      [
        {
          action: "replace_meal",
          dayNumber: 1,
          mealType,
          request: wanted ?? "",
        },
      ],
    );
  }
  if (/住宿|飯店|旅館/.test(message))
    return said("建議換掉第1天的住宿，", [
      { action: "replace_accommodation", dayNumber: 1 },
    ]);
  if (/加一個|加景點|太空/.test(message)) {
    // 「加一個室內的景點」: what the place should be (ADR-0048).
    const request =
      /加一個([^，。！？,.!?\s]{1,20}?)的?(?:景點|地方)/.exec(message)?.[1] ??
      "";
    return said("建議為第1天加景點，", [
      { action: "suggest_stops", dayNumber: 1, request },
    ]);
  }
  if (stopCount === 0)
    return { reply: `第1天沒有景點可以修改。${MOCK_NOTE}`, actions: [] };
  if (/移到|移/.test(message) && stopCount >= 2) {
    return said("建議把第1天第1站移到第2站，", [
      { action: "move_stop", dayNumber: 1, stopNumber: 1, toPosition: 2 },
    ]);
  }
  if (/換/.test(message))
    return said("建議換掉第1天第1站，", [
      { action: "replace_stop", dayNumber: 1, stopNumber: 1, request: "" },
    ]);
  if (/刪|不要/.test(message))
    return said("建議刪除第1天第1站，", [
      { action: "remove_stop", dayNumber: 1, stopNumber: 1 },
    ]);
  // Like the real assistant when it can't tell what to change: ask, propose nothing.
  return {
    reply: `我不確定要改哪裡，可以說得更具體，例如「刪掉第一站」「晚餐想吃拉麵」。${MOCK_NOTE}`,
    actions: [],
  };
}

// The English query the real classifier writes (ADR-0046), so dev:free's word
// matching finds the English pieces.
const MOCK_SEARCH_QUERIES: [RegExp, string][] = [
  [/小費/, "tipping is not customary tipping"],
  [/簽證/, "entry without a visa citizens of countries"],
  [/插座/, "electricity voltage plug"],
  [/退稅/, "tax-free shopping refund consumption tax"],
  [/交通卡/, "smart cards IC cards public transport"],
];

export function mockChatClassification(message: string) {
  const hit = CHAT_MOCK_KEYWORDS.find(([, pattern]) => pattern.test(message));
  const category = hit ? hit[0] : "trip";
  const query =
    MOCK_SEARCH_QUERIES.find(([pattern]) => pattern.test(message))?.[1] ??
    "etiquette customs";
  return {
    category,
    confident: true,
    searchQuery: category === "travel_knowledge" ? query : "",
  };
}

/** An itinerary question's tool calls under MOCK_AI: one round looking at day 1 and comparing the days. */
function hasStopOnDayOne(days: unknown): boolean {
  const firstDay = Array.isArray(days)
    ? (days[0] as { stops?: unknown[] } | undefined)
    : undefined;
  return Array.isArray(firstDay?.stops) && firstDay.stops.length > 0;
}

export function mockChatToolRounds(
  days: unknown,
  message = "",
  { osm = false }: { osm?: boolean } = {},
): { name: string; input: unknown }[][] {
  const hasDay = Array.isArray(days) && days.length > 0;
  // An OpenStreetMap trip looks a place up (ADR-0036), so dev:free runs the
  // real get_place on day 1's first stop.
  if (osm && hasStopOnDayOne(days) && PLACE_FACT_WORDS.test(message))
    return [
      [
        {
          name: "get_place",
          input: { dayNumber: 1, item: "stop", stopNumber: 1, meal: null },
        },
      ],
    ];
  return [
    [
      ...(hasDay ? [{ name: "get_day", input: { dayNumber: 1 } }] : []),
      { name: "compare_days", input: {} },
    ],
  ];
}

// Each city's current days (a travel day counts for the city it leaves, as
// its waypointCity says), with the first city one day longer, or shorter for
// 少待.
function mockRoute(days: unknown, cities: string[], message: string) {
  const counted = Array.isArray(days)
    ? (days as { waypointCity?: string }[])
    : [];
  const current = (name: string) =>
    counted.filter((d) => d.waypointCity === name).length || 1;
  const shorter = /少待/.test(message);
  const firstDays = (name: string) =>
    Math.max(1, current(name) + (shorter ? -1 : 1));
  return {
    reply: `第一個城市${shorter ? "少" : "多"}待一天，確認後被調整的天會重新產生。${MOCK_NOTE}`,
    cities: cities.length
      ? cities.map((name, i) => ({
          name,
          days: i === 0 ? firstDays(name) : current(name),
          isNew: false,
          firstDay:
            counted.findIndex((d) => d.waypointCity === name) + 1 || null,
          keepDays: null,
          mustSee: "",
        }))
      : null,
  };
}

// The new city first, which the flights always allow, and the trip's cities
// as they are; the must-see names as the traveler wrote them.
function mockMustSeeRoute(
  days: unknown,
  cities: string[],
  match: RegExpExecArray,
) {
  const counted = Array.isArray(days)
    ? (days as { waypointCity?: string }[])
    : [];
  const [, city, count, names] = match;
  return {
    reply: `加入${city}，確認前畫面會列出找到的必去景點。${MOCK_NOTE}`,
    cities: [
      {
        name: city,
        days: CHINESE_DAYS[count] ?? Number(count),
        isNew: true,
        firstDay: null,
        keepDays: null,
        mustSee: names
          .split(/[、,，和]/)
          .map((n) => n.trim())
          .filter(Boolean)
          .join("、"),
      },
      ...cities.map((name) => ({
        name,
        days: counted.filter((d) => d.waypointCity === name).length || 1,
        isNew: false,
        firstDay: counted.findIndex((d) => d.waypointCity === name) + 1 || null,
        keepDays: null,
        mustSee: "",
      })),
    ],
  };
}

/** An answer from the first retrieved passage, in KnowledgeReplySchema's shape. */
export function mockKnowledgeReply() {
  return {
    answered: true,
    reply: `照第一個段落回答的旅遊知識。${MOCK_NOTE}`,
    sources: [1],
  };
}

/** withRequestedPlaces (ADR-0048): the first place listed, whatever was asked for. */
export function mockRequestedPlacesReply() {
  return { picks: [{ n: 1, reason: `模擬挑選${MOCK_NOTE}`, fits: true }] };
}

/** A reply about the trip under MOCK_AI, in TripReplySchema's shape. */
export function mockChatReply(
  days: unknown,
  cities: string[],
  message = "",
  { osm = false }: { osm?: boolean } = {},
) {
  const hasStop = hasStopOnDayOne(days);
  const empty = { transportCards: [], places: [], actions: [], cities: null };
  if (osm && PLACE_FACT_WORDS.test(message))
    return {
      ...empty,
      reply: hasStop
        ? `第1天第1站的營業時間與介紹，照地點資料回答；國定假日可能不同。${MOCK_NOTE}`
        : `第1天沒有景點可以查。${MOCK_NOTE}`,
    };
  if (PLACE_FACT_WORDS.test(message))
    return {
      ...empty,
      reply: `請點「照片與詳情」查看。${MOCK_NOTE}`,
      places: hasStop ? [{ dayNumber: 1, stopNumber: 1 }] : [],
    };
  const mustSee = osm ? MUST_SEE_WORDS.exec(message) : null;
  if (mustSee) return { ...empty, ...mockMustSeeRoute(days, cities, mustSee) };
  if (ROUTE_WORDS.test(message))
    return { ...empty, ...mockRoute(days, cities, message) };
  if (EDIT_WORDS.test(message))
    return { ...empty, ...mockEditReply(message, days) };
  return { ...empty, reply: `第1天的安排如行程所列。${MOCK_NOTE}` };
}
