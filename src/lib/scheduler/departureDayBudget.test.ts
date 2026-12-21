import { describe, expect, it } from "vitest";
import {
  computeDepartureDayBudget,
  stopsBeforeCutoff,
} from "@/lib/scheduler/departureDayBudget";

describe("computeDepartureDayBudget", () => {
  it("ends the stops half an hour before leaving on a 國內 trip, not 3 hours", () => {
    expect(
      computeDepartureDayBudget(16 * 60 + 30, 9 * 60, 0, 30).cutoffMinute,
    ).toBe(16 * 60);
  });

  it("fits the max stop count when there's most of a day before the flight", () => {
    // 15:30 flight, 3hr buffer -> cutoff 12:30, default day start 08:00 -> 270min available
    const result = computeDepartureDayBudget(15 * 60 + 30);
    expect(result.cutoffMinute).toBe(12 * 60 + 30);
    expect(result.estimatedCount).toBe(3);
  });

  it("returns zero stops when the flight is too early to leave any time", () => {
    // 08:00 flight, 3hr buffer -> cutoff 05:00, before the 08:00 day start
    const result = computeDepartureDayBudget(8 * 60);
    expect(result.cutoffMinute).toBe(5 * 60);
    expect(result.estimatedCount).toBe(0);
  });

  it("returns zero stops when the cutoff lands exactly at the day start", () => {
    const result = computeDepartureDayBudget(11 * 60, 8 * 60);
    expect(result.cutoffMinute).toBe(8 * 60);
    expect(result.estimatedCount).toBe(0);
  });

  it("estimates a partial count for a modest window (1 stop)", () => {
    // 13:00 flight -> cutoff 10:00 -> 120min available -> floor(120/90) = 1
    const result = computeDepartureDayBudget(13 * 60);
    expect(result.estimatedCount).toBe(1);
  });

  it("estimates a partial count for a modest window (2 stops)", () => {
    // 14:00 flight -> cutoff 11:00 -> 180min available -> floor(180/90) = 2
    const result = computeDepartureDayBudget(14 * 60);
    expect(result.estimatedCount).toBe(2);
  });

  it("falls back to a conservative default cutoff when no return time is given", () => {
    const result = computeDepartureDayBudget(undefined);
    expect(result.cutoffMinute).toBe(14 * 60);
    expect(result.estimatedCount).toBe(3);
  });

  it("respects a custom dayStartMinute", () => {
    // Same 15:30 flight as the first test, but day starts later at 10:00 ->
    // cutoff still 12:30, only 150min available -> floor(150/90) = 1
    const result = computeDepartureDayBudget(15 * 60 + 30, 10 * 60);
    expect(result.estimatedCount).toBe(1);
  });
});

describe("computeDepartureDayBudget with a car to return", () => {
  it("ends the day's stops earlier by the extra time", () => {
    // 17:00 flight: 3h buffer -> 14:00, minus 30 minutes to return the car.
    expect(computeDepartureDayBudget(17 * 60, 9 * 60, 30).cutoffMinute).toBe(
      13 * 60 + 30,
    );
  });
});

describe("stopsBeforeCutoff (#490)", () => {
  type Stop = { id: string; minutes: number; score: number };
  // Back to back from 9:00 with an hour's lunch at noon, like the return day.
  const schedule = (stops: Stop[]) => {
    let at = 9 * 60;
    return stops.map((s) => {
      if (at >= 12 * 60 && at < 13 * 60) at = 13 * 60;
      const out = { id: s.id, endMinute: at + s.minutes };
      at += s.minutes + 15;
      return out;
    });
  };
  const score = (s: Stop) => s.score;
  const ids = (out: { id: string }[]) => out.map((s) => s.id);
  const cutoff = 14 * 60 + 50;

  it("keeps the day as scheduled when everything ends by the cutoff", () => {
    const stops = [
      { id: "a", minutes: 60, score: 1 },
      { id: "b", minutes: 60, score: 9 },
    ];
    expect(ids(stopsBeforeCutoff(stops, schedule, score, cutoff))).toEqual([
      "a",
      "b",
    ]);
  });

  it("drops a long, little-wanted first stop rather than the wanted ones behind it", () => {
    // 首爾's return day: a 3-hour museum first, then 清溪川 and 宗廟.
    const stops = [
      { id: "museum", minutes: 180, score: 4.9 },
      { id: "stream", minutes: 150, score: 7.1 },
      { id: "palace", minutes: 120, score: 7.1 },
    ];
    expect(ids(stopsBeforeCutoff(stops, schedule, score, cutoff))).toEqual([
      "stream",
      "palace",
    ]);
  });

  it("never keeps fewer stops than trimming the tail", () => {
    // Dropping the short low one first leaves only the long one.
    const stops = [
      { id: "short", minutes: 60, score: 1 },
      { id: "short2", minutes: 60, score: 2 },
      { id: "long", minutes: 300, score: 9 },
    ];
    expect(ids(stopsBeforeCutoff(stops, schedule, score, cutoff))).toEqual([
      "short",
      "short2",
    ]);
  });

  it("returns nothing when not even one stop fits", () => {
    const stops = [{ id: "a", minutes: 600, score: 5 }];
    expect(stopsBeforeCutoff(stops, schedule, score, cutoff)).toEqual([]);
  });
});
