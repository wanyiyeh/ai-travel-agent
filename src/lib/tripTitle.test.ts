import { describe, expect, it } from "vitest";
import { retitleForDayCount } from "@/lib/tripTitle";

describe("retitleForDayCount", () => {
  it("rewrites the trip's day count, in the title's own numerals", () => {
    expect(retitleForDayCount("首爾 5 天", 5, 6)).toBe("首爾 6 天");
    expect(retitleForDayCount("首爾5天自由行", 5, 6)).toBe("首爾6天自由行");
    expect(retitleForDayCount("京阪五日遊", 5, 7)).toBe("京阪七日遊");
    expect(retitleForDayCount("北海道十天", 10, 12)).toBe("北海道十二天");
    expect(retitleForDayCount("東京兩天", 2, 3)).toBe("東京三天");
    expect(retitleForDayCount("歐洲二十一天", 21, 20)).toBe("歐洲二十天");
  });

  it("rewrites the nights that go with it", () => {
    expect(retitleForDayCount("東京5天4夜", 5, 4)).toBe("東京4天3夜");
    expect(retitleForDayCount("沖繩五天四夜", 5, 6)).toBe("沖繩六天五夜");
  });

  it("leaves numbers that aren't the day count alone", () => {
    expect(retitleForDayCount("3 城 8 天", 7, 8)).toBe("3 城 8 天");
    expect(retitleForDayCount("11月5日出發 東京", 5, 6)).toBe(
      "11月5日出發 東京",
    );
  });

  it("returns the title as is when it names no day count or nothing changed", () => {
    expect(retitleForDayCount("首爾美食之旅", 5, 6)).toBe("首爾美食之旅");
    expect(retitleForDayCount("首爾 5 天", 5, 5)).toBe("首爾 5 天");
  });
});
