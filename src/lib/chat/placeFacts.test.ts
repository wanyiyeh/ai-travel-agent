import { describe, expect, it } from "vitest";
import { LlmToolError } from "@/lib/llm";
import { wrapUntrusted } from "@/lib/untrustedInput";
import { chatTools } from "@/lib/chat/tools";
import {
  GetPlaceInput,
  HOLIDAY_NOTE,
  NO_PLACE_FACTS,
  placeFacts,
} from "@/lib/chat/placeFacts";

// 2026-12-01 is a Tuesday, 2026-12-02 a Wednesday.
const DEPARTURE = "2026-12-01";

const days = [
  {
    id: "d1",
    waypointCity: "東京",
    stops: [
      {
        id: "s1",
        name: "東京國立博物館",
        placeId: "osm:w123",
        description: "日本最古老的博物館。",
        openingHours: "Mo-Su 09:30-17:00; Tu off",
        website: "https://www.tnm.jp/",
        duration_minutes: 90,
      },
      { id: "s2", name: "某個公園", placeId: "osm:n9", duration_minutes: 30 },
      {
        id: "s3",
        name: "壽司店",
        placeId: "osm:n7",
        openingHours: "Mo-Fr 11:00-14:00 Sa",
        duration_minutes: 60,
      },
      {
        id: "s4",
        name: "teamLab",
        duration_minutes: 120,
        fixedEvent: { time: "18:00" },
      },
    ],
    meals: {
      dinner: {
        name: "一蘭",
        placeId: "osm:n5",
        cuisine: "ramen",
        openingHours: "24/7",
        description: "餐廳・拉麵",
      },
    },
    accommodation: {
      name: "某飯店",
      area: "上野",
      placeId: "osm:n3",
      description: "飯店",
      openingHours: "24/7",
    },
  },
  {
    id: "d2",
    waypointCity: "東京",
    isTransitDay: true,
    transitTo: "京都",
    stops: [
      {
        id: "s5",
        kind: "transit",
        name: "新幹線",
        duration_minutes: 140,
      },
      {
        id: "s6",
        name: "東京國立博物館",
        placeId: "osm:w123",
        openingHours: "Mo-Su 09:30-17:00; Tu off",
        duration_minutes: 60,
      },
    ],
    accommodation: { area: "京都車站" },
  },
];

const stop = (dayNumber: number, stopNumber: number) =>
  placeFacts(days, DEPARTURE, {
    dayNumber,
    item: "stop",
    stopNumber,
    meal: null,
  });

describe("placeFacts", () => {
  it("works out from the trip's own date that a place is closed that day", () => {
    const result = stop(1, 1);
    expect(result).toContain("第1天第1站");
    expect(result).toContain("介紹：日本最古老的博物館。");
    expect(result).toContain("營業時間：");
    expect(result).toContain("行程這一天（2026-12-01）：公休");
    expect(result).toContain(HOLIDAY_NOTE);
  });

  it("says the same place is open on another day of the trip", () => {
    expect(stop(2, 2)).toContain("行程這一天（2026-12-02）：有營業");
  });

  it("says it isn't sure when the hours aren't in the subset it reads", () => {
    const result = stop(1, 3);
    expect(result).toContain("營業時間：");
    expect(result).toContain("看不懂營業時間的寫法，不確定");
    expect(result).not.toContain("公休");
  });

  it("says a place without any facts has none, rather than nothing", () => {
    expect(stop(1, 2)).toBe(`第1天第2站\n${NO_PLACE_FACTS}`);
  });

  it("never gives the model the place's name or website", () => {
    const result = stop(1, 1);
    expect(result).not.toContain("東京國立博物館");
    expect(result).not.toContain("tnm.jp");
  });

  it("has no place facts for a ride between cities or a booked event", () => {
    expect(stop(2, 1)).toBe("第2天第1站是城市間交通，沒有地點資料");
    expect(stop(1, 4)).toBe("第1天第4站是旅客預訂的固定行程，沒有地點資料");
  });

  it("reads a meal's cuisine and hours", () => {
    const result = placeFacts(days, DEPARTURE, {
      dayNumber: 1,
      item: "meal",
      stopNumber: null,
      meal: "dinner",
    });
    expect(result).toContain("第1天晚餐");
    expect(result).toContain("料理：拉麵");
    expect(result).toContain("24 小時營業");
    expect(result).toContain("行程這一天（2026-12-01）：有營業");
  });

  it("reads a stay without saying whether it's open that day", () => {
    const result = placeFacts(days, DEPARTURE, {
      dayNumber: 1,
      item: "lodging",
      stopNumber: null,
      meal: null,
    });
    expect(result).toContain("第1天的住宿");
    expect(result).toContain("介紹：飯店");
    expect(result).not.toContain("行程這一天");
    expect(result).not.toContain("某飯店");
  });

  it.each([
    [{ dayNumber: 3, item: "stop", stopNumber: 1, meal: null }, "共 2 天"],
    [{ dayNumber: 1, item: "stop", stopNumber: 9, meal: null }, "這天共 4 站"],
    [
      { dayNumber: 1, item: "stop", stopNumber: null, meal: null },
      "這天共 4 站",
    ],
    [
      { dayNumber: 1, item: "meal", stopNumber: null, meal: "lunch" },
      "第1天午餐沒有排",
    ],
    [{ dayNumber: 1, item: "meal", stopNumber: null, meal: null }, "要填 meal"],
    // A stay only planned as an area has no place yet.
    [
      { dayNumber: 2, item: "lodging", stopNumber: null, meal: null },
      "第2天沒有排住宿",
    ],
  ] as [GetPlaceInput, string][])(
    "tells the model what the trip doesn't have, so it can correct itself (%j)",
    (input, message) => {
      expect(() => placeFacts(days, DEPARTURE, input)).toThrow(LlmToolError);
      expect(() => placeFacts(days, DEPARTURE, input)).toThrow(message);
    },
  );

  it("says it isn't sure for a trip without a departure date", () => {
    const result = placeFacts(days, "", {
      dayNumber: 1,
      item: "stop",
      stopNumber: 1,
      meal: null,
    });
    expect(result).toContain("看不懂營業時間的寫法，不確定");
  });
});

describe("chatTools for an OpenStreetMap trip", () => {
  it("adds get_place, wrapped as data", () => {
    const tools = chatTools(days, DEPARTURE, { osm: true });
    expect(tools.map((t) => t.name)).toEqual([
      "get_day",
      "compare_days",
      "get_place",
    ]);
    const input = { dayNumber: 1, item: "stop", stopNumber: 1, meal: null };
    expect(tools[2].run(input)).toBe(
      wrapUntrusted(placeFacts(days, DEPARTURE, input as GetPlaceInput)),
    );
  });

  it("gives a Google trip the same tools as before", () => {
    expect(chatTools(days, DEPARTURE).map((t) => t.name)).toEqual([
      "get_day",
      "compare_days",
    ]);
  });

  it("requires every field, as strict tool use sends them", () => {
    expect(
      GetPlaceInput.safeParse({ dayNumber: 1, item: "stop", stopNumber: 1 })
        .success,
    ).toBe(false);
    expect(
      GetPlaceInput.safeParse({
        dayNumber: 1,
        item: "meal",
        stopNumber: null,
        meal: "dinner",
      }).success,
    ).toBe(true);
  });
});
