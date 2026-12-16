import { describe, expect, it } from "vitest";
import {
  googleName,
  expectNoGoogleContent,
} from "@tests/contracts/googleContent";
import {
  dayLoads,
  daySummary,
  flightSummary,
  labelOf,
  replaceShownNames,
  tripCities,
  tripOverview,
  tripSummary,
} from "@/lib/chat/context";

const days = [
  {
    id: "d1",
    waypointCity: "東京",
    stops: [
      {
        id: "s1",
        placeId: "p1",
        name: googleName("淺草寺"),
        description: googleName("古寺"),
        time_of_day: "morning",
        duration_minutes: 60,
        transport_from_prev: "步行約 10 分鐘",
      },
      {
        id: "s2",
        placeId: "p2",
        name: googleName("晴空塔"),
        time_of_day: "afternoon",
        duration_minutes: 90,
      },
    ],
    meals: {
      lunch: { placeId: "m1", name: googleName("一蘭") },
      dinner: { placeId: "m2", name: googleName("鳥貴族") },
    },
    skippedMeals: ["snack"],
    accommodation: { placeId: "h1", name: googleName("飯店") },
    weatherNote: "日落約 16:30",
  },
  {
    id: "d2",
    waypointCity: "東京",
    isTransitDay: true,
    transitTo: "京都",
    stops: [
      {
        id: "s3",
        kind: "transit",
        name: "搭乘新幹線前往京都",
        duration_minutes: 140,
      },
      {
        id: "s4",
        placeId: "p1",
        name: googleName("淺草寺"),
        duration_minutes: 30,
      },
    ],
  },
];

describe("tripSummary", () => {
  const summary = tripSummary(days, "2026-12-01");

  it("keeps Google content out (ADR-0008)", () => {
    expectNoGoogleContent(summary);
    expect(summary).not.toContain("步行約 10 分鐘"); // a Routes time
  });

  it("gives dates, cities, slots, stays and the traveler-visible structure", () => {
    expect(summary).toContain("第1天（2026-12-01，東京）");
    expect(summary).toContain("第2天（2026-12-02，東京，移動日，前往京都）");
    expect(summary).toContain("第1站，上午，停留約 60 分鐘");
    expect(summary).toContain(
      "已排餐點：午餐、晚餐；旅客刪掉的餐點：點心；有住宿",
    );
    expect(summary).toContain("天氣：日落約 16:30");
  });

  it("names a transit ride, which is our own text", () => {
    expect(summary).toContain(
      "第1站，停留約 140 分鐘，城市間交通：搭乘新幹線前往京都",
    );
  });

  it("leaves dates out when the trip has none", () => {
    expect(tripSummary(days, "")).toContain("第1天（東京）");
  });
});

describe("tripOverview, daySummary, dayLoads (PLAN-007)", () => {
  it("gives only each day's heading in the overview", () => {
    const overview = tripOverview(days, "2026-12-01");
    expect(overview.split("\n")).toEqual([
      "第1天（2026-12-01，東京）",
      "第2天（2026-12-02，東京，移動日，前往京都）",
    ]);
  });

  it("gives one day exactly as the full summary does, or null past the end", () => {
    const summary = tripSummary(days, "2026-12-01");
    expect(summary).toBe(
      [
        daySummary(days, "2026-12-01", 1),
        daySummary(days, "2026-12-01", 2),
      ].join("\n"),
    );
    expect(daySummary(days, "2026-12-01", 3)).toBeNull();
    expect(daySummary(days, "2026-12-01", 0)).toBeNull();
  });

  it("counts stops and stay without the transit ride", () => {
    expect(
      dayLoads(days, "2026-12-01").map(({ stops, stayMinutes }) => ({
        stops,
        stayMinutes,
      })),
    ).toEqual([
      { stops: 2, stayMinutes: 150 },
      { stops: 1, stayMinutes: 30 },
    ]);
  });
});

describe("tripCities", () => {
  it("lists the route's cities once, in order", () => {
    expect(tripCities(days)).toEqual(["東京", "京都"]);
  });
});

describe("labelOf", () => {
  it("places stops, meals and lodging, and rejects what the trip doesn't have", () => {
    expect(labelOf(days, { kind: "stop", stopId: "s2" })).toBe("第1天第2站");
    expect(
      labelOf(days, { kind: "meal", dayId: "d1", mealType: "dinner" }),
    ).toBe("第1天的晚餐");
    expect(labelOf(days, { kind: "accommodation", dayId: "d1" })).toBe(
      "第1天的住宿",
    );
    expect(labelOf(days, { kind: "stop", stopId: "nope" })).toBeNull();
    expect(
      labelOf(days, { kind: "meal", dayId: "d1", mealType: "breakfast" }),
    ).toBeNull();
    expect(labelOf(days, { kind: "accommodation", dayId: "d2" })).toBeNull();
  });
});

describe("replaceShownNames", () => {
  const shown = [
    {
      ref: { kind: "stop" as const, stopId: "s1" },
      name: googleName("淺草寺"),
    },
    {
      ref: { kind: "stop" as const, stopId: "s4" },
      name: googleName("淺草寺"),
    },
    {
      ref: { kind: "stop" as const, stopId: "s2" },
      name: googleName("晴空塔"),
    },
    {
      ref: { kind: "meal" as const, dayId: "d1", mealType: "dinner" as const },
      name: "Torikizoku",
    },
  ];

  it("swaps a typed name for where it sits, so no Google name reaches the model", () => {
    const text = replaceShownNames(
      `把${googleName("晴空塔")}移到上午`,
      days,
      shown,
    );
    expect(text).toBe("把「第1天第2站」移到上午");
    expectNoGoogleContent(text);
  });

  it("lists every place a repeated name could mean", () => {
    expect(
      replaceShownNames(`不要去${googleName("淺草寺")}`, days, shown),
    ).toBe("不要去「第1天第1站或第2天第2站」");
  });

  it("ignores case and full-width forms but keeps the rest of the message as typed", () => {
    expect(replaceShownNames("ＴＯＲＩＫＩＺＯＫＵ 換掉 OK", days, shown)).toBe(
      "「第1天的晚餐」 換掉 OK",
    );
    expect(replaceShownNames("好，torikizoku（晚上）換掉！", days, shown)).toBe(
      "好，「第1天的晚餐」（晚上）換掉！",
    );
  });

  it("tries longer names first", () => {
    const nested = [
      { ref: { kind: "stop" as const, stopId: "s1" }, name: "淺草寺" },
      { ref: { kind: "stop" as const, stopId: "s2" }, name: "淺草" },
    ];
    expect(replaceShownNames("淺草寺和淺草", days, nested)).toBe(
      "「第1天第1站」和「第1天第2站」",
    );
  });

  it("skips names the trip doesn't have and one-character names", () => {
    const odd = [
      { ref: { kind: "stop" as const, stopId: "gone" }, name: "清水寺" },
      { ref: { kind: "stop" as const, stopId: "s1" }, name: "寺" },
    ];
    expect(replaceShownNames("清水寺的寺", days, odd)).toBe("清水寺的寺");
  });
});

describe("flightSummary", () => {
  it("names both legs with codes, cities, dates and times", () => {
    const config = {
      flightInfo: {
        departureCity: "TPE",
        arrivalCity: "NRT",
        returnDepartureCity: "KIX",
        returnArrivalCity: "TPE",
        departureDate: "2026-12-01",
        returnDate: "2026-12-06",
        arrivalTime: "14:30",
        returnDepartureTime: "18:05",
      },
    };
    expect(flightSummary(config)).toBe(
      "去程：TPE（台北） → NRT（東京），2026-12-01，14:30 抵達\n回程：KIX（大阪） → TPE（台北），2026-12-06，18:05 起飛",
    );
  });

  it("is empty for a trip without flights", () => {
    expect(flightSummary({})).toBe("");
    expect(flightSummary(null)).toBe("");
  });

  it("gives a domestic trip's times from home", () => {
    const summary = flightSummary({
      flightInfo: {
        tripType: "domestic",
        departureCity: "TW-TPE",
        arrivalCity: "TW-HUN",
        returnDepartureCity: "TW-HUN",
        departureDate: "2026-12-01",
        returnDate: "2026-12-03",
        homeDepartureTime: "08:00",
        homeArrivalTime: "20:00",
      },
    });
    expect(summary).toContain("08:00 從家裡出發");
    expect(summary).toContain("20:00 回到家");
    expect(summary).toContain("國內行程");
  });
});
