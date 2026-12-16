import { describe, expect, it } from "vitest";
import { LlmToolError } from "@/lib/llm";
import { wrapUntrusted } from "@/lib/untrustedInput";
import { chatTools } from "@/lib/chat/tools";
import { daySummary } from "@/lib/chat/context";

const days = [
  {
    id: "d1",
    waypointCity: "東京",
    stops: [
      { id: "s1", duration_minutes: 60 },
      { id: "s2", duration_minutes: 90 },
    ],
  },
  {
    id: "d2",
    waypointCity: "東京",
    isTransitDay: true,
    transitTo: "京都",
    stops: [
      { id: "s3", kind: "transit", duration_minutes: 140 },
      { id: "s4", duration_minutes: 30 },
    ],
  },
];

const [getDay, compareDays] = chatTools(days, "2026-12-01");

describe("get_day", () => {
  it("returns the day as the full summary shows it, wrapped as data", () => {
    expect(getDay.run({ dayNumber: 2 })).toBe(
      wrapUntrusted(daySummary(days, "2026-12-01", 2)!),
    );
  });

  it.each([0, 3])(
    "tells the model day %i doesn't exist, so it can correct itself",
    (dayNumber) => {
      expect(() => getDay.run({ dayNumber })).toThrow(LlmToolError);
      expect(() => getDay.run({ dayNumber })).toThrow("這趟行程共 2 天");
    },
  );

  it("only accepts a whole day number", () => {
    expect(getDay.input.safeParse({ dayNumber: 1.5 }).success).toBe(false);
    expect(getDay.input.safeParse({}).success).toBe(false);
  });
});

describe("compare_days", () => {
  it("counts each day's stops and stay without the city-to-city ride", () => {
    const result = compareDays.run({});
    expect(result).toContain(
      "第1天（2026-12-01，東京）：2 站，總停留 150 分鐘",
    );
    expect(result).toContain(
      "第2天（2026-12-02，東京，移動日，前往京都）：1 站，總停留 30 分鐘",
    );
  });

  it("says so for a trip with no days", () => {
    expect(chatTools([], "")[1].run({})).toContain("沒有任何一天");
  });
});
