import { describe, expect, it } from "vitest";
import {
  distributeStopsPerDay,
  fillShortDays,
  partitionCandidatesByDay,
  partitionCandidatesWithSeeds,
} from "@/lib/scheduler/partitionCandidatesByDay";
import type { StopCandidate } from "@/lib/scheduler/selectAndOrderStops";

function candidate(
  id: string,
  lat: number,
  lng: number,
  rating?: number,
): StopCandidate {
  return { id, lat, lng, rating: rating ?? null };
}

describe("partitionCandidatesByDay", () => {
  it("keeps a reserved candidate for its own day, even when it scores best", () => {
    // a seasonal highlight (seasonalHighlights.ts) belongs to the seasonal day
    const pool = [
      candidate("highlight", 0, 0, 4.9),
      candidate("a", 0, 0, 4.0),
      candidate("b", 0, 0, 4.0),
      candidate("c", 0, 0, 4.0),
    ];
    const days = partitionCandidatesByDay(pool, [2, 2], {}, undefined, {
      reservedDay: (c) => (c.id === "highlight" ? 1 : undefined),
    });
    expect(days[0].map((c) => c.id)).not.toContain("highlight");
    expect(days[1].map((c) => c.id)).toContain("highlight");
  });

  it("leaves a day short rather than give it another day's reserved candidate", () => {
    const pool = [candidate("highlight", 0, 0), candidate("a", 0, 0)];
    const days = partitionCandidatesByDay(pool, [2, 0], {}, undefined, {
      reservedDay: (c) => (c.id === "highlight" ? 1 : undefined),
    });
    expect(days[0].map((c) => c.id)).toEqual(["a"]);
  });

  it("keeps a day in one area with a smaller spread, even past a better-rated place further off", () => {
    // 長輩: the second stop stays near the first rather than crossing town
    const seed = candidate("seed", 0, 0, 4.9);
    const nearby = candidate("nearby", 0, 0.0135, 4.0); // ~1.5km
    const across = candidate("across", 0, 0.02, 4.85); // ~2.2km, better rated than nearby
    const usual = partitionCandidatesByDay([seed, nearby, across], [2]);
    const compact = partitionCandidatesByDay(
      [seed, nearby, across],
      [2],
      {},
      undefined,
      { spreadKm: 1 },
    );
    expect(usual[0].map((c) => c.id)).toEqual(["seed", "across"]);
    expect(compact[0].map((c) => c.id)).toEqual(["seed", "nearby"]);
  });

  it("returns one empty group per day for an empty pool", () => {
    expect(partitionCandidatesByDay([], [2, 2])).toEqual([[], []]);
  });

  it("returns an empty group for a day that needs zero candidates, without consuming any", () => {
    const pool = [candidate("a", 0, 0), candidate("b", 0, 0)];
    const days = partitionCandidatesByDay(pool, [0, 2]);
    expect(days[0]).toEqual([]);
    expect(days[1]).toHaveLength(2);
  });

  it("never assigns the same candidate to two different days", () => {
    const pool = Array.from({ length: 9 }, (_, i) =>
      candidate(`c${i}`, i, i, 4 + (i % 2) * 0.1),
    );
    const days = partitionCandidatesByDay(pool, [3, 3, 3]);
    const allIds = days.flat().map((c) => c.id);
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(allIds).toHaveLength(9);
  });

  it("seeds each day with the highest-scoring remaining candidate, spreading quality across days", () => {
    const pool = [
      candidate("best", 0, 0, 4.9),
      candidate("second-best", 10, 10, 4.7),
      candidate("filler-1", 0.01, 0.01, 3.0),
      candidate("filler-2", 10.01, 10.01, 3.0),
    ];
    const days = partitionCandidatesByDay(pool, [2, 2]);
    // "best" and "second-best" should each seed their own day rather than
    // both landing in day 1 just because they're both high-scored overall.
    expect(days[0][0].id).toBe("best");
    expect(days[1][0].id).toBe("second-best");
  });

  it("fills the rest of a day with the geographically nearest remaining candidates to its seed", () => {
    const pool = [
      candidate("seed", 0, 0, 5),
      candidate("near", 0.01, 0.01, 3),
      candidate("far", 20, 20, 3),
    ];
    const days = partitionCandidatesByDay(pool, [2]);
    expect(days[0].map((c) => c.id)).toEqual(["seed", "near"]);
  });

  it("gives later days fewer candidates than requested once the pool runs out, instead of reusing one", () => {
    const pool = [candidate("a", 0, 0), candidate("b", 0, 0)];
    const days = partitionCandidatesByDay(pool, [2, 2]);
    expect(days[0]).toHaveLength(2);
    expect(days[1]).toHaveLength(0);
  });

  it("applies interestWeights when picking each day's seed", () => {
    const pool = [
      candidate("higher-rating", 0, 0, 4.5),
      candidate("boosted-type", 5, 5, 4.0),
    ];
    pool[1].type = "temple";
    const days = partitionCandidatesByDay(pool, [1, 1], { temple: 2 });
    expect(days[0][0].id).toBe("boosted-type");
  });
});

describe("partitionCandidatesByDay with a lodging anchor", () => {
  it("seeds the first day with the best place near the lodging, not the best overall", () => {
    const pool = [
      candidate("famous-far", 0.2, 0, 5),
      candidate("good-near", 0.005, 0, 4.2),
      candidate("other", 0.1, 0, 3),
    ];
    const [day1] = partitionCandidatesByDay(pool, [1], {}, { lat: 0, lng: 0 });
    expect(day1.map((c) => c.id)).toEqual(["good-near"]);
  });
});

// Story: staying in Shinjuku, 文化歷史, 自然景觀 and no preference all got
// the same 8 places — each day was filled with the places nearest its first
// stop, whatever their type.
describe("partitionCandidatesByDay with interest weights", () => {
  it("fills a day with a preferred place over a slightly nearer one", () => {
    const seed = { ...candidate("seed", 0, 0, 5), type: "museum" };
    const nearPark = { ...candidate("park", 0, 0.01, 4), type: "park" };
    const temple = { ...candidate("temple", 0, 0.02, 4), type: "temple" };
    const [none] = partitionCandidatesByDay([seed, nearPark, temple], [2]);
    const [culture] = partitionCandidatesByDay([seed, nearPark, temple], [2], {
      museum: 1.5,
      temple: 1.5,
    });
    expect(none.map((c) => c.id)).toEqual(["seed", "park"]);
    expect(culture.map((c) => c.id)).toEqual(["seed", "temple"]);
  });
});

describe("partitionCandidatesByDay with related places", () => {
  it("puts a whole group on one day even when its second place is far down the ranking", () => {
    const sensoji = { ...candidate("sensoji", 0, 0, 5), groupId: "sensoji" };
    const gate = { ...candidate("gate", 0, 0.004, 3), groupId: "sensoji" };
    const near = candidate("near", 0, 0.001, 4);
    const far = candidate("far", 0, 1, 4.5);
    const days = partitionCandidatesByDay([sensoji, near, far, gate], [2, 2]);
    expect(days[0].map((c) => c.id)).toEqual(["sensoji", "gate"]);
    expect(days[1].map((c) => c.id).sort()).toEqual(["far", "near"]);
  });

  it("skips a nearby group that doesn't fit the day's remaining room", () => {
    const seed = candidate("seed", 0, 0, 5);
    const pair = [
      { ...candidate("p1", 0, 0.001, 3), groupId: "p" },
      { ...candidate("p2", 0, 0.002, 3), groupId: "p" },
    ];
    const single = candidate("single", 0, 0.01, 3);
    const [day] = partitionCandidatesByDay([seed, ...pair, single], [2]);
    expect(day.map((c) => c.id)).toEqual(["seed", "single"]);
  });
});

describe("partitionCandidatesByDay with day themes", () => {
  // Same spot, so distance never decides; ratings decide among equals.
  const theme = (id: string, rating: number) => ({
    ...candidate(id, 0, 0, rating),
    type: "museum",
  });
  const popular = (id: string, rating: number) => ({
    ...candidate(id, 0, 0, rating),
    type: "park",
  });
  const onTheme = (c: StopCandidate) => c.type === "museum";
  const popularIds = new Set(["p1", "p2"]);
  const isPopular = (c: StopCandidate) => popularIds.has(c.id);

  it("fills a themed day with on-theme places and keeps the rest for popular sights", () => {
    const pool = [
      popular("p1", 5),
      popular("p2", 4.9),
      theme("t1", 4),
      theme("t2", 3.9),
      theme("t3", 3.8),
    ];
    const [day] = partitionCandidatesByDay(pool, [3], {}, undefined, {
      themes: [{ onTheme, themeCount: 2 }],
      isPopular,
    });
    expect(day.map((c) => c.id)).toEqual(["t1", "t2", "p1"]);
  });

  it("fills the day with whatever's left when the theme pool runs out", () => {
    const pool = [
      popular("p1", 5),
      popular("p2", 4.9),
      theme("t1", 4),
      candidate("other", 0, 0, 3),
    ];
    const [day] = partitionCandidatesByDay(pool, [4], {}, undefined, {
      themes: [{ onTheme, themeCount: 3 }],
      isPopular,
    });
    expect(day.map((c) => c.id)).toEqual(["t1", "p1", "p2", "other"]);
  });

  it("leaves a day without a theme as before", () => {
    const pool = [popular("p1", 5), theme("t1", 4)];
    const [day] = partitionCandidatesByDay(pool, [1], {}, undefined, {
      themes: [undefined],
      isPopular,
    });
    expect(day.map((c) => c.id)).toEqual(["p1"]);
  });
});

describe("distributeStopsPerDay", () => {
  it("gives every day its cap when the pool is big enough", () => {
    expect(distributeStopsPerDay(20, [4, 4, 4])).toEqual([4, 4, 4]);
  });

  it("spreads a 20-place pool over 9 days instead of leaving the last days empty", () => {
    expect(distributeStopsPerDay(20, Array(9).fill(4))).toEqual([
      3, 3, 2, 2, 2, 2, 2, 2, 2,
    ]);
  });

  it("respects a smaller cap on one day and gives the spare stops to the others", () => {
    // e.g. an arrival day with time for only one stop
    expect(distributeStopsPerDay(7, [1, 3, 3])).toEqual([1, 3, 3]);
    expect(distributeStopsPerDay(5, [1, 3, 3])).toEqual([1, 2, 2]);
  });

  it("gives nothing to a day with zero capacity", () => {
    expect(distributeStopsPerDay(6, [0, 3])).toEqual([0, 3]);
  });

  it("returns no days for a zero-day block", () => {
    expect(distributeStopsPerDay(20, [])).toEqual([]);
  });
});

// Staying in 新宿, a 文化巡禮 day kept to small galleries nearby and never reached 上野.
describe("partitionCandidatesByDay — where a themed day goes", () => {
  const shinjuku = { lat: 35.6896, lng: 139.7006 };
  const gallery = candidate("gallery", 35.692, 139.703, 4.6); // in 新宿, a less known one
  const museum = candidate("tokyo-national-museum", 35.7188, 139.7765, 4.5); // 上野, about 8km
  const nearUeno = candidate("ueno-zoo", 35.7164, 139.7714, 4.3);
  const culture = (ids: string[]) => ({
    onTheme: (c: StopCandidate) => ids.includes(c.id),
    themeCount: 2,
  });
  const rank = new Map([
    ["tokyo-national-museum", 0],
    ["gallery", 6],
  ]);

  it("starts from its theme's most popular place, however far from the lodging", () => {
    const [day] = partitionCandidatesByDay(
      [gallery, museum, nearUeno],
      [2],
      {},
      shinjuku,
      {
        themes: [culture(["gallery", "tokyo-national-museum"])],
        popularityRank: (c) => rank.get(c.id),
      },
    );
    expect(day[0].id).toBe("tokyo-national-museum");
  });

  it("keeps the ranked ones first when others have no rank", () => {
    // Two unranked places once turned the sort to NaN and put one of them first.
    const tower = candidate("tokyo-tower", 35.6586, 139.7454, 4.5);
    const sky = candidate("shibuya-sky", 35.6585, 139.7023, 4.7);
    const [day] = partitionCandidatesByDay(
      [tower, sky, museum, gallery],
      [2],
      {},
      shinjuku,
      {
        themes: [
          culture([
            "tokyo-tower",
            "shibuya-sky",
            "gallery",
            "tokyo-national-museum",
          ]),
        ],
        popularityRank: (c) => rank.get(c.id),
      },
    );
    expect(day[0].id).toBe("tokyo-national-museum");
  });

  it("starts from the nearest one without a popularity ranking, as before", () => {
    const [day] = partitionCandidatesByDay(
      [gallery, museum, nearUeno],
      [2],
      {},
      shinjuku,
      {
        themes: [culture(["gallery", "tokyo-national-museum"])],
      },
    );
    expect(day[0].id).toBe("gallery");
  });
});

describe("partitionCandidatesByDay maxApartKm", () => {
  // 0.009° of longitude at the equator is ~1km
  const seed = candidate("seed", 0, 0, 4.9);
  const near = candidate("near", 0, 0.018, 4.0); // ~2km
  const far = candidate("far", 0, 0.072, 4.8); // ~8km, better rated than near

  it("leaves a day short rather than take a place past the limit", () => {
    // 台場's day took its third place from 渋谷, 8km away
    const [day] = partitionCandidatesByDay(
      [seed, near, far],
      [3],
      {},
      undefined,
      { maxApartKm: 4 },
    );
    expect(day.map((c) => c.id)).toEqual(["seed", "near"]);
  });

  it("keeps every two places of a day within the limit, not just each one from the seed", () => {
    // From 皇居, in the middle of 東京, 4km reached both 新宿御苑 and 上野, 6.5km apart.
    const middle = candidate("middle", 0, 0, 4.9);
    const west = candidate("west", 0, -0.027, 4.5); // ~3km west
    const east = candidate("east", 0, 0.027, 4.4); // ~3km east, ~6km from west
    const [day] = partitionCandidatesByDay(
      [middle, west, east],
      [3],
      {},
      undefined,
      { maxApartKm: 4 },
    );
    expect(day.map((c) => c.id)).toEqual(["middle", "west"]);
  });

  it("doesn't let a far reserved candidate keep the rest of its day out", () => {
    const [day] = partitionCandidatesByDay(
      [seed, far, near],
      [3],
      {},
      undefined,
      {
        maxApartKm: 4,
        reservedDay: (c) => (c.id === "far" ? 0 : undefined),
      },
    );
    expect(day.map((c) => c.id).sort()).toEqual(["far", "near", "seed"]);
  });

  it("takes any place without a limit, as before", () => {
    const [day] = partitionCandidatesByDay([seed, near, far], [3]);
    expect(day.map((c) => c.id)).toContain("far");
  });

  it("still puts a reserved candidate on its day, however far", () => {
    const [day] = partitionCandidatesByDay(
      [seed, near, far],
      [3],
      {},
      undefined,
      {
        maxApartKm: 4,
        reservedDay: (c) => (c.id === "far" ? 0 : undefined),
      },
    );
    expect(day.map((c) => c.id)).toContain("far");
  });

  it("doesn't limit a day that starts from its reserved candidate", () => {
    // 箕面公園 (賞楓, 15km out of 大阪): 箕面 in the morning, the city after, as before
    const minoo = candidate("minoo", 0, 0.135, 4.9);
    const reserved = {
      maxApartKm: 4,
      reservedDay: (c: StopCandidate) => (c.id === "minoo" ? 0 : undefined),
    };
    const { days, seeds } = partitionCandidatesWithSeeds(
      [minoo, seed, near],
      [3],
      {},
      undefined,
      reserved,
    );
    expect(days[0].map((c) => c.id)).toEqual(["minoo", "seed", "near"]);
    // and isn't topped up around 箕面 either
    expect(seeds[0]).toBeUndefined();
  });
});

describe("partitionCandidatesWithSeeds", () => {
  it("returns each day's seed, and none for a day that got nothing", () => {
    const pool = [candidate("a", 0, 0, 4.9), candidate("b", 0, 0.001, 4.0)];
    const { days, seeds } = partitionCandidatesWithSeeds(pool, [2, 2]);
    expect(seeds[0]?.id).toBe("a");
    expect(days[1]).toEqual([]);
    expect(seeds[1]).toBeUndefined();
  });
});

describe("fillShortDays", () => {
  const seedA = candidate("seedA", 0, 0, 4.5);
  const seedB = candidate("seedB", 0, 0.09, 4.5); // ~10km from seedA

  it("tops up a short day from places near its own seed", () => {
    const nearA = candidate("nearA", 0, 0.009, 4.0);
    const nearB = candidate("nearB", 0, 0.099, 4.0);
    const days = fillShortDays(
      [[seedA], [seedB]],
      [seedA, seedB],
      [2, 2],
      [nearB, nearA],
      {},
      { maxApartKm: 4 },
    );
    expect(days.map((d) => d.map((c) => c.id))).toEqual([
      ["seedA", "nearA"],
      ["seedB", "nearB"],
    ]);
  });

  it("uses each extra place once, for the earlier day first", () => {
    const between = candidate("between", 0, 0.045, 4.0); // ~5km from both
    const days = fillShortDays(
      [[seedA], [seedB]],
      [seedA, seedB],
      [2, 2],
      [between],
      {},
    );
    expect(days[0].map((c) => c.id)).toEqual(["seedA", "between"]);
    expect(days[1].map((c) => c.id)).toEqual(["seedB"]);
  });

  it("stays short rather than take an extra past the limit", () => {
    const far = candidate("far", 0, 0.072, 4.0); // ~8km
    const [day] = fillShortDays(
      [[seedA]],
      [seedA],
      [3],
      [far],
      {},
      { maxApartKm: 4 },
    );
    expect(day.map((c) => c.id)).toEqual(["seedA"]);
  });

  it("keeps a top-up within the limit of every place already on the day", () => {
    const east = candidate("east", 0, 0.027, 4.0); // ~3km east of seedA
    const west = candidate("west", 0, -0.027, 4.5); // ~3km west of seedA, ~6km from east
    const [day] = fillShortDays(
      [[seedA, east]],
      [seedA],
      [3],
      [west],
      {},
      { maxApartKm: 4 },
    );
    expect(day.map((c) => c.id)).toEqual(["seedA", "east"]);
  });

  it("leaves a full day and a day without a seed as they were", () => {
    const extra = candidate("extra", 0, 0.001, 4.0);
    const days = fillShortDays(
      [[seedA, candidate("x", 0, 0, 4)], []],
      [seedA, undefined],
      [2, 2],
      [extra],
      {},
    );
    expect(days[0].map((c) => c.id)).toEqual(["seedA", "x"]);
    expect(days[1]).toEqual([]);
  });

  it("takes the parts of one sight together, or not at all", () => {
    const temple: StopCandidate = {
      ...candidate("temple", 0, 0.001, 4.8),
      groupId: "temple",
    };
    const gate: StopCandidate = {
      ...candidate("gate", 0, 0.002, 4.0),
      groupId: "temple",
    };
    const single = candidate("single", 0, 0.003, 3.5);
    const roomForTwo = fillShortDays(
      [[seedA]],
      [seedA],
      [3],
      [temple, gate, single],
      {},
    );
    expect(roomForTwo[0].map((c) => c.id).sort()).toEqual([
      "gate",
      "seedA",
      "temple",
    ]);
    const roomForOne = fillShortDays(
      [[seedA]],
      [seedA],
      [2],
      [temple, gate, single],
      {},
    );
    expect(roomForOne[0].map((c) => c.id)).toEqual(["seedA", "single"]);
  });
});

describe("partitionCandidatesWithSeeds suburbReservedKm", () => {
  // 0.009° of latitude is ~1km
  const town = { lat: 0, lng: 0 };
  const near = (id: string, km: number, rating = 4.0) =>
    candidate(id, km * 0.009, 0, rating);
  const reservedFor = (id: string) => (c: StopCandidate) =>
    c.id === id ? 0 : undefined;
  // As generateDayStopsViaScheduler passes a seasonal day: its highlights are the day's theme.
  const highlightDay = (id: string) => ({
    maxApartKm: 5,
    suburbReservedKm: 15,
    reservedDay: reservedFor(id),
    themes: [{ onTheme: (c: StopCandidate) => c.id === id, themeCount: 1 }],
  });

  it("keeps a day to its in-town highlight's area, and tops it up there", () => {
    // 釜山大學 (6.8km out) took X the SKY from 海雲台, 11.6km away
    const university = near("university", 7, 4.9);
    const farSight = near("far-sight", -5, 4.8); // 12km from the university
    const { days, seeds } = partitionCandidatesWithSeeds(
      [university, farSight],
      [2],
      {},
      town,
      highlightDay("university"),
    );
    expect(days[0].map((c) => c.id)).toEqual(["university"]);
    expect(seeds[0]?.id).toBe("university");
  });

  it("leaves a suburb highlight's day free, morning out there and the city after", () => {
    const minoo = near("minoo", 20, 4.9);
    const citySight = near("city-sight", 1, 4.8);
    const { days, seeds } = partitionCandidatesWithSeeds(
      [minoo, citySight],
      [2],
      {},
      town,
      highlightDay("minoo"),
    );
    expect(days[0].map((c) => c.id)).toEqual(["minoo", "city-sight"]);
    expect(seeds[0]).toBeUndefined();
  });

  it("tops up an in-town highlight's day only within the limit of the highlight", () => {
    const university = near("university", 7);
    const nearIt = near("near-it", 8);
    const farFromIt = near("far-from-it", 0);
    const [day] = fillShortDays(
      [[university]],
      [university],
      [3],
      [farFromIt, nearIt],
      {},
      {
        maxApartKm: 5,
        reservedDay: reservedFor("university"),
      },
    );
    expect(day.map((c) => c.id)).toEqual(["university", "near-it"]);
  });
});

describe("partitionCandidatesByDay closedOn", () => {
  const closedOnDay =
    (closed: Record<string, number[]>) => (c: StopCandidate, dayIdx: number) =>
      closed[c.id]?.includes(dayIdx) ?? false;

  it("moves a place off the day it's closed to a day it's open", () => {
    // 新宿御苑 closed on Mondays: day 0 is a Monday
    const pool = [
      candidate("gyoen", 0, 0, 4.9),
      candidate("a", 0, 0, 4.0),
      candidate("b", 0, 0, 4.0),
      candidate("c", 0, 0, 4.0),
    ];
    const days = partitionCandidatesByDay(pool, [2, 2], {}, undefined, {
      closedOn: closedOnDay({ gyoen: [0] }),
    });
    expect(days[0].map((c) => c.id)).not.toContain("gyoen");
    expect(days[1].map((c) => c.id)).toContain("gyoen");
  });

  it("puts a place closed every day last, only to keep a day from going short", () => {
    const pool = [
      candidate("museum", 0, 0, 4.9),
      candidate("a", 0, 0, 4.0),
      candidate("b", 0, 0, 4.0),
    ];
    const closedOn = closedOnDay({ museum: [0] });
    expect(
      partitionCandidatesByDay(pool, [2], {}, undefined, { closedOn })[0].map(
        (c) => c.id,
      ),
    ).toEqual(["a", "b"]);
    expect(
      partitionCandidatesByDay(pool, [3], {}, undefined, { closedOn })[0].map(
        (c) => c.id,
      ),
    ).toContain("museum");
  });

  it("moves a whole group when any part of it is closed", () => {
    const pool = [
      { ...candidate("hall", 0, 0, 4.9), groupId: "temple" },
      { ...candidate("garden", 0, 0, 4.0), groupId: "temple" },
      candidate("a", 0, 0, 4.0),
      candidate("b", 0, 0, 4.0),
    ];
    const days = partitionCandidatesByDay(pool, [2, 2], {}, undefined, {
      closedOn: closedOnDay({ garden: [0] }),
    });
    expect(days[1].map((c) => c.id).sort()).toEqual(["garden", "hall"]);
  });

  it("changes nothing when nothing is closed", () => {
    const pool = [
      candidate("a", 0, 0, 4.9),
      candidate("b", 0, 0.01, 4.5),
      candidate("c", 0, 0.02, 4.0),
      candidate("d", 0, 0.03, 3.5),
    ];
    const plain = partitionCandidatesByDay(pool, [2, 2]);
    const withHours = partitionCandidatesByDay(pool, [2, 2], {}, undefined, {
      closedOn: () => false,
    });
    expect(withHours.map((d) => d.map((c) => c.id))).toEqual(
      plain.map((d) => d.map((c) => c.id)),
    );
  });

  it("tops up a short day with what's open that day first", () => {
    const seed = candidate("seed", 0, 0, 4.9);
    const extra = [
      candidate("closed", 0, 0, 4.8),
      candidate("open", 0, 0, 4.0),
    ];
    const closedOn = closedOnDay({ closed: [0] });
    expect(
      fillShortDays([[seed]], [seed], [2], extra, {}, { closedOn })[0].map(
        (c) => c.id,
      ),
    ).toEqual(["seed", "open"]);
    expect(
      fillShortDays([[seed]], [seed], [3], extra, {}, { closedOn })[0].map(
        (c) => c.id,
      ),
    ).toEqual(["seed", "open", "closed"]);
  });
});

describe("onePerDay (ADR-0034)", () => {
  const isDistrict = (c: StopCandidate) => c.id.startsWith("district");

  it("gives a day at most one district, even when districts score best", () => {
    const pool = [
      candidate("district1", 0, 0, 5),
      candidate("district2", 0, 0.001, 5),
      candidate("district3", 0, 0.002, 5),
      candidate("landmark1", 0, 0.003, 4),
      candidate("landmark2", 0, 0.004, 4),
      candidate("landmark3", 0, 0.005, 4),
    ];
    const days = partitionCandidatesByDay(pool, [3, 3], {}, undefined, {
      onePerDay: isDistrict,
    });
    for (const day of days) expect(day.filter(isDistrict)).toHaveLength(1);
    // The third district is left over rather than doubled up on a day.
    expect(days.flat().map((c) => c.id)).not.toContain("district3");
    expect(days.flat()).toHaveLength(5);
  });

  it("leaves a day short rather than take a second district", () => {
    const pool = [
      candidate("district1", 0, 0, 5),
      candidate("district2", 0, 0.001, 5),
      candidate("landmark1", 0, 0.002, 4),
    ];
    const [day] = partitionCandidatesByDay(pool, [3], {}, undefined, {
      onePerDay: isDistrict,
    });
    expect(day.map((c) => c.id)).toEqual(["district1", "landmark1"]);
  });

  it("doesn't top up a day that already has a district with another", () => {
    const seed = candidate("district1", 0, 0, 5);
    const days = fillShortDays(
      [[seed]],
      [seed],
      [3],
      [
        candidate("district2", 0, 0.001, 5),
        candidate("landmark1", 0, 0.002, 4),
      ],
      {},
      { onePerDay: isDistrict },
    );
    expect(days[0].map((c) => c.id)).toEqual(["district1", "landmark1"]);
  });
});

// Hanoi's sights as the place file has them (#656).
describe("partitionCandidatesByDay with places next to each other", () => {
  const at = (id: string, lat: number, lng: number, rating: number) => ({
    id,
    lat,
    lng,
    rating,
  });
  const mausoleum = at("胡志明紀念堂", 21.0368, 105.8346, 10);
  const pillar = at("延祐寺", 21.0358, 105.8338, 10);
  const square = at("巴亭廣場", 21.0372, 105.8372, 8.6);
  const palace = at("主席府", 21.0383, 105.8367, 6);
  const temple = at("玉山祠", 21.03071, 105.85235, 7.2);
  const bridge = at("棲旭橋", 21.03064, 105.8525, 7.2);
  const cathedral = at("河內大教堂", 21.0287, 105.8489, 8.5);
  const opera = at("河內大劇院", 21.0243, 105.8575, 8);
  const prison = at("火爐監獄", 21.0253, 105.8465, 8.6);
  const pool = [
    mausoleum,
    pillar,
    square,
    palace,
    temple,
    bridge,
    cathedral,
    opera,
    prison,
  ];
  const lodging = { lat: 21.0285, lng: 105.85 };
  const near = { maxApartKm: 5, sameSiteKm: 0.05, nextDoorKm: 0.3 };
  const dayOf = (days: { id: string }[][], c: { id: string }) =>
    days.findIndex((day) => day.some((x) => x.id === c.id));

  it("spreads them over days without the options", () => {
    const days = partitionCandidatesByDay(pool, [3, 3, 3], {}, lodging, {
      maxApartKm: 5,
    });
    const around = [mausoleum, pillar, square].map((c) => dayOf(days, c));
    expect(
      dayOf(days, temple) !== dayOf(days, bridge) || new Set(around).size > 1,
    ).toBe(true);
  });

  it("puts a sight and the bridge into it on one day", () => {
    for (const counts of [
      [3, 3, 3],
      [2, 4, 3],
      [1, 4, 4],
    ]) {
      const days = partitionCandidatesByDay(pool, counts, {}, lodging, near);
      expect(dayOf(days, temple)).toBeGreaterThanOrEqual(0);
      expect(dayOf(days, bridge)).toBe(dayOf(days, temple));
    }
  });

  it("puts the sights around the mausoleum on its day", () => {
    const days = partitionCandidatesByDay(pool, [4, 4], {}, lodging, near);
    const day = dayOf(days, mausoleum);
    expect(days[day].map((c) => c.id).sort()).toEqual(
      [mausoleum, pillar, square, palace].map((c) => c.id).sort(),
    );
  });

  it("leaves one closed that day for another, and keeps the rest together", () => {
    const days = partitionCandidatesByDay(pool, [4, 4], {}, lodging, {
      ...near,
      closedOn: (c, d) =>
        c.id === square.id && d === 0 ? true : c.id === mausoleum.id && d === 1,
    });
    expect(dayOf(days, mausoleum)).toBe(0);
    expect(dayOf(days, pillar)).toBe(0);
    expect(dayOf(days, square)).toBe(1);
  });

  it("waits for the day the famous one next door is open", () => {
    const days = partitionCandidatesByDay(pool, [4, 4], {}, lodging, {
      ...near,
      closedOn: (c, d) => c.id === mausoleum.id && d === 0,
    });
    expect(dayOf(days, mausoleum)).toBe(1);
    expect(dayOf(days, pillar)).toBe(1);
  });

  it("fills the day around the mausoleum before going further", () => {
    const days = partitionCandidatesByDay(pool, [3, 3, 3], {}, lodging, near);
    const around = [mausoleum, pillar, square, palace].map((c) => c.id);
    expect(
      days[dayOf(days, mausoleum)].every((c) => around.includes(c.id)),
    ).toBe(true);
  });

  it("starts with a group of sights unless far better ones need the days", () => {
    // Busan: the tower and its park, and two famous places far off.
    const nearHotel = at("plain", 21.0285, 105.8501, 5);
    const tower = at("tower", 21.05, 105.87, 7.4);
    const park = at("park", 21.0505, 105.8705, 7.3);
    const far = [at("far1", 21.15, 105.85, 10), at("far2", 20.9, 105.85, 10)];
    const seedsWith = (others: StopCandidate[]) =>
      partitionCandidatesWithSeeds(
        [nearHotel, tower, park, ...others],
        [2, 2],
        {},
        lodging,
        near,
      ).seeds.map((c) => c?.id);
    expect(seedsWith([])[0]).toBe("tower");
    expect(seedsWith(far)[0]).toBe("plain");
  });

  it("starts a day with a better sight further out, not a minor one nearby", () => {
    // Both museums as Hanoi's last day had them left: 6km and 600m away.
    const ethnology = at("越南民族博物館", 21.0405, 105.7987, 6.1);
    const treasures = at("越南女士寶物院", 21.0236, 105.8517, 3.4);
    const { days, seeds } = partitionCandidatesWithSeeds(
      [opera, ethnology, treasures],
      [1, 1],
      {},
      lodging,
      near,
    );
    expect(seeds).toEqual([opera, ethnology]);
    expect(dayOf(days, treasures)).toBe(-1);

    // A day planned alone keeps near the lodging.
    const alone = partitionCandidatesByDay(
      [ethnology, treasures],
      [1],
      {},
      lodging,
      near,
    );
    expect(alone).toEqual([[treasures]]);
  });

  it("doesn't let a minor place next door take a better one's stop", () => {
    const statue = at("statue", 21.03069, 105.8524, 2);
    const days = partitionCandidatesByDay(
      [temple, statue, opera, cathedral],
      [3],
      {},
      lodging,
      near,
    );
    expect(dayOf(days, statue)).toBe(-1);
  });

  it("goes back to a spot of another day only when nothing else is left", () => {
    const options = { ...near, elsewhere: [temple] };
    const [day] = partitionCandidatesByDay(
      [bridge, opera],
      [1],
      {},
      lodging,
      options,
    );
    expect(day).toEqual([opera]);
    expect(
      partitionCandidatesByDay([bridge], [1], {}, lodging, options),
    ).toEqual([[bridge]]);
  });

  it("tops a day up away from another day's spot first", () => {
    const [day] = fillShortDays(
      [[cathedral], [temple]],
      [cathedral, temple],
      [2, 1],
      [bridge, { ...opera, rating: 3 }],
      {},
      near,
    );
    expect(day.map((c) => c.id)).toEqual([cathedral.id, opera.id]);
  });
});

describe("a long stay (#700)", () => {
  it("leaves its day room for one other stop, the rest for other days", () => {
    const pool = [
      { ...candidate("park", 0, 0, 5), stayMinutes: 360 },
      candidate("a", 0, 0, 4.5),
      candidate("b", 0, 0, 4),
      candidate("c", 0, 0, 3.5),
    ];
    const days = partitionCandidatesByDay(pool, [3, 3]);
    expect(days.map((d) => d.map((c) => c.id))).toEqual([
      ["park", "a"],
      ["b", "c"],
    ]);
  });

  it("isn't topped up past that", () => {
    const park = { ...candidate("park", 0, 0, 5), stayMinutes: 360 };
    const day = [park, candidate("a", 0, 0)];
    const extra = [candidate("b", 0, 0)];
    expect(fillShortDays([day], [park], [3], extra)).toEqual([day]);
  });
});

// Story: 香港海洋公園, 5km from a hotel in 中環, lost its day to the lesser
// sights next to the hotel (#729).
describe("a park that gets a day first (#729)", () => {
  const park = { ...candidate("park", 0.05, 0, 5), stayMinutes: 360 };
  const pool = [
    park,
    ...["a", "b", "c", "d", "e", "f"].map((id) => candidate(id, 0, 0, 4.5)),
  ];
  const lodging = { lat: 0, lng: 0 };
  const getsDayFirst = (c: { id: string }) => c.id === park.id;
  const parkDay = (counts: number[], options = {}) =>
    partitionCandidatesByDay(pool, counts, {}, lodging, options).findIndex(
      (d) => d.some((c) => c.id === park.id),
    );

  it("loses to sights near the lodging without it", () => {
    expect(parkDay([3, 3])).toBe(-1);
  });

  it("starts the first day after one that has its stops", () => {
    expect(parkDay([3, 3], { getsDayFirst })).toBe(1);
    expect(parkDay([0, 2, 2, 2], { getsDayFirst })).toBe(2);
  });

  it("doesn't take the only day, or one it can't go on", () => {
    expect(parkDay([3], { getsDayFirst })).toBe(-1);
    const closedOn = (c: { id: string }, d: number) =>
      c.id === park.id && d === 1;
    expect(parkDay([2, 2, 2], { getsDayFirst, closedOn })).toBe(2);
  });
});
