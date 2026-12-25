import { describe, expect, it } from "vitest";
import { planRestructure } from "@/lib/chat/restructureProposal";

// 東京 days 1–3 (day 3 is the ride to 京都), 京都 days 4–5 (day 5 flies home).
const days = [
  { id: "d1", day: 1, waypointCity: "東京", stops: [] },
  { id: "d2", day: 2, waypointCity: "東京", stops: [] },
  {
    id: "d3",
    day: 3,
    waypointCity: "東京",
    isTransitDay: true,
    transitTo: "京都",
    stops: [],
  },
  { id: "d4", day: 4, waypointCity: "京都", stops: [] },
  { id: "d5", day: 5, waypointCity: "京都", stops: [] },
];
const config = {};
const city = (name: string, n: number, isNew = false) => ({
  name,
  days: n,
  isNew,
});

function ok(plan: ReturnType<typeof planRestructure>) {
  if (!plan.ok) throw new Error(plan.problem);
  return plan;
}

describe("planRestructure", () => {
  it("adds a day to a city and keeps all its days", () => {
    const plan = ok(
      planRestructure(days, config, [city("東京", 3), city("京都", 3)]),
    );
    expect(plan.request.cities).toEqual([
      {
        name: "東京",
        isNew: false,
        targetDays: 3,
        keepDayIds: ["d1", "d2", "d3"],
        lockedAttractions: [],
        mustSee: [],
      },
      {
        name: "京都",
        isNew: false,
        targetDays: 3,
        keepDayIds: ["d4", "d5"],
        lockedAttractions: [],
        mustSee: [],
      },
    ]);
    expect(plan.preview[1]).toEqual({
      name: "京都",
      isNew: false,
      daysBefore: 2,
      daysAfter: 3,
      removedDayNumbers: [],
      newDays: 1,
    });
  });

  it("takes a day off a city, keeping its leaving day and dropping its last sightseeing day", () => {
    const plan = ok(
      planRestructure(days, config, [city("東京", 2), city("京都", 2)]),
    );
    expect(plan.request.cities[0]).toMatchObject({
      targetDays: 2,
      keepDayIds: ["d1", "d3"],
    });
    expect(plan.preview[0]).toMatchObject({
      daysBefore: 3,
      daysAfter: 2,
      removedDayNumbers: [2],
      newDays: 0,
    });
  });

  it("inserts a new city without shifting days between its neighbours", () => {
    // 東京 and 京都 keep the counts the trip shows; 名古屋's 2 days include its arrival.
    const plan = ok(
      planRestructure(days, config, [
        city("東京", 3),
        city("名古屋", 2, true),
        city("京都", 2),
      ]),
    );
    expect(plan.request.cities).toEqual([
      // 東京's ride to 京都 gives way to 名古屋's own arrival day.
      {
        name: "東京",
        isNew: false,
        targetDays: 2,
        keepDayIds: ["d1", "d2", "d3"],
        lockedAttractions: [],
        mustSee: [],
      },
      {
        name: "名古屋",
        isNew: true,
        targetDays: 2,
        keepDayIds: [],
        lockedAttractions: [],
        mustSee: [],
      },
      // 京都 gains its arrival day from 名古屋 and still keeps day 4.
      {
        name: "京都",
        isNew: false,
        targetDays: 3,
        keepDayIds: ["d4", "d5"],
        lockedAttractions: [],
        mustSee: [],
      },
    ]);
    expect(plan.preview.map((c) => c.removedDayNumbers)).toEqual([[], [], []]);
  });

  it("refuses a city the trip doesn't have, or an existing one twice", () => {
    expect(
      planRestructure(days, config, [
        city("東京", 3),
        city("京都", 2),
        city("大阪", 2),
      ]),
    ).toMatchObject({
      ok: false,
      problem: "行程裡沒有「大阪」",
    });
    expect(
      planRestructure(days, config, [
        city("東京", 3),
        city("東京", 3),
        city("京都", 2),
      ]),
    ).toMatchObject({ ok: false });
  });

  // #420: the last city can move or go; the day flying home counts toward
  // whichever city is last.
  it("moves the last city before another, trading its day flying home for a day to it", () => {
    const plan = ok(
      planRestructure(days, config, [city("京都", 2), city("東京", 3)]),
    );
    // 京都: d4 and a new day to 東京; 東京: d1, d2 and d5, without its ride to 京都.
    expect(plan.request.cities).toMatchObject([
      { name: "京都", targetDays: 2, keepDayIds: ["d4", "d5"] },
      { name: "東京", targetDays: 3, keepDayIds: ["d1", "d2", "d3"] },
    ]);
    expect(plan.preview.map((c) => c.newDays)).toEqual([0, 0]);
    // d5 is rebuilt as 東京's day flying home; d3 is a transit day.
    expect(plan.keptAsIsDayIds).toEqual(["d4", "d1", "d2"]);
  });

  it("removes the last city, keeping its day flying home in the new last one", () => {
    const plan = ok(planRestructure(days, config, [city("東京", 3)]));
    expect(plan.request.cities).toMatchObject([
      { name: "東京", targetDays: 3, keepDayIds: ["d1", "d2", "d3"] },
    ]);
    expect(plan.preview[1]).toMatchObject({
      name: "京都",
      removed: true,
      removedDayNumbers: [4],
    });
  });

  it("counts the day flying home in a new city added at the end", () => {
    const plan = ok(
      planRestructure(days, config, [
        city("東京", 3),
        city("京都", 2),
        city("大阪", 2, true),
      ]),
    );
    // 京都 keeps d4 and gives d5 to 大阪: the ride from 京都 and d5, so
    // nothing else to plan but that ride.
    expect(plan.request.cities.map((c) => c.targetDays)).toEqual([3, 1, 2]);
    expect(plan.preview[1]).toMatchObject({ daysBefore: 2, daysAfter: 1 });
    expect(plan.preview[2].newDays).toBe(1);
  });

  it("keeps transit, return and booked days", () => {
    expect(
      planRestructure(days, config, [city("東京", 3), city("京都", 0)]),
    ).toMatchObject({ ok: false });
    const booked = days.map((d) =>
      d.id === "d2"
        ? {
            ...d,
            stops: [
              {
                id: "e",
                name: "演唱會",
                fixedEvent: { type: "concert", startTime: "19:00" },
              },
            ],
          }
        : d,
    );
    const withEvent = {
      preferences: {
        fixedEvents: [
          { type: "concert", date: "2026-12-02", startTime: "19:00" },
        ],
      },
    };
    // 東京 down to 1 day would drop day 2's concert and its leaving day.
    expect(
      planRestructure(booked, withEvent, [city("東京", 1), city("京都", 2)]),
    ).toMatchObject({ ok: false });
    const plan = ok(
      planRestructure(booked, withEvent, [city("東京", 2), city("京都", 2)]),
    );
    expect(plan.request.cities[0].keepDayIds).toEqual(["d2", "d3"]);
  });

  it("refuses a route that changes nothing or runs too long", () => {
    expect(
      planRestructure(days, config, [city("東京", 3), city("京都", 2)]),
    ).toMatchObject({ ok: false });
    expect(
      planRestructure(days, config, [city("東京", 3), city("京都", 99)]),
    ).toMatchObject({ ok: false });
  });
});

// #532: the traveler names the days of a stay to keep.
describe("planRestructure keeping the days the traveler named", () => {
  const keeping = (name: string, n: number, keepDays: number[]) => ({
    ...city(name, n),
    keepDays,
  });

  it("keeps the named day instead of the default first one", () => {
    // 東京 down to 2 days: by default day 1 stays and day 2 goes.
    const plan = ok(
      planRestructure(days, config, [keeping("東京", 2, [2]), city("京都", 2)]),
    );
    expect(plan.request.cities[0].keepDayIds).toEqual(["d2", "d3"]);
    expect(plan.preview[0]).toMatchObject({ removedDayNumbers: [1] });
  });

  it("keeps a leaving day whether it's named or not", () => {
    const plan = ok(
      planRestructure(days, config, [
        keeping("東京", 2, [3, 2]),
        city("京都", 2),
      ]),
    );
    expect(plan.request.cities[0].keepDayIds).toEqual(["d2", "d3"]);
  });

  it("fills the room left with the default's days", () => {
    // 京都 up to 3 days keeps both of its days, the named one included.
    const plan = ok(
      planRestructure(days, config, [city("東京", 3), keeping("京都", 3, [5])]),
    );
    expect(plan.request.cities[1].keepDayIds).toEqual(["d4", "d5"]);
  });

  it("refuses a day that isn't the stay's", () => {
    expect(
      planRestructure(days, config, [keeping("東京", 2, [4]), city("京都", 2)]),
    ).toEqual({ ok: false, problem: "第 4 天不在「東京」這一段" });
    expect(
      planRestructure(days, config, [keeping("東京", 2, [9]), city("京都", 2)]),
    ).toEqual({ ok: false, problem: "第 9 天不在「東京」這一段" });
  });

  it("refuses more named days than the stay keeps at its new length", () => {
    expect(
      planRestructure(days, config, [
        keeping("東京", 2, [1, 2]),
        city("京都", 2),
      ]),
    ).toEqual({
      ok: false,
      problem: "「東京」調整後只能保留 1 天原本的行程，指定的天太多",
    });
  });

  it("counts a booked day in the room, since it always stays", () => {
    const booked = days.map((d) =>
      d.id === "d2"
        ? {
            ...d,
            stops: [
              {
                id: "e",
                name: "演唱會",
                fixedEvent: { type: "concert", startTime: "19:00" },
              },
            ],
          }
        : d,
    );
    const withEvent = {
      preferences: {
        fixedEvents: [
          { type: "concert", date: "2026-12-02", startTime: "19:00" },
        ],
      },
    };
    expect(
      planRestructure(booked, withEvent, [
        keeping("東京", 2, [1]),
        city("京都", 2),
      ]),
    ).toEqual({
      ok: false,
      problem:
        "「東京」調整後只能保留 1 天原本的行程（含 1 天預訂的行程），指定的天太多",
    });
  });

  it("refuses days to keep for a new city", () => {
    expect(
      planRestructure(days, config, [
        city("東京", 3),
        { ...city("大阪", 2, true), keepDays: [1] },
        city("京都", 2),
      ]),
    ).toEqual({
      ok: false,
      problem: "「大阪」是新加入的城市，沒有原本的天可以保留",
    });
  });

  it("goes by the default when keepDays is null, as before", () => {
    const plan = ok(
      planRestructure(days, config, [
        { ...city("東京", 2), keepDays: null },
        city("京都", 2),
      ]),
    );
    expect(plan.request.cities[0].keepDayIds).toEqual(["d1", "d3"]);
  });
});

// 東京 days 1–2 (day 2 to 京都), 京都 days 3–4 (day 4 to 大阪), 大阪 days 5–6 (day 6 flies home).
const threeCities = [
  { id: "t1", day: 1, waypointCity: "東京", stops: [] },
  {
    id: "t2",
    day: 2,
    waypointCity: "東京",
    isTransitDay: true,
    transitTo: "京都",
    stops: [],
  },
  { id: "t3", day: 3, waypointCity: "京都", stops: [] },
  {
    id: "t4",
    day: 4,
    waypointCity: "京都",
    isTransitDay: true,
    transitTo: "大阪",
    stops: [],
  },
  { id: "t5", day: 5, waypointCity: "大阪", stops: [] },
  { id: "t6", day: 6, waypointCity: "大阪", stops: [] },
];

describe("planRestructure removing and reordering cities", () => {
  it("removes a city, sending all its days to the trash", () => {
    const plan = ok(
      planRestructure(threeCities, config, [city("東京", 2), city("大阪", 2)]),
    );
    expect(plan.request.cities).toEqual([
      {
        name: "東京",
        isNew: false,
        targetDays: 2,
        keepDayIds: ["t1", "t2"],
        lockedAttractions: [],
        mustSee: [],
      },
      {
        name: "大阪",
        isNew: false,
        targetDays: 2,
        keepDayIds: ["t5", "t6"],
        lockedAttractions: [],
        mustSee: [],
      },
    ]);
    expect(plan.preview[2]).toEqual({
      name: "京都",
      isNew: false,
      daysBefore: 2,
      daysAfter: 0,
      removedDayNumbers: [3, 4],
      newDays: 0,
      removed: true,
    });
  });

  it("swaps two cities, each taking its days along", () => {
    const plan = ok(
      planRestructure(threeCities, config, [
        city("京都", 2),
        city("東京", 2),
        city("大阪", 2),
      ]),
    );
    expect(plan.request.cities.map((c) => [c.name, c.keepDayIds])).toEqual([
      ["京都", ["t3", "t4"]],
      ["東京", ["t1", "t2"]],
      ["大阪", ["t5", "t6"]],
    ]);
    expect(plan.preview.every((c) => c.removedDayNumbers.length === 0)).toBe(
      true,
    );
  });

  it("won't remove a city with a booked event", () => {
    const booked = threeCities.map((d) =>
      d.id === "t3"
        ? {
            ...d,
            stops: [
              {
                id: "e",
                name: "演唱會",
                fixedEvent: { type: "concert", startTime: "19:00" },
              },
            ],
          }
        : d,
    );
    const withEvent = {
      preferences: {
        fixedEvents: [
          { type: "concert", date: "2026-12-03", startTime: "19:00" },
        ],
      },
    };
    const plan = planRestructure(booked, withEvent, [
      city("東京", 2),
      city("大阪", 2),
    ]);
    expect(plan).toMatchObject({ ok: false });
    expect(!plan.ok && plan.problem).toContain("不能刪掉這個城市");
  });

  it("keeps a route that meets the flights on them", () => {
    // NRT lands in 東京, KIX leaves from 大阪.
    const flights = {
      flightInfo: { arrivalCity: "NRT", returnDepartureCity: "KIX" },
    };
    expect(
      planRestructure(threeCities, flights, [
        city("京都", 2),
        city("東京", 2),
        city("大阪", 2),
      ]),
    ).toMatchObject({
      ok: false,
      problem: "去程降落在東京，第一個城市要是東京或新加入的城市",
    });
    expect(
      planRestructure(threeCities, flights, [city("京都", 2), city("大阪", 2)]),
    ).toMatchObject({ ok: false });
    // A new first city starts with its ride from the airport.
    expect(
      planRestructure(threeCities, flights, [
        city("橫濱", 2, true),
        city("東京", 2),
        city("京都", 2),
        city("大阪", 2),
      ]),
    ).toMatchObject({
      ok: true,
    });
    // A new city after the one the flight home leaves from goes before it (#544).
    const kobe = ok(
      planRestructure(threeCities, flights, [
        city("東京", 2),
        city("京都", 2),
        city("大阪", 2),
        city("神戶", 2, true),
      ]),
    );
    expect(kobe.cities.map((c) => c.name)).toEqual([
      "東京",
      "京都",
      "神戶",
      "大阪",
    ]);
    expect(kobe.note).toBe("「神戶」排在大阪前面：回程從大阪起飛");
    // An existing city out of place still isn't moved.
    expect(
      planRestructure(threeCities, flights, [
        city("東京", 2),
        city("大阪", 2),
        city("京都", 2),
      ]),
    ).toMatchObject({
      ok: false,
      problem: "回程從大阪起飛，最後一個城市要是大阪",
    });
    // A trip that already doesn't meet a flight isn't held to it.
    const elsewhere = {
      flightInfo: { arrivalCity: "KIX", returnDepartureCity: "NRT" },
    };
    expect(
      planRestructure(threeCities, elsewhere, [
        city("京都", 2),
        city("東京", 2),
        city("大阪", 2),
      ]),
    ).toMatchObject({ ok: true });
  });
});

describe("planRestructure with a city visited twice", () => {
  const at = (name: string, n: number, firstDay: number) => ({
    name,
    days: n,
    isNew: false,
    firstDay,
  });

  it("adds a new stay in a city the trip already has", () => {
    // 東京, 大阪, then back to 東京 before 京都 (which holds the flight home).
    const trip = [
      ...threeCities.slice(0, 2),
      { id: "t3", day: 3, waypointCity: "京都", stops: [] },
      { id: "t4", day: 4, waypointCity: "京都", stops: [] },
    ];
    const plan = ok(
      planRestructure(trip, config, [
        at("東京", 2, 1),
        city("大阪", 2, true),
        city("東京", 2, true),
        at("京都", 2, 3),
      ]),
    );
    expect(plan.request.cities.map((c) => [c.name, c.isNew])).toEqual([
      ["東京", false],
      ["大阪", true],
      ["東京", true],
      ["京都", false],
    ]);
  });

  it("matches a city with one stay even when its firstDay is off", () => {
    // The model gave the first days after the change (#429): 京都 starts
    // on day 3 and 大阪 on day 5 now, not 2 and 4.
    const plan = ok(
      planRestructure(threeCities, config, [
        at("東京", 1, 1),
        at("京都", 2, 2),
        at("大阪", 3, 4),
      ]),
    );
    expect(
      plan.request.cities.map((c) => [c.name, c.targetDays, c.keepDayIds]),
    ).toEqual([
      ["東京", 1, ["t2"]],
      ["京都", 2, ["t3", "t4"]],
      ["大阪", 3, ["t5", "t6"]],
    ]);
  });

  it("refuses two stays in the same city side by side", () => {
    expect(
      planRestructure(threeCities, config, [
        city("東京", 2),
        city("東京", 2, true),
        city("京都", 2),
        city("大阪", 2),
      ]),
    ).toMatchObject({
      ok: false,
      problem: "「東京」不能連續排兩段，請合併成一段再調整天數",
    });
  });

  describe("on a trip that already comes back to 東京", () => {
    // 東京 r1–r2 (r2 to 京都), 京都 r3–r4 (r4 back to 東京), 東京 r5–r6 (r6 flies home).
    const revisit = [
      { id: "r1", day: 1, waypointCity: "東京", stops: [] },
      {
        id: "r2",
        day: 2,
        waypointCity: "東京",
        isTransitDay: true,
        transitTo: "京都",
        stops: [],
      },
      { id: "r3", day: 3, waypointCity: "京都", stops: [] },
      {
        id: "r4",
        day: 4,
        waypointCity: "京都",
        isTransitDay: true,
        transitTo: "東京",
        stops: [],
      },
      { id: "r5", day: 5, waypointCity: "東京", stops: [] },
      { id: "r6", day: 6, waypointCity: "東京", stops: [] },
    ];

    it("changes one stay, found by its first day", () => {
      const plan = ok(
        planRestructure(revisit, config, [
          at("東京", 2, 1),
          at("京都", 2, 3),
          at("東京", 3, 5),
        ]),
      );
      expect(
        plan.request.cities.map((c) => [c.name, c.targetDays, c.keepDayIds]),
      ).toEqual([
        ["東京", 2, ["r1", "r2"]],
        ["京都", 2, ["r3", "r4"]],
        ["東京", 3, ["r5", "r6"]],
      ]);
    });

    it("asks which stay when the name alone could be either", () => {
      expect(
        planRestructure(revisit, config, [
          city("東京", 2),
          city("京都", 2),
          city("東京", 3),
        ]),
      ).toMatchObject({
        ok: false,
        problem: "「東京」在行程裡有 2 段，要說是從第幾天開始的那一段",
      });
      expect(
        planRestructure(revisit, config, [
          at("東京", 2, 1),
          at("京都", 2, 3),
          at("東京", 3, 4),
        ]),
      ).toMatchObject({
        ok: false,
        problem: "「東京」沒有從第 4 天開始的那一段",
      });
      expect(
        planRestructure(revisit, config, [
          at("東京", 2, 5),
          at("京都", 2, 3),
          at("東京", 3, 5),
        ]),
      ).toMatchObject({ ok: false });
    });

    it("drops the first stay", () => {
      const plan = ok(
        planRestructure(revisit, config, [at("京都", 2, 3), at("東京", 2, 5)]),
      );
      expect(plan.preview.find((c) => c.removed)).toMatchObject({
        name: "東京",
        removedDayNumbers: [1, 2],
      });
    });
  });
});

describe("planRestructure — a new city's must-see places (ADR-0037)", () => {
  const place = (n: number) => ({
    placeId: `osm:n${n}`,
    name: `景點${n}`,
    lat: 34.4,
    lng: 132.45,
    address: "",
    types: ["tourist_attraction"],
  });
  // 廣島 in the middle: its ride in, one sightseeing day, then on to 京都.
  const withHiroshima = (mustSee: ReturnType<typeof place>[], n = 2) => [
    city("東京", 3),
    { ...city("廣島", n, true), mustSee },
    city("京都", 2),
  ];

  it("plans them for the new city and lists them in the preview", () => {
    const plan = ok(
      planRestructure(days, config, withHiroshima([place(1), place(2)])),
    );
    const hiroshima = plan.request.cities[1];
    expect(hiroshima.mustSee.map((p) => p.placeId)).toEqual([
      "osm:n1",
      "osm:n2",
    ]);
    expect(plan.request.cities[0].mustSee).toEqual([]);
    expect(plan.preview[1].mustSee).toEqual(["景點1", "景點2"]);
    expect(plan.preview[0]).not.toHaveProperty("mustSee");
  });

  it("refuses more than the city's days can take", () => {
    const plan = planRestructure(
      days,
      config,
      withHiroshima([place(1), place(2), place(3)]),
    );
    expect(plan).toEqual({
      ok: false,
      problem: "「廣島」的 1 天最多排 2 個必去景點",
    });
  });

  it("refuses them for a city that only has its day arriving", () => {
    const plan = planRestructure(days, config, withHiroshima([place(1)], 1));
    expect(plan).toMatchObject({
      ok: false,
      problem: expect.stringContaining("只有移動日"),
    });
  });

  it("refuses them for a city already on the trip", () => {
    const plan = planRestructure(days, config, [
      { ...city("東京", 4), mustSee: [place(1)] },
      city("京都", 2),
    ]);
    expect(plan).toMatchObject({
      ok: false,
      problem: expect.stringContaining("只有新加入的城市"),
    });
  });

  it("plans a card saved before them as before", () => {
    const plan = ok(
      planRestructure(days, config, [
        city("東京", 3),
        city("廣島", 2, true),
        city("京都", 2),
      ]),
    );
    expect(plan.request.cities.every((c) => c.mustSee.length === 0)).toBe(true);
  });
});

describe("planRestructure — a new city on a one-city trip (#544)", () => {
  // 東京 5 days, landing at and flying home from NRT.
  const tokyo = Array.from({ length: 5 }, (_, i) => ({
    id: `k${i + 1}`,
    day: i + 1,
    waypointCity: "東京",
    stops: [],
  }));
  const narita = {
    flightInfo: { arrivalCity: "NRT", returnDepartureCity: "NRT" },
  };

  it("puts a new city put last before the city the flight home leaves from", () => {
    const plan = ok(
      planRestructure(tokyo, narita, [city("東京", 3), city("京都", 2, true)]),
    );
    expect(plan.cities.map((c) => c.name)).toEqual(["京都", "東京"]);
    expect(plan.request.cities.map((c) => c.name)).toEqual(["京都", "東京"]);
    expect(plan.note).toBe("「京都」排在東京前面：回程從東京起飛");
    // The days the model gave each city, the trip's length unchanged.
    expect(plan.preview.map((c) => [c.name, c.daysAfter])).toEqual([
      ["京都", 2],
      ["東京", 3],
    ]);
  });

  it("plans a new first city as it is, with no note", () => {
    const plan = ok(
      planRestructure(tokyo, narita, [city("京都", 2, true), city("東京", 3)]),
    );
    expect(plan.cities.map((c) => c.name)).toEqual(["京都", "東京"]);
    expect(plan.note).toBeUndefined();
    // 東京's day from 京都 isn't one more: the trip stays 5 days.
    expect(plan.preview.map((c) => [c.name, c.daysAfter])).toEqual([
      ["京都", 2],
      ["東京", 3],
    ]);
  });

  it("keeps the trip's length with two new cities ahead of it", () => {
    const plan = ok(
      planRestructure(tokyo, narita, [
        city("大阪", 2, true),
        city("京都", 1, true),
        city("東京", 2),
      ]),
    );
    expect(plan.preview.map((c) => [c.name, c.daysAfter])).toEqual([
      ["大阪", 2],
      ["京都", 1],
      ["東京", 2],
    ]);
  });

  it("doesn't move cities on a trip that doesn't fly home from its last city", () => {
    const plan = ok(
      planRestructure(tokyo, config, [city("東京", 3), city("京都", 2, true)]),
    );
    expect(plan.cities.map((c) => c.name)).toEqual(["東京", "京都"]);
    expect(plan.note).toBeUndefined();
  });
});
