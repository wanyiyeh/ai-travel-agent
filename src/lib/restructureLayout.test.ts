import { describe, expect, it } from "vitest";
import { blockStartDays, type LayoutCity } from "@/lib/restructureLayout";

// 東京 d1-d3, 大阪 added before it.
const tokyo = (
  targetDays: number,
  keepDayIds = ["d1", "d2", "d3"],
): LayoutCity => ({ isNew: false, targetDays, keepDayIds });
const osaka: LayoutCity = { isNew: true, targetDays: 2, keepDayIds: [] };

describe("blockStartDays", () => {
  it("starts each block after the ones before it", () => {
    expect(blockStartDays([tokyo(3)])).toEqual([1]);
    expect(blockStartDays([osaka, tokyo(3)])).toEqual([1, 3]);
  });

  it("counts the day flying home in the last city, wherever it came from (#420)", () => {
    // 大阪 added last takes d3 over: 東京 is 2 days, 大阪 3 (transit, a day, d3).
    expect(blockStartDays([tokyo(2), { ...osaka, targetDays: 3 }])).toEqual([
      1, 3,
    ]);
  });
});
