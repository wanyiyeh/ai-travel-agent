import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  NearbyQuery,
  PlaceCandidate,
  PlaceSource,
} from "@/lib/placeSource";
import { haversineKm } from "@/lib/geo";
import { claudeSightScore } from "@/lib/osm/ranking";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";

// ADR-0049 (#593): on an OSM trip the city's best known sight takes over the
// stay's weakest day when the stay left it out, a day out that far allows for
// the way there and back.

const LODGING = { lat: 36.75, lng: 139.6 };
const KM = 0.009; // degrees of latitude
const at = (km: number) => ({ lat: LODGING.lat + km * KM, lng: LODGING.lng });

vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async () => LODGING,
  sightAreasFor: () => undefined,
}));
// Full replacement: the real module pulls in @/lib/db.
vi.mock("@/lib/distanceMatrix", async () => ({
  ...(await import("@/lib/geo")),
  ...(await import("@/lib/travelMode")),
  getDistancesForStopPairs: async (stops: unknown[]) =>
    stops.slice(1).map(() => null),
  describeTransport: () => "",
}));
let source: PlaceSource;
vi.mock("@/lib/requestSources", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/requestSources")>()),
  requestPlaceSource: () => source,
  requestPlaceSourceAssumingKey: () => source,
}));
const skeletonHours = vi.fn();
vi.mock("@/lib/scheduler/buildDaySkeleton", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/lib/scheduler/buildDaySkeleton")>();
  return {
    ...real,
    buildDaySkeleton: (
      ...args: Parameters<typeof real.buildDaySkeleton>
    ): ReturnType<typeof real.buildDaySkeleton> => {
      skeletonHours(args[1].dayStartMinute, args[1].dayEndMinute);
      return real.buildDaySkeleton(...args);
    },
  };
});

// The morning in the city being left is the LLM's (planTransitDay).
vi.mock("@/lib/llm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/llm")>()),
  generateObject: async () => ({
    transitStop: { name: "Train", duration_minutes: 120 },
    arrivalTime: "12:00",
  }),
}));

const {
  generateDepartureDayStops,
  generateThemedDayStops,
  generateTransitDayStops,
  SIGHTSEEING_DAY_END_MINUTE,
  dayStartFor,
} = await import("./itineraryCityGen");
const { estimateTransit } = await import("./transitEstimate");

function place(
  name: string,
  km: number,
  fame: number,
  extra: Partial<PlaceCandidate> = {},
): PlaceCandidate {
  return {
    name,
    placeId: `osm:${name}`,
    ...at(km),
    address: "",
    types: ["tourist_attraction"],
    fame,
    ...extra,
  };
}

const TOWN = [
  "Mill",
  "Bridge",
  "Clock",
  "Garden",
  "Tower",
  "Hall",
  "Pond",
  "Gate",
].map((name, i) => place(name, 0.2 + i * 0.1, 5 - i * 0.1));
const landmark = (extra: Partial<PlaceCandidate> = {}) =>
  place("Shrine", 8, 10, extra);
const NEAR_SHRINE = [place("Pagoda", 8.3, 4), place("Cedars", 8.6, 4)];

const nearby = vi.fn();
function useSource(name: "osm" | "google", places: PlaceCandidate[]) {
  // By popularity within the radius, as both sources answer.
  nearby.mockImplementation(async (q: NearbyQuery) =>
    places
      .filter(
        (p) =>
          p.types?.some((t) => q.types.includes(t)) &&
          haversineKm(q.coords.lat, q.coords.lng, p.lat, p.lng) * 1000 <=
            q.radiusM,
      )
      .slice(0, q.maxCount),
  );
  source = {
    name,
    nearby,
    searchText: async () => [],
  } as unknown as PlaceSource;
}

async function plan(
  days: number,
  {
    locked = [] as string[],
    ownTitleDays = new Set<number>(),
    interests = [] as string[],
    firstDayStart = undefined as number | undefined,
    mustSee = [] as (PlaceCandidate[] | undefined)[],
    seasonal = [] as (PlaceCandidate[] | undefined)[],
  } = {},
) {
  const result = await generateThemedDayStops(
    "日光",
    days,
    "JPY",
    locked,
    undefined,
    {
      ...NEUTRAL_PREFERENCE_INTENT,
      interestBoost: interests as never,
    },
    firstDayStart,
    LODGING,
    0,
    [],
    seasonal,
    [],
    ownTitleDays,
    Array.from({ length: days }, (_, i) => `2027-01-${18 + i}`),
    mustSee,
  );
  return {
    ...result,
    names: result.stopsByDay.map((stops) => stops.map((s) => s.name)),
  };
}

beforeEach(() => {
  nearby.mockReset();
  skeletonHours.mockReset();
});

describe("the city's best known sight on an OSM trip", () => {
  it("takes the day when it was left out, with the sights around it", async () => {
    useSource("osm", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const { names } = await plan(1);
    expect(names[0]).toContain("Shrine");
    expect(names[0].length).toBeGreaterThan(1);
    for (const name of names[0])
      expect(["Shrine", "Pagoda", "Cedars"]).toContain(name);
  });

  // #780: 愛丁堡's seasonal day lost the botanic garden, and kept the castle out.
  it("takes a seasonal day only when its highlight isn't on it after all", async () => {
    useSource("osm", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const planWith = async (openingHours: string) => {
      const { names } = await plan(1, {
        ownTitleDays: new Set([0]),
        seasonal: [[place("Blossoms", 0.3, 6, { openingHours })]],
      });
      return names[0];
    };
    const open = await planWith("Mo-Su 08:00-20:00");
    expect(open).toContain("Blossoms");
    expect(open).not.toContain("Shrine");
    expect(await planWith("Mo-Su 06:00-07:00")).toContain("Shrine");
  });

  it("takes only the weakest day, leaving the other as it was", async () => {
    useSource("osm", TOWN);
    const before = (await plan(2)).names;
    useSource("osm", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const after = (await plan(2)).names;
    expect(after.filter((day) => day.includes("Shrine"))).toHaveLength(1);
    expect(after[0]).toEqual(before[0]);
  });

  it("goes in on a themed day too, which then drops the theme", async () => {
    useSource("osm", [
      landmark({ types: ["tourist_attraction", "shinto_shrine"] }),
      ...TOWN.map((p) => ({ ...p, types: ["tourist_attraction", "park"] })),
      ...NEAR_SHRINE,
    ]);
    const { names, themeByDay } = await plan(1, { interests: ["nature"] });
    expect(names[0]).toContain("Shrine");
    expect(themeByDay).toEqual([undefined]);
  });

  it("changes nothing when it isn't much more famous", async () => {
    useSource("osm", [place("Shrine", 8, 6.5), ...TOWN, ...NEAR_SHRINE]);
    expect((await plan(1)).names[0]).not.toContain("Shrine");
  });

  it("changes nothing when it's closed that day", async () => {
    useSource("osm", [
      landmark({ openingHours: "Tu-Su 09:00-17:00; Mo off" }),
      ...TOWN,
      ...NEAR_SHRINE,
    ]);
    const { names } = await plan(1);
    expect(names[0]).not.toContain("Shrine");
  });

  it("changes nothing when it would be the day's only stop", async () => {
    useSource("osm", [landmark(), ...TOWN]);
    expect((await plan(1)).names[0]).not.toContain("Shrine");
  });

  it("changes nothing when it's already on the trip", async () => {
    const second = place("Falls", 8.2, claudeSightScore(8));
    useSource("osm", [landmark(), second, ...TOWN, ...NEAR_SHRINE]);
    const { names } = await plan(1, { locked: ["osm:Shrine"] });
    expect(names[0]).not.toContain("Falls");
  });

  // 清邁 (#613): 契迪龍寺 was planned, so 素帖寺, just as famous, never was.
  it("takes the day when another just as famous is already planned", async () => {
    const inTown = place("Cathedral", 0.1, 10);
    useSource("osm", [inTown, landmark(), ...TOWN, ...NEAR_SHRINE]);
    const { names } = await plan(2);
    expect(names.flat()).toContain("Cathedral");
    expect(names.filter((day) => day.includes("Shrine"))).toHaveLength(1);
  });

  it("takes the first of several left out, for one day only", async () => {
    useSource("osm", [
      place("Cathedral", 0.1, 10),
      landmark(),
      place("Fort", -8, 10),
      ...TOWN,
      ...NEAR_SHRINE,
      place("Moat", -8.3, 4),
    ]);
    const names = (await plan(3)).names.flat();
    expect(names).toContain("Cathedral");
    expect(names).toContain("Shrine");
    expect(names).not.toContain("Fort");
  });

  it("changes nothing when the one left out is less famous than the best", async () => {
    useSource("osm", [
      place("Cathedral", 0.1, 10),
      landmark({ fame: claudeSightScore(8) }),
      ...TOWN,
      ...NEAR_SHRINE,
    ]);
    expect((await plan(2)).names.flat()).not.toContain("Shrine");
  });

  // 徐尼格觀景台 and 皮拉圖斯山, a 9 each, out of 因特拉肯 and 琉森 (#779).
  it("takes the day for one Claude scored 9, far from the lodging only", async () => {
    const withShrineAt = (km: number) => [
      place("Cathedral", 0.1, 10),
      place("Shrine", km, claudeSightScore(9)),
      ...TOWN,
      place("Pagoda", km + 0.3, 4),
    ];
    useSource("osm", withShrineAt(8));
    const far = (await plan(2)).names;
    expect(far.flat()).toContain("Cathedral");
    expect(far.filter((day) => day.includes("Shrine"))).toHaveLength(1);
    useSource("osm", withShrineAt(-4.5));
    expect((await plan(2)).names.flat()).not.toContain("Shrine");
  });

  it("takes the more famous of two left out, whichever the pool has first", async () => {
    useSource("osm", [
      place("Cathedral", 0.1, 10),
      place("Fort", -8, claudeSightScore(9)),
      place("Moat", -8.3, 4),
      landmark(),
      ...TOWN,
      ...NEAR_SHRINE,
    ]);
    const names = (await plan(2)).names.flat();
    expect(names).toContain("Shrine");
    expect(names).not.toContain("Fort");
  });

  it("leaves a day planned around something else alone", async () => {
    useSource("osm", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const { names } = await plan(1, { ownTitleDays: new Set([0]) });
    expect(names[0]).not.toContain("Shrine");
  });
});

// 河內 (#632): the arrival day's only sight shut before the visit would end, so
// the day was empty, and it was the only one a missing landmark was tried on.
describe("a day left empty by opening hours on an OSM trip", () => {
  const NOON_ARRIVAL = 13 * 60 + 45;
  const museum = place("Museum", 0.1, 8, {
    types: ["museum", "tourist_attraction"],
    openingHours: "Mo-Su 08:00-17:00",
  });

  it("gets a best known sight the stay left out, even alone", async () => {
    useSource("osm", [museum, place("Temple", 4, 10), ...TOWN]);
    const { names } = await plan(1, { firstDayStart: NOON_ARRIVAL });
    expect(names[0]).toEqual(["Temple"]);
  });

  it("gets another open sight when no landmark is missing", async () => {
    useSource("osm", [{ ...museum, fame: 10 }, ...TOWN]);
    const { names } = await plan(1, { firstDayStart: NOON_ARRIVAL });
    expect(names[0]).toHaveLength(1);
    expect(TOWN.map((p) => p.name)).toContain(names[0][0]);
  });

  it("stays empty when it's planned around something else", async () => {
    useSource("osm", [museum, place("Temple", 4, 10), ...TOWN]);
    const { names } = await plan(1, {
      firstDayStart: NOON_ARRIVAL,
      ownTitleDays: new Set([0]),
    });
    expect(names[0]).toEqual([]);
  });
});

describe("a best known sight that can't go on the weakest day", () => {
  it("goes on the next weakest", async () => {
    useSource("osm", [
      landmark({ openingHours: "Tu off; We-Mo 08:00-18:00" }),
      ...TOWN,
      ...NEAR_SHRINE,
    ]);
    const { names } = await plan(2); // Monday, then Tuesday, the weaker one.
    expect(names[0]).toContain("Shrine");
    expect(names[1]).not.toContain("Shrine");
  });

  // 胡志明紀念堂 shuts at 10:30, before a visit could end.
  it("gives way to one just as famous that fits", async () => {
    useSource("osm", [
      place("Mausoleum", -8, 10, { openingHours: "Mo-Su 07:30-10:30" }),
      landmark(),
      ...TOWN,
      ...NEAR_SHRINE,
    ]);
    const { names } = await plan(1);
    expect(names[0]).toContain("Shrine");
  });
});

describe("a day far from the lodging", () => {
  it("starts later and ends earlier, by the way there and back", async () => {
    useSource("osm", [landmark(), ...NEAR_SHRINE]);
    const { names } = await plan(1);
    expect(names[0]).toContain("Shrine");
    const [start, end] = skeletonHours.mock.lastCall!;
    const out = estimateTransit(8).durationSeconds / 60;
    expect(start).toBe(dayStartFor(NEUTRAL_PREFERENCE_INTENT) + out);
    expect(end).toBeLessThanOrEqual(SIGHTSEEING_DAY_END_MINUTE - out);
  });

  it("keeps the usual hours near the lodging", async () => {
    useSource("osm", TOWN);
    await plan(1);
    expect(skeletonHours.mock.calls).toEqual([
      [dayStartFor(NEUTRAL_PREFERENCE_INTENT), SIGHTSEEING_DAY_END_MINUTE],
    ]);
  });
});

// 河內 (#656): 奎文閣 is inside 文廟, and was planned on another day.
describe("a sight inside another", () => {
  const temple = place("Temple", 0.1, 9);
  const pavilion = place("Pavilion", 0.15, 8, {
    containingPlaceIds: ["osm:Temple"],
  });

  it("gets no stop of its own", async () => {
    useSource("osm", [temple, pavilion, ...TOWN]);
    const names = (await plan(3)).names.flat();
    expect(names).toContain("Temple");
    expect(names).not.toContain("Pavilion");
  });

  it("gets none either once the other is on the trip", async () => {
    // Too few sights left to fill the days, so the pool is topped up too.
    useSource("osm", [temple, pavilion, ...TOWN.slice(0, 2)]);
    const names = (await plan(2, { locked: ["osm:Temple"] })).names.flat();
    expect(names).toContain("Mill");
    expect(names).not.toContain("Pavilion");
  });

  it("is a stop when the other isn't around", async () => {
    useSource("osm", [pavilion, ...TOWN]);
    expect((await plan(3)).names.flat()).toContain("Pavilion");
  });

  it("is a stop when it is a must-see place", async () => {
    useSource("osm", [temple, pavilion, ...TOWN]);
    const names = (await plan(2, { mustSee: [[pavilion]] })).names.flat();
    expect(names).toContain("Pavilion");
  });

  it("stays a must-see stop when the other is on the trip already", async () => {
    useSource("osm", [temple, pavilion, ...TOWN]);
    const { names } = await plan(2, {
      locked: ["osm:Temple"],
      mustSee: [[pavilion]],
    });
    expect(names.flat()).toContain("Pavilion");
  });
});

// 愛丁堡 and 倫敦 (#798): a short stay's time in town is mostly the day it
// arrives and the day it leaves, and neither looked for what was left out.
describe("the day of a return flight or of changing cities (#798)", () => {
  const MONDAY = "2027-01-18";
  const returnDay = async (locked: string[] = []) =>
    (
      await generateDepartureDayStops(
        "日光",
        "JPY",
        undefined,
        undefined,
        NEUTRAL_PREFERENCE_INTENT,
        locked,
        LODGING,
        [],
        undefined,
        undefined,
        0,
        undefined,
        MONDAY,
      )
    ).map((s) => s.name);
  const arrivalDay = async (
    locked: string[] = [],
    fullDaysAfter: number | undefined = 0,
  ) =>
    (
      await generateTransitDayStops(
        "東京",
        "日光",
        "JPY",
        undefined,
        NEUTRAL_PREFERENCE_INTENT,
        locked,
        [],
        [],
        undefined,
        MONDAY,
        false,
        fullDaysAfter,
      )
    )
      .slice(1) // The way there.
      .map((s) => s.name);
  // Further from the lodging than the town's sights, which outscore it.
  const castle = (extra: Partial<PlaceCandidate> = {}) =>
    place("Castle", 4.5, 10, extra);

  for (const [day, planDay] of [
    ["return", returnDay],
    ["arrival", arrivalDay],
  ] as const) {
    it(`has a best known sight the trip left out on the ${day} day`, async () => {
      useSource("osm", TOWN);
      const before = await planDay();
      useSource("osm", [castle(), ...TOWN]);
      const after = await planDay();
      expect(after).toContain("Castle");
      expect(after.length).toBeGreaterThanOrEqual(before.length);
    });

    it(`tries the next one when the first is closed on the ${day} day`, async () => {
      useSource("osm", [
        castle({ openingHours: "Tu-Su 09:00-20:00; Mo off" }),
        place("Abbey", -4.6, 10),
        ...TOWN,
      ]);
      const names = await planDay();
      expect(names).toContain("Abbey");
      expect(names).not.toContain("Castle");
    });

    it(`keeps the ${day} day as it was without one that fits`, async () => {
      useSource("osm", TOWN);
      const before = await planDay();
      // Too far out, closed, and already on the trip.
      useSource("osm", [
        landmark(),
        castle({ openingHours: "Tu-Su 09:00-20:00; Mo off" }),
        place("Abbey", -2, 10),
        ...TOWN,
      ]);
      expect(await planDay(["osm:Abbey"])).toEqual(before);
    });

    it(`leaves a Google trip's ${day} day alone`, async () => {
      useSource("google", TOWN);
      const before = await planDay();
      useSource("google", [...TOWN, castle()]);
      expect(await planDay()).toEqual(before);
    });
  }
});

// 愛丁堡城堡 and 聖吉爾斯大教堂 both open after 09:00, so the two alone lost one
// of them, though 瑪麗金街 could go first (#798).
describe("a return day whose best known sight opens late (#798)", () => {
  it("keeps the usual stop that can come before it", async () => {
    const late = { openingHours: "Mo-Su 10:30-18:00" };
    useSource("osm", [
      place("Castle", 0.5, 10, late),
      place("Cathedral", 0.1, 9.9, late),
      place("Close", 0.2, 9, { openingHours: "Mo-Su 08:00-18:00" }),
    ]);
    const names = (
      await generateDepartureDayStops(
        "日光",
        "JPY",
        undefined,
        undefined,
        NEUTRAL_PREFERENCE_INTENT,
        [],
        LODGING,
        [],
        undefined,
        undefined,
        0,
        undefined,
        "2027-01-18",
      )
    ).map((s) => s.name);
    expect(names).toEqual(["Close", "Castle"]);
  });
});

// 曼徹斯特's 老特拉福德球場 had a whole day with the museums around it.
describe("the day of changing cities, with whole days to follow (#798)", () => {
  const arrival = async (fullDaysAfter: number) =>
    (
      await generateTransitDayStops(
        "東京",
        "日光",
        "JPY",
        undefined,
        NEUTRAL_PREFERENCE_INTENT,
        [],
        [],
        [],
        undefined,
        "2027-01-18",
        false,
        fullDaysAfter,
      )
    ).map((s) => s.name);

  it("leaves the best known sights to them unless there are more", async () => {
    useSource("osm", [
      place("Castle", 4.5, 10),
      place("Abbey", -4.6, 10),
      ...TOWN,
    ]);
    expect(await arrival(1)).toContain("Castle");
    expect(await arrival(2)).not.toContain("Castle");
  });
});

describe("a minor stop on a day with a best known sight (#798)", () => {
  const MARKET = { types: ["market", "tourist_attraction"] };
  const mile = place("Mile", 0.1, 10);

  it("gives way to one left out, as many times as it takes", async () => {
    // One day, so no whole day is weak enough to be taken over.
    useSource("osm", [
      mile,
      ...TOWN,
      place("Castle", 4, 10),
      place("Abbey", 4.2, 10),
    ]);
    const { names } = await plan(1);
    expect(names[0]).toEqual(
      expect.arrayContaining(["Mile", "Castle", "Abbey"]),
    );
  });

  it("stays when it isn't much less known", async () => {
    const known = TOWN.map((p) => ({ ...p, fame: 8.5 }));
    useSource("osm", [mile, ...known]);
    const before = (await plan(1)).names;
    useSource("osm", [mile, ...known, place("Castle", 4, 10)]);
    expect((await plan(1)).names).toEqual(before);
  });

  it("stays when the one left out is too far from the day's others", async () => {
    useSource("osm", [mile, ...TOWN]);
    const before = (await plan(1)).names;
    useSource("osm", [mile, ...TOWN, place("Castle", 6, 10)]);
    expect((await plan(1)).names).toEqual(before);
  });

  it("stays when it is all the day has of its theme", async () => {
    useSource("osm", [
      mile,
      place("Stalls", 0.2, 3, MARKET),
      ...TOWN,
      place("Castle", 4, 10),
      place("Abbey", 4.2, 10),
    ]);
    const { names, themeByDay } = await plan(1, { interests: ["food"] });
    expect(names[0]).toContain("Stalls");
    expect(names[0]).toContain("Castle");
    expect(themeByDay).toEqual(["food"]);
  });

  it("stays on a day planned around something else", async () => {
    useSource("osm", [mile, ...TOWN, place("Castle", 4, 10)]);
    const { names } = await plan(1, { ownTitleDays: new Set([0]) });
    expect(names[0]).not.toContain("Castle");
  });
});

describe("a Google trip", () => {
  it("is planned as before: no landmark day, no allowance, no extra search", async () => {
    useSource("google", [landmark(), ...TOWN, ...NEAR_SHRINE]);
    const { names } = await plan(1);
    expect(names[0]).not.toContain("Shrine");
    expect(nearby).toHaveBeenCalledTimes(1);
    expect(skeletonHours.mock.calls).toEqual([
      [dayStartFor(NEUTRAL_PREFERENCE_INTENT), SIGHTSEEING_DAY_END_MINUTE],
    ]);
  });
});

describe("a well-known theme park on an OSM trip (#700)", () => {
  const park = (extra: Partial<PlaceCandidate> = {}) =>
    place("Park", 1, 10, {
      types: ["amusement_park", "tourist_attraction"],
      ...extra,
    });
  const island = place("Island", 1.2, 9.9, {
    containingPlaceIds: ["osm:Park"],
  });

  it("gets most of a day, after it opens", async () => {
    useSource("osm", [park({ openingHours: "Mo-Su 10:00-19:00" }), ...TOWN]);
    const { stopsByDay } = await plan(2);
    const stop = stopsByDay.flat().find((s) => s.name === "Park");
    expect(stop?.duration_minutes).toBe(360);
  });

  it("waits for its opening when nothing else is there to see first", async () => {
    useSource("osm", [park({ openingHours: "Mo-Su 10:00-19:00" })]);
    expect((await plan(1)).names).toEqual([["Park"]]);
  });

  it("stands in for the area it is in, on any day", async () => {
    useSource("osm", [park(), island, ...TOWN]);
    const names = (await plan(3)).names.flat();
    expect(names).toContain("Park");
    expect(names).not.toContain("Island");
  });

  it("leaves that area in when no day has the time for the park", async () => {
    useSource("osm", [park(), island, ...TOWN]);
    const names = (await plan(1, { firstDayStart: 13 * 60 })).names.flat();
    expect(names).not.toContain("Park");
    expect(names).toContain("Island");
  });
});

// PLAN-021 (#788): 神農街 is an old street its name doesn't tell.
it("plans an old street by its type on an OSM trip's 老街 day", async () => {
  const street = place("神農街", 1.5, 2, {
    types: ["tourist_attraction", "old_street"],
  });
  useSource("osm", [...TOWN, street]);
  const { names } = await plan(1, { interests: ["old_street"] });
  expect(names[0]).toContain("神農街");

  useSource("osm", TOWN);
  expect((await plan(1, { interests: ["old_street"] })).names[0]).not.toEqual(
    [],
  );
});
