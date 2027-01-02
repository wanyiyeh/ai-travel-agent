import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  capturedPrompts,
  expectOnlyAsUserData,
  llmRequests,
  replyWith,
} from "@tests/contracts/llm";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import {
  NEUTRAL_PREFERENCE_INTENT,
  type PreferenceIntent,
} from "@/lib/schemas";
import { LAST_STOP_NOTE } from "@/lib/skeletonCopy";
import { mockDayStopsReply, mockTransitDayStopsReply } from "@/lib/mockAi";
import {
  expectNoGoogleContent,
  googleName,
} from "@tests/contracts/googleContent";

// Does the pace choice change how many attractions a sightseeing day gets?
// Pace is defined by how long each stop lasts (plan/form-preference-wiring.md
// 1.2), and the stop count follows from what fits before 18:00: roughly
// 緊湊 5-6 / 適中 2-3 / 悠閒 about 2 on a museum/park pool. Google and
// distances are mocked; only the real scheduler modules run.

const nearbyMock = vi.fn();
const textMock = vi.fn();
const distancesMock = vi.fn<
  (stops: unknown[], pickMode: (km: number) => string) => Promise<null[]>
>(async (stops) => stops.slice(1).map(() => null));

const generateObject = vi.fn();
vi.mock("@/lib/llm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/llm")>()),
  generateObject: (req: unknown) => generateObject(req),
}));

// planTransitDay's reply; the stop's other fields as structured output always fills them.
function mockTransitPlan(
  transitStop: { name: string; duration_minutes: number },
  arrivalTime: string,
) {
  generateObject.mockImplementationOnce(
    replyWith({
      transitStop: {
        description: "d",
        time_of_day: "morning",
        transport_from_prev: "約 1 小時",
        estimated_cost: 0,
        ...transitStop,
      },
      arrivalTime,
    }),
  );
}
const sightAreasMock = vi.fn<
  (city: string) => { lat: number; lng: number }[] | undefined
>(() => undefined);
vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async () => ({ lat: 35.68, lng: 139.76 }),
  sightAreasFor: (city: string) => sightAreasMock(city),
}));
vi.mock("@/lib/fetchCityRestaurants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fetchCityRestaurants")>()),
  fetchNearbyPlaceCandidates: (...args: unknown[]) => nearbyMock(...args),
  searchTextCandidates: (...args: unknown[]) => textMock(...args),
}));
// Full replacement rather than importOriginal: the real module pulls in
// @/lib/db. Its geo re-exports come straight from the db-free @/lib/geo.
vi.mock("@/lib/distanceMatrix", async () => ({
  ...(await import("@/lib/geo")),
  // The real walk/transit/drive rules, so tests see which a generator picks.
  ...(await import("@/lib/travelMode")),
  getDistancesForStopPairs: (
    stops: unknown[],
    pickMode: (km: number) => string,
  ) => distancesMock(stops, pickMode),
  describeTransport: () => "",
}));

const {
  dayOrigin,
  interleavePools,
  generateDayStops,
  generateDepartureDayStops,
  generateThemedDayStops,
  generateTransitDayStops,
  islandHopPlan,
  withoutRevisits,
} = await import("./itineraryCityGen");

// A pool big enough that pool size is never what limits a day's stop count.
const POOL: PlaceCandidate[] = Array.from({ length: 20 }, (_, i) => ({
  name: `Spot ${i}`,
  placeId: `pid-${i}`,
  lat: 35.68 + i * 0.002,
  lng: 139.76 + i * 0.002,
  address: "addr",
  rating: 4.5,
  priceLevel: null,
  types: ["tourist_attraction", i % 2 ? "museum" : "park"],
}));

async function stopsPerDay(pace: PreferenceIntent["pace"]): Promise<number[]> {
  const days = await generateDayStops("東京", 2, "JPY", [], undefined, {
    ...NEUTRAL_PREFERENCE_INTENT,
    pace,
  });
  // Guard: a count from the pure-LLM fallback would say nothing about the scheduler.
  expect(generateObject).not.toHaveBeenCalled();
  return days.map((d) => d.length);
}

beforeEach(() => {
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "key");
  generateObject.mockReset();
  nearbyMock.mockReset();
  textMock.mockReset();
  textMock.mockResolvedValue([]);
  distancesMock.mockClear();
  nearbyMock.mockResolvedValue(POOL);
  sightAreasMock.mockReset();
  sightAreasMock.mockReturnValue(undefined);
});

describe("generateDayStops — pace vs stops per day", () => {
  it("緊湊 (intensive) gives at least 5 stops a day", async () => {
    for (const n of await stopsPerDay("intensive"))
      expect(n).toBeGreaterThanOrEqual(5);
  });

  it("適中 (moderate) gives 2-3 stops a day", async () => {
    for (const n of await stopsPerDay("moderate")) {
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(3);
    }
  });

  it("悠閒 (relaxed) gives at most 2 stops a day", async () => {
    for (const n of await stopsPerDay("relaxed")) {
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(2);
    }
  });
});

describe("generateDayStops — pure-LLM fallback", () => {
  it("keeps the city, which the traveler can type, out of the system prompt", async () => {
    // No sights: the scheduler gives up and the model plans the days.
    nearbyMock.mockResolvedValue([]);
    generateObject.mockImplementationOnce(
      replyWith(mockDayStopsReply("測試市", 2)),
    );

    const days = await generateDayStops(
      "測試市",
      2,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(days).toHaveLength(2);
    const [req] = llmRequests(generateObject);
    expectOnlyAsUserData(req, "測試市");
  });
});

describe("generateDayStops — 出門時間 (start time)", () => {
  async function stopsWithStart(
    startTimePreference: PreferenceIntent["startTimePreference"],
  ): Promise<number[]> {
    const days = await generateDayStops("東京", 2, "JPY", [], undefined, {
      ...NEUTRAL_PREFERENCE_INTENT,
      pace: "intensive",
      startTimePreference,
    });
    return days.map((d) => d.length);
  }

  it("a late start (11:00) leaves room for fewer stops than an early one (07:30)", async () => {
    const early = await stopsWithStart("early");
    const late = await stopsWithStart("late");
    for (let i = 0; i < early.length; i++)
      expect(late[i]).toBeLessThan(early[i]);
  });
});

describe("stop identity and reuse", () => {
  it("gives every stop its own id, separate from the place it visits", async () => {
    const days = await generateDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );
    const stops = days.flat();
    expect(new Set(stops.map((s) => s.id)).size).toBe(stops.length);
    for (const s of stops) expect(s.id).not.toBe(s.placeId);
  });

  it("the return day still finds stops when the most popular places were used earlier", async () => {
    // Like the real cache: the pool is sliced to maxCount before anything else.
    nearbyMock.mockImplementation(
      async (
        _c: unknown,
        _k: unknown,
        _t: unknown,
        _r: unknown,
        maxCount: number,
      ) => POOL.slice(0, maxCount),
    );
    const usedEarlier = POOL.slice(0, 10).map((p) => p.placeId);

    const stops = await generateDepartureDayStops(
      "東京",
      "JPY",
      undefined,
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
      usedEarlier,
    );

    expect(stops.length).toBeGreaterThan(0);
    for (const s of stops) expect(usedEarlier).not.toContain(s.placeId);
  });
});

describe("long stays — supplemental attraction search", () => {
  const place = (id: string, type: string): PlaceCandidate => ({
    name: id,
    placeId: id,
    lat: 35.68 + Number(id.replace(/\D/g, "")) * 0.002,
    lng: 139.76,
    address: "addr",
    rating: 4.5,
    priceLevel: null,
    types: ["tourist_attraction", type],
  });
  const main = Array.from({ length: 6 }, (_, i) => place(`main${i}`, "park"));
  const extra = Array.from({ length: 10 }, (_, i) =>
    place(`extra${i}`, "museum"),
  );
  const byTypes = async (_c: unknown, _k: unknown, types: string[]) =>
    types.includes("tourist_attraction") ? main : extra;

  it("adds other kinds of places once the main pool can't cover the stay", async () => {
    nearbyMock.mockImplementation(byTypes);

    const days = await generateDayStops(
      "東京",
      5,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(
      nearbyMock.mock.calls.some((c) => (c[2] as string[]).includes("museum")),
    ).toBe(true);
    expect(days.flat().some((s) => String(s.placeId).startsWith("extra"))).toBe(
      true,
    );
  });

  it("doesn't pay for the extra search when the main pool is enough", async () => {
    nearbyMock.mockImplementation(byTypes);

    await generateDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(nearbyMock).toHaveBeenCalledTimes(1);
  });

  it("never brings back a place the trip already used", async () => {
    nearbyMock.mockImplementation(byTypes);
    const used = ["extra0", "extra1"];

    const days = await generateDayStops(
      "東京",
      5,
      "JPY",
      [...used],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    for (const s of days.flat()) expect(used).not.toContain(s.placeId);
  });
});

// plan/attraction-candidate-pool.md: 台場 had 2 places and its day's third
// came from 渋谷, 8km away. A day keeps to 4km of its first place and, short,
// looks again around that place.
describe("a day kept to one area", () => {
  const place = (
    id: string,
    lat: number,
    lng: number,
    rating = 4.5,
  ): PlaceCandidate => ({
    name: id,
    placeId: id,
    lat,
    lng,
    address: "addr",
    rating,
    priceLevel: null,
    types: ["tourist_attraction", "park"],
  });
  const center = Array.from({ length: 3 }, (_, i) =>
    place(`center${i}`, 35.68 + i * 0.002, 139.76),
  );
  const farOff = place("far-off", 35.68, 139.86); // ~9km east
  const aroundSeed = Array.from({ length: 4 }, (_, i) =>
    place(`around${i}`, 35.684 + i * 0.001, 139.762, 4.0),
  );

  beforeEach(() => {
    nearbyMock.mockImplementation(
      async (_c: unknown, _k: unknown, types: string[], radius: number) => {
        if (radius === 3000) return aroundSeed;
        return types.includes("tourist_attraction") ? [...center, farOff] : [];
      },
    );
  });

  it("doesn't cross town to fill a day, and tops it up near its first place", async () => {
    const days = await generateDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    for (const day of days) {
      const ids = day.map((s) => String(s.placeId));
      expect(
        ids.includes("far-off") && ids.some((id) => id.startsWith("center")),
      ).toBe(false);
    }
    expect(nearbyMock.mock.calls.some((c) => c[3] === 3000)).toBe(true);
    expect(
      days.flat().some((s) => String(s.placeId).startsWith("around")),
    ).toBe(true);
  });

  it("only looks again for a day that came up short", async () => {
    const plenty = Array.from({ length: 20 }, (_, i) =>
      place(`spot${i}`, 35.68 + i * 0.001, 139.76),
    );
    nearbyMock.mockImplementation(
      async (_c: unknown, _k: unknown, types: string[], radius: number) =>
        radius === 3000
          ? aroundSeed
          : types.includes("tourist_attraction")
            ? plenty
            : [],
    );

    await generateDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(nearbyMock.mock.calls.some((c) => c[3] === 3000)).toBe(false);
  });
});

// Story: a culture trip's day 3 was 太陽城 9:00-12:00, 東京巨蛋 13:00-15:00 and
// 東京國立博物館 15:15-18:15 — the museum ran 15 minutes past 18:00 and was
// dropped, leaving 2 stops.
describe("generateDayStops — the end of the day", () => {
  it("keeps a last stop that ends up to 30 minutes past 18:00", async () => {
    // Mostly 2-hour landmarks, so the day is planned for 3 stops; the two
    // 3-hour museums nearest the center make it run to 18:15.
    const place = (i: number, type: string): PlaceCandidate => ({
      ...POOL[0],
      name: `${type} ${i}`,
      placeId: `${type}-${i}`,
      lat: 35.68 + i * 0.002,
      types: ["tourist_attraction", type],
    });
    nearbyMock.mockResolvedValue([
      place(0, "museum"),
      place(1, "museum"),
      ...Array.from({ length: 18 }, (_, i) =>
        place(i + 2, "historical_landmark"),
      ),
    ]);

    const [day] = await generateDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(day.map((s) => s.placeId)).toEqual(
      expect.arrayContaining(["museum-0", "museum-1"]),
    );
    expect(day).toHaveLength(3);
  });
});

// Story: staying in Shinjuku, 文化歷史 and no preference used to get the same
// 8 places — a 20-place popular pool near the lodging has few museums.
describe("generateThemedDayStops — themed days", () => {
  const place = (id: string, type: string, i: number): PlaceCandidate => ({
    ...POOL[0],
    name: id,
    placeId: id,
    lat: 35.68 + i * 0.001,
    types: ["tourist_attraction", type],
  });
  const parks = Array.from({ length: 20 }, (_, i) =>
    place(`park${i}`, "park", i),
  );
  const museums = Array.from({ length: 20 }, (_, i) =>
    place(`museum${i}`, "museum", i),
  );
  const byTypes = async (_c: unknown, _k: unknown, types: string[]) =>
    types.includes("tourist_attraction") ? parks : museums;
  const culture = {
    ...NEUTRAL_PREFERENCE_INTENT,
    pace: "intensive" as const,
    interestBoost: ["culture"],
  };

  it("searches the theme's own pool and fills most of each day from it", async () => {
    nearbyMock.mockImplementation(byTypes);

    const { stopsByDay, themeByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      culture,
    );

    expect(
      nearbyMock.mock.calls.some((c) =>
        (c[2] as string[]).includes("art_museum"),
      ),
    ).toBe(true);
    expect(themeByDay).toEqual(["culture", "culture"]);
    for (const day of stopsByDay) {
      const onTheme = day.filter((s) =>
        String(s.placeId).startsWith("museum"),
      ).length;
      // About a third stays popular: 6 stops -> 4 museums, 2 parks.
      expect(onTheme).toBe(
        day.length - Math.max(1, Math.floor(day.length / 3)),
      );
    }
  });

  it("doesn't title a day by a theme it got no places for", async () => {
    nearbyMock.mockImplementation(
      async (_c: unknown, _k: unknown, types: string[]) =>
        types.includes("tourist_attraction") ? parks : [],
    );

    const { themeByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      culture,
    );

    expect(themeByDay).toEqual([undefined]);
  });

  // Story: the culture eval trip got 2 stops a day (baseline 2.7). Its
  // culture pool was mostly 3-hour museums, which cut the estimate, but the
  // places picked near the lodging were short sights and days ended by 15:00.
  it("doesn't let a theme pool of long museums shrink the day", async () => {
    const near = [
      place("monument0", "monument", 1),
      place("monument1", "monument", 2),
    ];
    const farMuseums = Array.from({ length: 18 }, (_, i) => ({
      ...place(`museum${i}`, "museum", i),
      lat: 35.75,
    }));
    nearbyMock.mockImplementation(
      async (_c: unknown, _k: unknown, types: string[]) =>
        types.includes("tourist_attraction") ? parks : [...near, ...farMuseums],
    );

    const moderateCulture = {
      ...NEUTRAL_PREFERENCE_INTENT,
      pace: "moderate" as const,
      interestBoost: ["culture"],
    };
    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      moderateCulture,
    );
    const baseline = await generateDayStops("東京", 1, "JPY", [], undefined, {
      ...moderateCulture,
      interestBoost: [],
    });

    expect(stopsByDay[0]).toHaveLength(baseline[0].length);
  });

  it("makes no theme search without interests", async () => {
    nearbyMock.mockImplementation(byTypes);

    const { themeByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(nearbyMock).toHaveBeenCalledTimes(1);
    expect(themeByDay).toEqual([undefined]);
  });
});

describe("generateThemedDayStops — 室內行程為主 (indoor first)", () => {
  const place = (id: string, type: string, i: number): PlaceCandidate => ({
    ...POOL[0],
    name: id,
    placeId: id,
    lat: 35.68 + i * 0.001,
    types: ["tourist_attraction", type],
  });
  // Parks first, so by popularity they'd be picked first.
  const mixed = [
    ...Array.from({ length: 10 }, (_, i) => place(`park${i}`, "park", i)),
    ...Array.from({ length: 10 }, (_, i) =>
      place(`museum${i}`, "museum", i + 10),
    ),
  ];
  const indoor = {
    ...NEUTRAL_PREFERENCE_INTENT,
    pace: "moderate" as const,
    indoorFirst: true,
  };
  const outdoorIds = (days: Array<Array<Record<string, unknown>>>) =>
    days
      .flat()
      .map((s) => String(s.placeId))
      .filter((id) => id.startsWith("park"));

  it("leaves outdoor places out when there are enough indoor ones", async () => {
    nearbyMock.mockResolvedValue(mixed);

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      indoor,
    );

    expect(stopsByDay.flat().length).toBeGreaterThan(0);
    expect(outdoorIds(stopsByDay)).toEqual([]);
  });

  it("still schedules outdoor places for a traveler who also chose 自然景觀", async () => {
    nearbyMock.mockResolvedValue(mixed);

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      { ...indoor, interestBoost: ["nature"] },
    );

    expect(outdoorIds(stopsByDay).length).toBeGreaterThan(0);
  });

  // Story: staying in Shinjuku, places with no telling type (新宿黃金街, the
  // Shibuya crossing) took most slots ahead of museums and observation decks.
  it("prefers places known to be indoor over undecided ones", async () => {
    const undecided = Array.from({ length: 10 }, (_, i) =>
      place(`street${i}`, "city_hall", i),
    );
    const museums = Array.from({ length: 10 }, (_, i) =>
      place(`museum${i}`, "museum", i + 10),
    );
    nearbyMock.mockResolvedValue([...undecided, ...museums]);

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      indoor,
    );

    const ids = stopsByDay.flat().map((s) => String(s.placeId));
    expect(ids.filter((id) => id.startsWith("museum")).length).toBeGreaterThan(
      ids.length / 2,
    );
  });

  it("takes transit beyond a 500m walk", async () => {
    nearbyMock.mockResolvedValue(mixed);

    await generateThemedDayStops("東京", 1, "JPY", [], undefined, indoor);

    const pickMode = distancesMock.mock.calls[0][1];
    expect(pickMode(0.8)).toBe("transit");
  });

  it("changes nothing for a traveler who didn't choose it", async () => {
    nearbyMock.mockResolvedValue(mixed);

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      { ...indoor, indoorFirst: undefined },
    );

    expect(outdoorIds(stopsByDay).length).toBeGreaterThan(0);
    expect(distancesMock.mock.calls[0][1](0.8)).toBe("walking");
  });
});

// Story: 新宿黃金街 kept landing in the morning, on the return day too.
describe("generateThemedDayStops — bar streets", () => {
  it("never schedules a bar street as a daytime sight", async () => {
    const goldenGai: PlaceCandidate = {
      ...POOL[0],
      name: "新宿黃金街",
      placeId: "golden-gai",
      rating: 4.9, // the most popular, so it would be picked first
      types: [
        "tourist_attraction",
        "ramen_restaurant",
        "bar",
        "japanese_restaurant",
        "restaurant",
        "food",
      ],
    };
    nearbyMock.mockResolvedValue([goldenGai, ...POOL]);

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(stopsByDay.flat().length).toBeGreaterThan(0);
    expect(stopsByDay.flat().map((s) => s.placeId)).not.toContain("golden-gai");
  });
});

// 日落和天氣 (dayConditions.ts): heat and rain bend the day like 室內行程為主, without its narrower pool.
describe("generateThemedDayStops — sunset and weather", () => {
  const place = (id: string, type: string, i: number): PlaceCandidate => ({
    ...POOL[0],
    name: id,
    placeId: id,
    lat: 35.68 + i * 0.001,
    types: ["tourist_attraction", type],
  });
  // Parks first, so by popularity they'd be picked first.
  const mixed = [
    ...Array.from({ length: 10 }, (_, i) => place(`park${i}`, "park", i)),
    ...Array.from({ length: 10 }, (_, i) =>
      place(`museum${i}`, "museum", i + 10),
    ),
  ];
  const moderate = { ...NEUTRAL_PREFERENCE_INTENT, pace: "moderate" as const };
  const calm = {
    sunsetMinute: 19 * 60,
    hot: false,
    rainy: false,
    cold: false,
    month: 7,
  };
  const run = (conditions: typeof calm) =>
    generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [],
      [],
      [conditions, conditions],
    );
  const ids = (days: Array<Array<Record<string, unknown>>>) =>
    days.flat().map((s) => String(s.placeId));

  it("scores indoor places up in a rainy month, still with outdoor ones", async () => {
    nearbyMock.mockResolvedValue(mixed);

    const dry = ids((await run(calm)).stopsByDay);
    const wet = ids((await run({ ...calm, rainy: true })).stopsByDay);

    const museums = (list: string[]) =>
      list.filter((id) => id.startsWith("museum")).length;
    expect(museums(wet)).toBeGreaterThan(museums(dry));
  });

  it("keeps outdoor places in a hot month, but off midday", async () => {
    nearbyMock.mockResolvedValue(mixed);

    const { stopsByDay } = await run({ ...calm, hot: true });

    expect(ids(stopsByDay).some((id) => id.startsWith("park"))).toBe(true);
    for (const day of stopsByDay) {
      const middle = day.slice(1, -1).map((s) => String(s.placeId));
      expect(middle.filter((id) => id.startsWith("park"))).toEqual([]);
    }
  });

  it("leaves out a flower place out of bloom for the whole stay", async () => {
    const kapok = { ...place("kapok", "park", 0), name: "白河林初埤木棉花道" };
    nearbyMock.mockResolvedValue([kapok, ...mixed]);

    expect(ids((await run({ ...calm, month: 11 })).stopsByDay)).not.toContain(
      "kapok",
    );
    expect(ids((await run({ ...calm, month: 3 })).stopsByDay)).toContain(
      "kapok",
    ); // in bloom, and a popular park
  });

  it("takes the parks first on a day that gets dark early", async () => {
    nearbyMock.mockResolvedValue(mixed);

    const { stopsByDay } = await run({ ...calm, sunsetMinute: 16 * 60 + 30 });

    for (const day of stopsByDay) {
      const order = day.map((s) =>
        String(s.placeId).startsWith("park") ? "park" : "indoor",
      );
      expect(
        order.indexOf("indoor") === -1 ||
          order.lastIndexOf("park") < order.indexOf("indoor"),
      ).toBe(true);
    }
  });
});

// 季節限定 (seasonalHighlights.ts): the highlights go on their day, and only there.
describe("generateThemedDayStops — seasonal day", () => {
  const highlight = (id: string, lat: number): PlaceCandidate => ({
    ...POOL[0],
    name: id,
    placeId: id,
    lat,
    types: ["park"],
  });
  // Far from the popular pool, so nothing but the reservation would put them on day 2.
  const ginkgo = highlight("ginkgo", 35.74);
  const garden = highlight("garden", 35.741);
  const moderate = { ...NEUTRAL_PREFERENCE_INTENT, pace: "moderate" as const };

  it("puts the highlights on the seasonal day and nowhere else", async () => {
    const { stopsByDay, themeByDay } = await generateThemedDayStops(
      "東京",
      3,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [],
      [undefined, [ginkgo, garden], undefined],
    );

    const ids = stopsByDay.map((day) => day.map((s) => String(s.placeId)));
    expect(ids[1]).toEqual(expect.arrayContaining(["ginkgo", "garden"]));
    expect([...ids[0], ...ids[2]]).not.toContain("ginkgo");
    expect(themeByDay[1]).toBeUndefined();
  });

  it("goes to a far-off highlight first and comes back, not the other way round", async () => {
    // 大阪: 大阪城 → 阿倍野 HARUKAS → 箕面公園, ending 20km out of town
    const minoo = highlight("minoo", 35.86); // ~20km north of the pool

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [],
      [undefined, [minoo]],
    );

    expect(stopsByDay[1][0].placeId).toBe("minoo");
    expect(stopsByDay[1].length).toBeGreaterThan(1);
  });

  it("keeps a day with an in-town highlight to its area, topped up around it", async () => {
    // 釜山大學 (6.8km out of town) shared its 賞楓 day with X the SKY, 11.6km away
    const university = highlight("university", 35.74); // ~6.7km north of the center
    const farOff = {
      ...POOL[0],
      name: "far-off",
      placeId: "far-off",
      lat: 35.68,
      lng: 139.86,
    }; // ~13km from it
    const around = Array.from({ length: 4 }, (_, i) => ({
      ...POOL[0],
      name: `around${i}`,
      placeId: `around${i}`,
      lat: 35.742 + i * 0.001,
      lng: 139.762,
    }));
    nearbyMock.mockImplementation(
      async (_c: unknown, _k: unknown, types: string[], radius: number) =>
        radius === 3000
          ? around
          : types.includes("tourist_attraction")
            ? [farOff]
            : [],
    );

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [],
      [undefined, [university]],
    );

    const ids = stopsByDay[1].map((s) => String(s.placeId));
    expect(ids).toContain("university");
    expect(ids).not.toContain("far-off");
    expect(ids.some((id) => id.startsWith("around"))).toBe(true);
  });

  it("keeps them on an indoor-first trip, which the traveler left 季節限定 on for", async () => {
    const museums = Array.from({ length: 20 }, (_, i) => ({
      ...POOL[i],
      types: ["tourist_attraction", "museum"],
    }));
    nearbyMock.mockResolvedValue(museums);

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      { ...moderate, indoorFirst: true },
      undefined,
      undefined,
      0,
      [],
      [undefined, [ginkgo, garden]],
    );

    expect(stopsByDay[1].map((s) => String(s.placeId))).toEqual(
      expect.arrayContaining(["ginkgo", "garden"]),
    );
  });
});

describe("generateThemedDayStops — must-see places (ADR-0037)", () => {
  const moderate = { ...NEUTRAL_PREFERENCE_INTENT, pace: "moderate" as const };
  // Out of the pool and away from it, so only being kept for the day brings it in.
  const kiyomizu: PlaceCandidate = {
    ...POOL[0],
    name: "kiyomizu",
    placeId: "kiyomizu",
    lat: 35.72,
    types: ["tourist_attraction", "place_of_worship"],
  };
  const dayStops = (
    mustSeeByDay: (PlaceCandidate[] | undefined)[],
    seasonal: (PlaceCandidate[] | undefined)[] = [],
  ) =>
    generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [],
      seasonal,
      [],
      new Set(),
      [],
      mustSeeByDay,
    );

  it("plans it as an ordinary stop on its day, with other places", async () => {
    const { stopsByDay } = await dayStops([undefined, [kiyomizu]]);
    const ids = stopsByDay.map((day) => day.map((s) => String(s.placeId)));
    expect(ids[1]).toContain("kiyomizu");
    expect(ids[1].length).toBeGreaterThan(1);
    expect(ids[0]).not.toContain("kiyomizu");
    const stop = stopsByDay[1].find((s) => s.placeId === "kiyomizu")!;
    expect(stop.duration_minutes).toBeLessThan(480);
  });

  it("shares a seasonal day with its highlights", async () => {
    const ginkgo = {
      ...kiyomizu,
      name: "ginkgo",
      placeId: "ginkgo",
      lat: 35.721,
      types: ["park"],
    };
    const { stopsByDay } = await dayStops(
      [undefined, [kiyomizu]],
      [undefined, [ginkgo]],
    );
    expect(stopsByDay[1].map((s) => String(s.placeId))).toEqual(
      expect.arrayContaining(["kiyomizu", "ginkgo"]),
    );
  });

  it("changes nothing without any", async () => {
    const without = await dayStops([]);
    const empty = await dayStops([undefined, undefined]);
    expect(empty.stopsByDay.map((d) => d.map((s) => s.placeId))).toEqual(
      without.stopsByDay.map((d) => d.map((s) => s.placeId)),
    );
  });
});

// 固定行程: the booked time is locked and the day is planned around it.
describe("generateThemedDayStops — fixed events", () => {
  const concertStop = {
    id: "concert",
    name: "東京巨蛋",
    lat: 35.7056,
    lng: 139.7519,
    fixedEvent: { type: "concert", startTime: "15:00", endTime: "18:00" },
  };
  const concert = {
    block: { startMinute: 15 * 60, endMinute: 18 * 60 },
    stop: concertStop,
  };
  const moderate = { ...NEUTRAL_PREFERENCE_INTENT, pace: "moderate" as const };

  it("slots the event in by time, after the stops that fit before it", async () => {
    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [[concert]],
    );

    const day = stopsByDay[0];
    expect(day[day.length - 1].id).toBe("concert");
    expect(day.length).toBeGreaterThan(1);
  });

  // #311: an evening seasonal sight came after the stop marked 「今天的最後一站。」
  it("doesn't call a stop the day's last when the event comes after it", async () => {
    const evening = {
      block: { startMinute: 19 * 60, endMinute: 21 * 60 },
      stop: {
        ...concertStop,
        fixedEvent: { type: "concert", startTime: "19:00", endTime: "21:00" },
      },
    };
    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [[evening]],
    );

    const day = stopsByDay[0];
    expect(day.at(-1)?.id).toBe("concert");
    expect(day.length).toBeGreaterThan(2);
    expect(
      day.filter((s) => String(s.description ?? "").includes(LAST_STOP_NOTE)),
    ).toEqual([]);
  });

  it("leaves fewer stops on a day with an event than on a free one", async () => {
    const free = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      moderate,
    );
    const withConcert = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [[concert]],
    );

    // Minus the event itself.
    expect(withConcert.stopsByDay[0].length - 1).toBeLessThan(
      free.stopsByDay[0].length,
    );
  });

  it("works out transport to and from the event in its place in the day", async () => {
    await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      moderate,
      undefined,
      undefined,
      0,
      [[concert]],
    );

    const points = distancesMock.mock.calls[0][0] as Array<{ id: string }>;
    expect(points[points.length - 1].id).toBe("concert");
  });
});

describe("generateDepartureDayStops — fixed events", () => {
  it("still shows a booked lunch on a return day with no time for anything else", async () => {
    const lunch = {
      block: { startMinute: 12 * 60, endMinute: 13 * 60 },
      stop: { id: "booked", name: "Booked" },
    };

    // An 11:00 flight leaves no time for stops.
    const stops = await generateDepartureDayStops(
      "東京",
      "JPY",
      "11:00",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
      [],
      undefined,
      [lunch],
    );

    expect(stops.map((s) => s.id)).toEqual(["booked"]);
  });
});

// 2d-2: a show on the day the trip moves to its city.
describe("generateTransitDayStops — fixed events", () => {
  const transitPlan = (arrivalTime: string) =>
    mockTransitPlan({ name: "搭新幹線", duration_minutes: 150 }, arrivalTime);
  const show = {
    block: { startMinute: 15 * 60, endMinute: 18 * 60 },
    stop: { id: "show", name: "大阪城ホール", lat: 34.6939, lng: 135.5338 },
  };

  it("plans the arrival stops around the show and puts it in its place", async () => {
    transitPlan("11:00");

    const stops = await generateTransitDayStops(
      "東京",
      "大阪",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
      [],
      [show],
    );

    expect(stops[0]).toMatchObject({ name: "搭新幹線", kind: "transit" });
    expect(stops[stops.length - 1].id).toBe("show");
  });

  it("still shows the event when the train arrives too late for anything else", async () => {
    transitPlan("17:30");
    // A 19:00 show, arriving 30 minutes early.
    const evening = {
      ...show,
      block: { startMinute: 18 * 60 + 30, endMinute: 21 * 60 + 30 },
    };

    const stops = await generateTransitDayStops(
      "東京",
      "大阪",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
      [],
      [evening],
    );

    expect(stops.map((s) => s.name)).toEqual(["搭新幹線", "大阪城ホール"]);
  });
});

// Back from 箱根, an intensive day's arrival stops crossed 東京 leg after leg
// (皇居 → 台場 → 東京巨蛋, up to 8.7km): they now keep to one area like a
// sightseeing day, topped up around the first place when short.
describe("generateTransitDayStops — arrival stops kept to one area", () => {
  const place = (
    id: string,
    lat: number,
    lng: number,
    rating = 4.5,
  ): PlaceCandidate => ({
    name: id,
    placeId: id,
    lat,
    lng,
    address: "addr",
    rating,
    priceLevel: null,
    types: ["tourist_attraction", "park"],
  });
  const center = Array.from({ length: 3 }, (_, i) =>
    place(`center${i}`, 35.68 + i * 0.002, 139.76),
  );
  const farOff = place("far-off", 35.68, 139.86); // ~9km east
  const aroundSeed = Array.from({ length: 4 }, (_, i) =>
    place(`around${i}`, 35.684 + i * 0.001, 139.762, 4.0),
  );
  const arriveAt = (arrivalTime: string) =>
    mockTransitPlan({ name: "搭浪漫特快", duration_minutes: 90 }, arrivalTime);

  it("doesn't cross town for an arrival stop, and tops up near the first one", async () => {
    nearbyMock.mockImplementation(
      async (_c: unknown, _k: unknown, types: string[], radius: number) => {
        if (radius === 3000) return aroundSeed;
        return types.includes("tourist_attraction") ? [...center, farOff] : [];
      },
    );
    arriveAt("10:00");

    const stops = await generateTransitDayStops(
      "箱根",
      "東京",
      "JPY",
      undefined,
      { ...NEUTRAL_PREFERENCE_INTENT, pace: "intensive" },
    );

    const ids = stops.map((s) => String(s.placeId ?? ""));
    expect(ids).not.toContain("far-off");
    expect(nearbyMock.mock.calls.some((c) => c[3] === 3000)).toBe(true);
    expect(ids.some((id) => id.startsWith("around"))).toBe(true);
  });

  it("doesn't look again when the arrival stops are already enough", async () => {
    const plenty = Array.from({ length: 20 }, (_, i) =>
      place(`spot${i}`, 35.68 + i * 0.001, 139.76),
    );
    nearbyMock.mockImplementation(
      async (_c: unknown, _k: unknown, types: string[], radius: number) =>
        radius === 3000
          ? aroundSeed
          : types.includes("tourist_attraction")
            ? plenty
            : [],
    );
    arriveAt("14:00");

    await generateTransitDayStops(
      "箱根",
      "東京",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(nearbyMock.mock.calls.some((c) => c[3] === 3000)).toBe(false);
  });
});

// 自駕: the car goes back at the airport after the last day's stops.
describe("generateDepartureDayStops — returning the rental car", () => {
  it("ends with the car return, 30 minutes before the airport buffer", async () => {
    const returnStop = (minute: number) => ({
      id: "return",
      name: "機場還車",
      startedAt: minute,
    });

    // 17:00 flight: stops end by 13:30, then the car goes back.
    const stops = await generateDepartureDayStops(
      "東京",
      "JPY",
      "17:00",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
      [],
      undefined,
      [],
      returnStop,
    );

    expect(stops[stops.length - 1]).toMatchObject({
      id: "return",
      startedAt: 13 * 60 + 30,
    });
    expect(stops.length).toBeGreaterThan(1);
  });
});

describe("generateTransitDayStops — 自駕", () => {
  it("tells the transit-day planner the traveler drives between cities", async () => {
    mockTransitPlan({ name: "開車前往大阪", duration_minutes: 300 }, "19:00");

    await generateTransitDayStops("東京", "大阪", "JPY", undefined, {
      ...NEUTRAL_PREFERENCE_INTENT,
      selfDrive: true,
    });

    expect(llmRequests(generateObject)[0].system).toContain("【旅客自駕】");
  });

  it("keeps both cities, which the traveler can type, out of the system prompt", async () => {
    mockTransitPlan({ name: "搭電車", duration_minutes: 60 }, "12:00");

    await generateTransitDayStops(
      "測試市",
      "目的市",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    const [req] = llmRequests(generateObject);
    expectOnlyAsUserData(req, "測試市");
    expectOnlyAsUserData(req, "目的市");
  });

  it("keeps both cities out of the system prompt of the pure-LLM fallback too", async () => {
    // No sights in the arrival city: the scheduler gives up after planning
    // the ride, and the fallback plans the whole day.
    nearbyMock.mockResolvedValue([]);
    mockTransitPlan({ name: "搭電車", duration_minutes: 60 }, "10:00");
    generateObject.mockImplementationOnce(
      replyWith(mockTransitDayStopsReply("測試市", "目的市")),
    );

    await generateTransitDayStops(
      "測試市",
      "目的市",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    const requests = llmRequests(generateObject);
    expect(requests).toHaveLength(2);
    expectOnlyAsUserData(requests[1], "測試市");
    expectOnlyAsUserData(requests[1], "目的市");
  });

  it("says nothing about driving for public transport", async () => {
    mockTransitPlan({ name: "搭新幹線", duration_minutes: 150 }, "19:00");

    await generateTransitDayStops(
      "東京",
      "大阪",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(llmRequests(generateObject)[0].system).not.toContain("【旅客自駕】");
  });
});

// Story: back from 名護 to an OKA trip's 「沖繩」, the ride went to 沖繩市, "formerly
// 古宇利沖繩市" (#734).
describe("generateTransitDayStops — the ride's own text", () => {
  const ride = (from: string, to: string) =>
    generateTransitDayStops(
      from,
      to,
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

  it.each([
    ["名護", "沖繩", "名護", "那霸"],
    ["沖繩", "名護", "那霸", "名護"],
  ])(
    "asks for the ride %s → %s as %s → %s, in the fallback too",
    async (from, to, askedFrom, askedTo) => {
      nearbyMock.mockResolvedValue([]);
      mockTransitPlan({ name: "搭巴士", duration_minutes: 120 }, "11:00");
      generateObject.mockImplementationOnce(
        replyWith(mockTransitDayStopsReply(from, to)),
      );

      await ride(from, to);

      const requests = llmRequests(generateObject);
      expect(requests).toHaveLength(2);
      for (const req of requests) {
        expectOnlyAsUserData(req, askedFrom);
        expectOnlyAsUserData(req, askedTo);
        expect(req.user).not.toContain("沖繩");
      }
    },
  );

  it("forbids place-name trivia, roads and city-only trains in both prompts", async () => {
    nearbyMock.mockResolvedValue([]);
    mockTransitPlan({ name: "搭電車", duration_minutes: 30 }, "10:00");
    generateObject.mockImplementationOnce(
      replyWith(mockTransitDayStopsReply("大阪", "京都")),
    );

    await ride("大阪", "京都");

    const requests = llmRequests(generateObject);
    expect(requests).toHaveLength(2);
    for (const req of requests) {
      expect(req.system).toContain("不寫地名的由來、舊名或別名");
      expect(req.system).toContain("不寫走哪條路、經過哪裡");
      expect(req.system).toContain("不確定的站名不寫");
      expect(req.system).toContain("只寫一種走法，不列替代選項");
    }
  });
});

// Story: leaving 小樽 after two days there, the morning went back to 小樽運河.
describe("generateTransitDayStops — places already visited", () => {
  // prepStops is a field the planner no longer asks for, in case the model writes it anyway.
  const plan = (prepStops: { name: string }[]) =>
    generateObject.mockImplementationOnce(
      replyWith({
        prepStops: prepStops.map((s) => ({
          ...s,
          description: "d",
          duration_minutes: 30,
          time_of_day: "morning",
        })),
        transitStop: {
          name: "搭乘JR快速列車前往札幌",
          description: "d",
          duration_minutes: 40,
          time_of_day: "morning",
          transport_from_prev: "約 40 分鐘",
          estimated_cost: 0,
        },
        arrivalTime: "19:00",
      }),
    );

  it("keeps the visited places, Google's names, out of the planner's prompt (ADR-0008)", async () => {
    plan([]);

    await generateTransitDayStops(
      "小樽",
      "札幌",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
      [],
      [],
      [googleName("小樽運河")],
    );

    expectNoGoogleContent(...capturedPrompts(generateObject));
  });

  // ADR-0009: the morning before the ride is breakfast from the meal picks,
  // not stops the model names with no place behind them.
  it("plans no morning stops, even when the model still writes some", async () => {
    plan([{ name: "車站附近早餐" }]);

    const stops = await generateTransitDayStops(
      "小樽",
      "札幌",
      "JPY",
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
      [],
      [],
      ["小樽運河"],
    );

    expect(stops[0]).toMatchObject({
      name: "搭乘JR快速列車前往札幌",
      kind: "transit",
    });
    expect(stops.map((s) => s.name)).not.toContain("車站附近早餐");
  });
});

describe("withoutRevisits", () => {
  it("matches by name either way, ignoring spaces and brackets, but not one-character names", () => {
    const stops = [
      { name: "小樽運河 散步" },
      { name: "運河" },
      { name: "早餐" },
      { name: "茶" },
    ];
    expect(
      withoutRevisits(stops, ["小樽運河", "茶"]).map((s) => s.name),
    ).toEqual(["早餐", "茶"]);
  });
});

// 親子: the day winds down at 17:00, an hour before everyone else's.
describe("generateDayStops — with children", () => {
  it("ends the day by 17:00", async () => {
    const kidsIntent = {
      ...NEUTRAL_PREFERENCE_INTENT,
      pace: "intensive" as const,
      kids: true,
    };
    const kidsDays = await generateDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      kidsIntent,
    );
    const usual = await generateDayStops("東京", 1, "JPY", [], undefined, {
      ...kidsIntent,
      kids: undefined,
    });

    expect(kidsDays[0].length).toBeLessThan(usual[0].length);
  });
});

describe("親子 helpers", () => {
  it("drops 小酌 for a trip with children, even if 酒 was sent", async () => {
    const { mealPreferencesOf } = await import("./itineraryCityGen");
    const prefs = mealPreferencesOf(
      { ...NEUTRAL_PREFERENCE_INTENT, kids: true },
      ["coffee", "alcohol"],
    );
    expect(prefs).toMatchObject({ drinks: ["coffee"], kids: true });
    expect(
      mealPreferencesOf(NEUTRAL_PREFERENCE_INTENT, ["alcohol"]).drinks,
    ).toEqual(["alcohol"]);
  });

  it("puts places Google says suit children first, keeps the unknown, drops the ruled out", async () => {
    const { childFriendlyFirst } = await import("./itineraryCityGen");
    const [a, b, c, d] = POOL;
    const ordered = childFriendlyFirst([
      a, // says nothing
      { ...b, menuForChildren: true },
      { ...c, goodForChildren: false, menuForChildren: false }, // Ramen Kamo to Negi
      { ...d, goodForChildren: false, menuForChildren: true }, // 一蘭: not "for children", but has a kids' menu
    ]);
    expect(ordered.map((p) => p.placeId)).toEqual([
      b.placeId,
      d.placeId,
      a.placeId,
    ]);
  });

  it("ends a day with children at 17:00", async () => {
    const { dayEndFor } = await import("./itineraryCityGen");
    expect(dayEndFor({ ...NEUTRAL_PREFERENCE_INTENT, kids: true })).toBe(
      17 * 60,
    );
    expect(dayEndFor(NEUTRAL_PREFERENCE_INTENT)).toBe(18 * 60);
  });
});

// 長輩 (plan 1.5).
describe("generateThemedDayStops — with older relatives", () => {
  it("prefers a sight with an accessible entrance over an equally rated one", async () => {
    // the same rating and spot as the first plain place, listed last; only the entrance differs
    const plain = POOL.slice(0, 10).map((p) => ({ ...p, rating: 4.5 }));
    const accessible = {
      ...POOL[0],
      placeId: "ramp",
      name: "Ramp",
      rating: 4.5,
      accessibleEntrance: true,
    };
    nearbyMock.mockResolvedValue([...plain, accessible]);
    const seniors = {
      ...NEUTRAL_PREFERENCE_INTENT,
      pace: "relaxed" as const,
      seniors: true,
    };

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      seniors,
    );

    expect(stopsByDay[0].map((s) => s.placeId)).toContain("ramp");
  });

  it("ends the day at 17:00 like a trip with children", async () => {
    const { dayEndFor } = await import("./itineraryCityGen");
    expect(dayEndFor({ ...NEUTRAL_PREFERENCE_INTENT, seniors: true })).toBe(
      17 * 60,
    );
  });
});

describe("generateTransitDayStops — 國內", () => {
  it("tells the planner about Taiwan's trains and the islands", async () => {
    mockTransitPlan({ name: "搭高鐵前往高雄", duration_minutes: 30 }, "19:00");

    await generateTransitDayStops("台南", "高雄", "TWD", undefined, {
      ...NEUTRAL_PREFERENCE_INTENT,
      domestic: true,
    });

    const system = llmRequests(generateObject)[0].system;
    expect(system).toContain("【台灣國內旅遊】");
    expect(system).not.toContain("【旅客自駕】");
  });

  it("drives the traveler's own car, with no rental", async () => {
    mockTransitPlan({ name: "開車前往高雄", duration_minutes: 60 }, "19:00");

    await generateTransitDayStops("台南", "高雄", "TWD", undefined, {
      ...NEUTRAL_PREFERENCE_INTENT,
      domestic: true,
      selfDrive: true,
    });

    expect(llmRequests(generateObject)[0].system).toContain(
      "【旅客開自己的車】",
    );
  });
});

// 坐船到鄰島 (plan/island-trips.md): the transit day's boat comes from the island data, not the LLM.
describe("islandHopPlan", () => {
  it("takes the morning boat, then the day on the new island", () => {
    const plan = islandHopPlan("馬祖", "東引", 9 * 60);
    expect(plan?.transitStop).toMatchObject({
      name: "從南竿前往東引",
      duration_minutes: 150,
    });
    expect(plan?.transitStop.description).toBe(
      "從南竿福澳港搭船約 120 分（估計）。出發前確認船班，會依季節和海象調整；船班少，也先確認回程的船",
    );
    expect(plan?.arrivalMinute).toBe(9 * 60 + 150);
    expect(plan?.transitStop.kind).toBe("transit");
  });

  it("is no plan between towns on land", () => {
    expect(islandHopPlan("台南", "高雄", 9 * 60)).toBeNull();
  });
});

// 自駕: a hop under 1km as the crow flies came out 「步行約 29 分鐘」 on 南竿's winding roads.
describe("generateDayStops — a long walk for a self-driver", () => {
  it("drives a hop that would be a long walk", async () => {
    type Leg = { mode: string; durationSeconds: number; estimated: boolean };
    const fetchLegs = distancesMock as unknown as ReturnType<
      typeof vi.fn<
        (
          stops: unknown[],
          pickMode: (km: number) => string,
        ) => Promise<(Leg | null)[]>
      >
    >;
    fetchLegs.mockImplementation(async (stops, pickMode) =>
      stops
        .slice(1)
        .map(() =>
          pickMode(0.1) === "driving"
            ? { mode: "driving", durationSeconds: 300, estimated: false }
            : { mode: "walking", durationSeconds: 29 * 60, estimated: false },
        ),
    );

    await generateDayStops("東京", 1, "JPY", [], undefined, {
      ...NEUTRAL_PREFERENCE_INTENT,
      selfDrive: true,
    });

    const reDriven = fetchLegs.mock.calls.filter(
      ([stops, pickMode]) => stops.length === 2 && pickMode(0.1) === "driving",
    );
    expect(reDriven.length).toBeGreaterThan(0);
    fetchLegs.mockReset();
    fetchLegs.mockImplementation(async (stops) =>
      stops.slice(1).map(() => null),
    );
  });
});

// 離島 without a car (plan/island-trips.md): the bus barely runs, so past a walk it's a taxi.
describe("generateDayStops — on an island without a car", () => {
  type Leg = { mode: string; durationSeconds: number; estimated: boolean };
  const fetchLegs = distancesMock as unknown as ReturnType<
    typeof vi.fn<
      (
        stops: unknown[],
        pickMode: (km: number) => string,
      ) => Promise<(Leg | null)[]>
    >
  >;

  it("takes a taxi where it would take the bus, and for a long walk", async () => {
    fetchLegs.mockImplementation(async (stops, pickMode) =>
      stops
        .slice(1)
        .map(() =>
          pickMode(0.1) === "driving"
            ? { mode: "driving", durationSeconds: 300, estimated: false }
            : { mode: "walking", durationSeconds: 39 * 60, estimated: false },
        ),
    );

    await generateDayStops(
      "馬祖",
      1,
      "TWD",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    const [, pickMode] = fetchLegs.mock.calls[0];
    expect(pickMode(0.5)).toBe("walking");
    expect(pickMode(3)).toBe("driving"); // a taxi, not 「搭乘大眾運輸」
    expect(
      fetchLegs.mock.calls.some(
        ([stops, mode]) => stops.length === 2 && mode(0.1) === "driving",
      ),
    ).toBe(true);
    fetchLegs.mockReset();
    fetchLegs.mockImplementation(async (stops) =>
      stops.slice(1).map(() => null),
    );
  });

  it("keeps the bus on the mainland", async () => {
    await generateDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(distancesMock.mock.calls[0][1](3)).toBe("transit");
  });
});

// 購物 (2026-10-11): what the traveler wants to buy, a shop for each on the shopping day.
describe("generateThemedDayStops — 想買什麼", () => {
  const shop = (name: string, type: string, i: number): PlaceCandidate => ({
    ...POOL[0],
    name,
    placeId: name,
    lat: 35.69 + i * 0.01,
    lng: 139.7 + i * 0.01,
    types: [type, "store"],
  });
  const shopping = {
    ...NEUTRAL_PREFERENCE_INTENT,
    interestBoost: ["shopping"],
  };

  it("keeps a shop for each thing wanted on the shopping day, which stays 購物散策", async () => {
    nearbyMock.mockResolvedValue(POOL);
    textMock.mockImplementation(async (query: string) =>
      query.endsWith("家電")
        ? [shop("Bic Camera 有樂町", "electronics_store", 1)]
        : query.endsWith("文具")
          ? [shop("伊東屋", "home_goods_store", 3)]
          : [],
    );

    const { stopsByDay, themeByDay } = await generateThemedDayStops(
      "東京",
      2,
      "JPY",
      [],
      undefined,
      {
        ...shopping,
        shoppingWants: ["家電", "文具"],
      },
    );

    const day = stopsByDay[0].map((s) => s.name);
    expect(day).toEqual(
      expect.arrayContaining(["Bic Camera 有樂町", "伊東屋"]),
    );
    expect(themeByDay[0]).toBe("shopping");
    expect(textMock.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining([
        "東京 家電",
        "東京 文具",
        "東京 商店街",
        "東京 outlet",
      ]),
    );
  });

  it("takes a shop with a café in it, but not a restaurant or a hotel", async () => {
    nearbyMock.mockResolvedValue(POOL);
    // 「東京 文具」 as Google answered: 伊東屋 is typed a café first.
    textMock.mockImplementation(async (query: string) =>
      query.endsWith("文具")
        ? [
            { ...shop("文具ホテル", "hotel", 1), types: ["hotel", "lodging"] },
            {
              ...shop("文具食堂", "japanese_restaurant", 2),
              types: ["japanese_restaurant"],
            },
            {
              ...shop("銀座 伊東屋 本店", "cafe", 3),
              types: ["cafe", "art_gallery", "store"],
            },
          ]
        : [],
    );

    const { stopsByDay } = await generateThemedDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      { ...shopping, shoppingWants: ["文具"] },
    );

    expect(stopsByDay[0].map((s) => s.name)).toContain("銀座 伊東屋 本店");
  });

  it("searches 老街 rather than 商店街 at home", async () => {
    nearbyMock.mockResolvedValue(POOL);

    await generateThemedDayStops("台南", 1, "TWD", [], undefined, {
      ...shopping,
      domestic: true,
    });

    const queries = textMock.mock.calls.map((c) => c[0]);
    expect(queries).toContain("台南 老街");
    expect(queries).not.toContain("台南 商店街");
  });
});

describe("a day's legs", () => {
  it("works the legs out once, with the last stop marked", async () => {
    const [day] = await generateDayStops(
      "東京",
      1,
      "JPY",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    expect(day.length).toBeGreaterThan(1);
    expect(distancesMock).toHaveBeenCalledTimes(1);
    expect(day.at(-1)?.description).toBe(LAST_STOP_NOTE);
    expect(day.slice(1, -1).every((s) => s.description === "")).toBe(true);
  });
});

describe("dayOrigin", () => {
  const lodging = { lat: 35.68, lng: 139.76 };
  const stop = (id: string, lat: number) => ({ id, lat, lng: 139.76 });
  const reserved = (ids: string[]) => (c: { id: string }) => ids.includes(c.id);

  it("starts from the lodging when no reserved place is far off", () => {
    const group = [stop("a", 35.69), stop("near-highlight", 35.7)]; // ~2km
    expect(dayOrigin(group, reserved(["near-highlight"]), lodging)).toEqual(
      lodging,
    );
  });

  it("starts from the furthest reserved place past 5km", () => {
    const group = [
      stop("a", 35.69),
      stop("far", 35.76),
      stop("further", 35.86),
    ];
    expect(dayOrigin(group, reserved(["far", "further"]), lodging)).toEqual({
      lat: 35.86,
      lng: 139.76,
    });
  });

  it("ignores a far place that isn't reserved", () => {
    const group = [stop("a", 35.69), stop("far", 35.86)];
    expect(dayOrigin(group, reserved([]), lodging)).toEqual(lodging);
  });
});

// 釜山: City Hall is halfway between 南浦洞 and 海雲台, and 甘川洞文化村,
// 太宗台 and 海東龍宮寺 were all past the 10 km circle around it.
describe("a city with several sight areas", () => {
  const at = (id: string, lat: number, lng: number): PlaceCandidate => ({
    ...POOL[0],
    name: id,
    placeId: id,
    lat,
    lng,
  });
  const nampo = { lat: 35.0985, lng: 129.03 };
  const haeundae = { lat: 35.1587, lng: 129.1604 };

  it("looks for sights around each area and plans from all of them", async () => {
    sightAreasMock.mockImplementation((city) =>
      city === "釜山" ? [nampo, haeundae] : undefined,
    );
    nearbyMock.mockImplementation(
      async (
        center: { lat: number },
        _k: unknown,
        types: string[],
        radius: number,
      ) => {
        if (
          radius !== 10000 ||
          !types.includes("tourist_attraction") ||
          types.length > 1
        )
          return [];
        return center.lat === nampo.lat
          ? Array.from({ length: 6 }, (_, i) =>
              at(`nampo${i}`, 35.0985 + i * 0.001, 129.03),
            )
          : Array.from({ length: 6 }, (_, i) =>
              at(`haeundae${i}`, 35.1587 + i * 0.001, 129.1604),
            );
      },
    );

    const days = await generateDayStops(
      "釜山",
      3,
      "KRW",
      [],
      undefined,
      NEUTRAL_PREFERENCE_INTENT,
    );

    const centers = nearbyMock.mock.calls
      .filter((c) => c[3] === 10000 && (c[2] as string[]).length === 1)
      .map((c) => c[0]);
    expect(centers).toEqual(expect.arrayContaining([nampo, haeundae]));
    const ids = days.flat().map((s) => String(s.placeId));
    expect(ids.some((id) => id.startsWith("nampo"))).toBe(true);
    expect(ids.some((id) => id.startsWith("haeundae"))).toBe(true);
  });
});

describe("interleavePools", () => {
  const at = (id: string): PlaceCandidate => ({
    ...POOL[0],
    name: id,
    placeId: id,
  });

  it("takes each pool's first, then each one's second, without repeats", () => {
    const merged = interleavePools([
      [at("a1"), at("shared"), at("a3")],
      [at("b1"), at("shared")],
      [at("c1")],
    ]);
    expect(merged.map((p) => p.placeId)).toEqual([
      "a1",
      "b1",
      "c1",
      "shared",
      "a3",
    ]);
  });
});
