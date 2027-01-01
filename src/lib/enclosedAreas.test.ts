import { describe, expect, it } from "vitest";

import {
  inSameArea,
  isClosedForSeason,
  isInClosedArea,
} from "@/lib/enclosedAreas";

const KAMIKOCHI = { lat: 36.2462, lng: 137.6355 };
const MYOJIN_BRIDGE = { lat: 36.2526, lng: 137.6662 };
const NISHIHO_VIEWPOINT = { lat: 36.2682, lng: 137.6016 };
const MATSUMOTO = { lat: 36.238, lng: 137.972 };

describe("isInClosedArea", () => {
  it.each([
    ["2026-11-15", false],
    ["2026-11-16", true],
    ["2027-01-10", true],
    ["2027-04-16", true],
    ["2027-04-17", false],
  ])("上高地 on %s: %s", (date, closed) => {
    expect(isInClosedArea(KAMIKOCHI, date)).toBe(closed);
    expect(isInClosedArea(MYOJIN_BRIDGE, date)).toBe(closed);
  });

  it("closes nothing outside", () => {
    expect(isInClosedArea(MATSUMOTO, "2027-01-10")).toBe(false);
    expect(isInClosedArea(NISHIHO_VIEWPOINT, "2027-01-10")).toBe(false);
  });
});

describe("isClosedForSeason", () => {
  it("goes by the place's own months outside the areas", () => {
    expect(isClosedForSeason(MATSUMOTO, "2027-01-10", [1, 2])).toBe(true);
    expect(isClosedForSeason(MATSUMOTO, "2027-03-01", [1, 2])).toBe(false);
    expect(isClosedForSeason(MATSUMOTO, "2027-01-10")).toBe(false);
  });

  it("goes by an area's exact dates over them", () => {
    const months = [1, 2, 3, 12];
    expect(isClosedForSeason(KAMIKOCHI, "2027-04-10", months)).toBe(true);
    expect(isClosedForSeason(KAMIKOCHI, "2026-11-20", months)).toBe(true);
    expect(isClosedForSeason(KAMIKOCHI, "2027-05-01", [5])).toBe(false);
  });
});

describe("inSameArea", () => {
  it("keeps 上高地 to its own valley, and leaves ordinary places alone", () => {
    expect(inSameArea(KAMIKOCHI, MYOJIN_BRIDGE)).toBe(true);
    expect(inSameArea(KAMIKOCHI, NISHIHO_VIEWPOINT)).toBe(false);
    expect(inSameArea(MATSUMOTO, NISHIHO_VIEWPOINT)).toBe(true);
  });
});
