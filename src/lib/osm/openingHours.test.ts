import { describe, expect, it } from "vitest";

import { isClosedOn, isOpenAt } from "./openingHours";

// 2026-12-21 is a Monday.
const MON = "2026-12-21";
const TUE = "2026-12-22";
const FRI = "2026-12-25";
const SAT = "2026-12-26";
const SUN = "2026-12-27";
const at = (h: number, m = 0) => h * 60 + m;

describe("isClosedOn", () => {
  it("closes the day a weekly rule leaves out or marks off", () => {
    expect(isClosedOn("Tu-Su 09:00-16:30; Mo off", MON)).toBe(true);
    expect(isClosedOn("Tu-Su 09:00-16:30; Mo off", TUE)).toBe(false);
    expect(isClosedOn("Mo-Fr 10:00-18:00", SAT)).toBe(true);
    expect(isClosedOn("Mo-Fr 10:00-18:00", FRI)).toBe(false);
  });

  it("lets a later rule replace an earlier one for the same day", () => {
    expect(isClosedOn("Mo-Su 10:00-18:00; Mo off", MON)).toBe(true);
    expect(isClosedOn("Mo-Su 10:00-18:00; Mo off", SUN)).toBe(false);
    expect(isClosedOn("Mo off; Mo-Su 10:00-18:00", MON)).toBe(false);
  });

  it("reads weekday lists and ranges that wrap past Sunday", () => {
    expect(isClosedOn("Sa,Su 10:00-17:00", SUN)).toBe(false);
    expect(isClosedOn("Sa,Su 10:00-17:00", MON)).toBe(true);
    expect(isClosedOn("Fr-Mo 10:00-17:00", MON)).toBe(false);
    expect(isClosedOn("Fr-Mo 10:00-17:00", TUE)).toBe(true);
  });

  it("is open every day for 24/7 or a bare time span", () => {
    expect(isClosedOn("24/7", MON)).toBe(false);
    expect(isClosedOn("11:00-22:00", SUN)).toBe(false);
  });

  it("closes a month-day range, including one across the new year", () => {
    const value = "Mo-Su 09:00-17:00; Dec 26-Jan 10 off";
    expect(isClosedOn(value, FRI)).toBe(false);
    expect(isClosedOn(value, SAT)).toBe(true);
    expect(isClosedOn(value, "2027-01-04")).toBe(true);
    expect(isClosedOn(value, "2027-01-11")).toBe(false);
  });

  it("reads month ranges and single dates", () => {
    expect(isClosedOn("Apr-Oct 10:00-17:00", MON)).toBe(true);
    expect(isClosedOn("Apr-Oct 10:00-17:00", "2026-10-31")).toBe(false);
    expect(isClosedOn("10:00-18:00; Dec 31 off", "2026-12-31")).toBe(true);
    expect(isClosedOn("10:00-18:00; Dec 31,Jan 1 off", "2027-01-01")).toBe(
      true,
    );
    expect(isClosedOn("10:00-18:00; Dec 29-31 off", "2026-12-30")).toBe(true);
    const obon = "Sa,Su 10:00-16:00; Aug 13-16: 10:00-16:00";
    expect(isClosedOn(obon, "2026-08-13")).toBe(false);
    expect(isClosedOn(obon, "2026-08-17")).toBe(true);
  });

  it("skips public-holiday rules", () => {
    expect(isClosedOn("Mo-Su,PH 10:00-21:00", MON)).toBe(false);
    expect(isClosedOn("Tu-Su 10:00-18:00; PH off", TUE)).toBe(false);
    expect(isClosedOn("Tu-Su 10:00-18:00; Mo,PH off", MON)).toBe(true);
    // Only PH: nothing about ordinary days.
    expect(isClosedOn("PH off", MON)).toBeUndefined();
  });

  it("doesn't count hours running past midnight as opening the next day", () => {
    expect(isClosedOn("Fr 18:00-04:00", SAT)).toBe(true);
  });

  it("reads additional rules joined by a comma", () => {
    const value = "Mo-Fr 10:00-18:00, Sa 10:00-14:00";
    expect(isClosedOn(value, SAT)).toBe(false);
    expect(isClosedOn(value, SUN)).toBe(true);
  });

  it("is unknown outside the subset or without hours", () => {
    for (const value of [
      'Mo-Fr 10:00-18:00; Sa "不定休"',
      "sunrise-sunset",
      "Mo-Fr 10:00~22:00",
      "24시간",
      "Mo-Fr 10:00-18:00 || Sa 10:00-14:00",
      "Su[1] off",
      "week 01-10 Mo 10:00-12:00",
      "Mo-Fr",
      "SH off",
    ]) {
      expect(isClosedOn(value, MON), value).toBeUndefined();
    }
    expect(isClosedOn(undefined, MON)).toBeUndefined();
    expect(isClosedOn("", MON)).toBeUndefined();
    expect(isClosedOn("Mo-Fr 10:00-18:00", "not a date")).toBeUndefined();
  });
});

describe("a place that has shut down (#611)", () => {
  it.each(["closed", "off", " Closed "])("reads %j as never open", (value) => {
    expect(isClosedOn(value, MON)).toBe(true);
    expect(isOpenAt(value, MON, at(12))).toBe(false);
  });

  it("doesn't guess what a bare closed means beside other rules", () => {
    expect(isClosedOn("Mo-Fr 09:00-17:00; closed", MON)).toBeUndefined();
  });
});

describe("isOpenAt", () => {
  it("checks the time against each span of the day", () => {
    const value = "Mo-Su 11:00-15:00, 17:00-22:00";
    expect(isOpenAt(value, MON, at(12))).toBe(true);
    expect(isOpenAt(value, MON, at(16))).toBe(false);
    expect(isOpenAt(value, MON, at(17, 30))).toBe(true);
    expect(isOpenAt(value, MON, at(22))).toBe(false);
  });

  it("is closed all day on a day off", () => {
    expect(isOpenAt("Tu-Su 09:00-16:30; Mo off", MON, at(12))).toBe(false);
  });

  it("treats 00:00 as the end of the day", () => {
    expect(isOpenAt("17:00-00:00", MON, at(23, 30))).toBe(true);
    expect(isOpenAt("17:00-00:00", MON, at(12))).toBe(false);
    expect(isOpenAt("17:00-00:00", MON, at(0, 30))).toBe(false);
  });

  it("carries hours past midnight into the next morning", () => {
    expect(isOpenAt("Fr 18:00-04:00", FRI, at(23))).toBe(true);
    expect(isOpenAt("Fr 18:00-04:00", SAT, at(3))).toBe(true);
    expect(isOpenAt("Fr 18:00-04:00", SAT, at(5))).toBe(false);
    expect(isOpenAt("Fr 18:00-04:00", FRI, at(3))).toBe(false);
  });

  it("reads an open-ended span as open until midnight", () => {
    expect(isOpenAt("Mo-Su 17:00+", MON, at(23))).toBe(true);
    expect(isOpenAt("Mo-Su 17:00+", MON, at(12))).toBe(false);
  });

  it("is open at any time for 24/7", () => {
    expect(isOpenAt("24/7", MON, at(3))).toBe(true);
  });

  it("is unknown outside the subset", () => {
    expect(isOpenAt("sunrise-sunset", MON, at(12))).toBeUndefined();
    expect(isOpenAt(undefined, MON, at(12))).toBeUndefined();
  });
});
