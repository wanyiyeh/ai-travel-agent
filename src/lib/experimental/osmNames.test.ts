import { describe, expect, it } from "vitest";

import {
  checkTranslations,
  parseCsv,
  simplifiedIn,
  toCsv,
  TRANSLATION_COLUMNS,
} from "@/lib/experimental/osmNames";

const tasks = [
  { id: "r1", name: "경복궁", sitelinks: 40 },
  { id: "n2", name: "어느 공원", sitelinks: 0 },
];
const row = (over: Record<string, string> = {}) => ({
  id: "r1",
  name: "경복궁",
  zh: "景福宮",
  source: "ai",
  confident: "yes",
  ...over,
});
const park = row({ id: "n2", name: "어느 공원", zh: "某公園" });

describe("csv", () => {
  it("round-trips commas, quotes and line breaks, and skips a BOM", () => {
    const rows = [
      { id: "n1", name: 'a,"b"\nc', zh: "", source: "", confident: "" },
    ];
    expect(parseCsv("﻿" + toCsv(rows, TRANSLATION_COLUMNS))).toEqual(rows);
  });

  it("reads Windows line endings", () => {
    expect(parseCsv("id,name\r\nn1,x\r\n")).toEqual([{ id: "n1", name: "x" }]);
  });
});

describe("checkTranslations", () => {
  it("accepts a complete file", () => {
    const report = checkTranslations(tasks, [row(), park]);
    expect(report).toMatchObject({
      ok: true,
      errors: [],
      coverage: { known: { done: 1, total: 1 } },
    });
  });

  it("isn't done while a well-known place has no certain name", () => {
    expect(checkTranslations(tasks, [park]).ok).toBe(false);
    expect(checkTranslations(tasks, [row({ zh: "" }), park])).toMatchObject({
      ok: false,
      errors: [],
    });
    expect(checkTranslations(tasks, [row({ confident: "no" }), park]).ok).toBe(
      false,
    );
  });

  it.each([
    ["an unknown id", { id: "x9" }, "not in the list"],
    ["a changed original", { name: "창덕궁" }, "original name differs"],
    ["simplified characters", { zh: "历史博物馆" }, "simplified characters"],
    ["Japanese forms", { zh: "国立公園" }, "simplified characters"],
    ["hangul left in", { zh: "景福궁" }, "kana or hangul"],
    ["an unknown source", { source: "google" }, "source must be"],
    ["an unclear confidence", { confident: "maybe" }, "confident must be"],
  ])("reports %s", (_label, over, message) => {
    expect(checkTranslations(tasks, [row(over)]).errors.join()).toContain(
      message,
    );
  });

  it("reports a repeated id and a missing column", () => {
    expect(checkTranslations(tasks, [row(), row()]).errors.join()).toContain(
      "listed twice",
    );
    expect(checkTranslations(tasks, [{ id: "r1" }]).errors.join()).toContain(
      "missing column: zh",
    );
  });

  it("leaves Traditional names alone", () => {
    expect(
      simplifiedIn("國立歷史博物館、淺草寺、台北潮州街黃金骨稻赤、筑波山"),
    ).toEqual([]);
  });
});
