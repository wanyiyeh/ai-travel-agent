import { describe, expect, it } from "vitest";

import {
  checkTranslations,
  humanTranslatedIds,
  nameGroupOf,
  parseCsv,
  toCsv,
  translatedNames,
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

describe("nameGroupOf", () => {
  it.each([
    [["waterfalls"], "sight"],
    [["cableCarStations"], "sight"],
    [["landmarks"], "sight"],
    [["cafes", "sights"], "sight"],
    [["restaurants"], "restaurant"],
    [["restaurants", "breweries"], "restaurant"],
    [["lodging", "onsen"], "lodging"],
    [["stations", "cableCarStations"], "station"],
  ])("%j is a %s", (categories, group) => {
    expect(nameGroupOf(categories)).toBe(group);
  });
});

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
    ["hangul left in", { zh: "景福궁" }, "kana, hangul or Thai"],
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
});

describe("translatedNames", () => {
  it("keeps confident names whose original still matches the data", () => {
    const row = (id: string, name: string, zh: string, confident = "yes") => ({
      id,
      name,
      zh,
      source: "ai",
      confident,
    });
    const zh = translatedNames(
      [
        row("n1", "浅草寺", "淺草寺"),
        row("n2", "すし処", "壽司處", "no"),
        row("n3", "旧名", "舊名"),
        row("n4", "公園", ""),
      ],
      [
        { id: "n1", names: { name: "浅草寺" } },
        { id: "n2", names: { name: "すし処" } },
        { id: "n3", names: { name: "新名" } },
        { id: "n4", names: { name: "公園" } },
      ],
    );
    expect([...zh]).toEqual([["n1", "淺草寺"]]);
  });
});

describe("humanTranslatedIds", () => {
  it("lists the confident human names that still match the data", () => {
    const row = (
      id: string,
      name: string,
      source: string,
      confident = "yes",
    ) => ({
      id,
      name,
      zh: "譯名",
      source,
      confident,
    });
    const ids = humanTranslatedIds(
      [
        row("n1", "東福寺", "human"),
        row("n2", "金地院", "ai"),
        row("n3", "旧名", "human"),
        row("n4", "朱雀門", "human", "no"),
      ],
      [
        { id: "n1", names: { name: "東福寺" } },
        { id: "n2", names: { name: "金地院" } },
        { id: "n3", names: { name: "新名" } },
        { id: "n4", names: { name: "朱雀門" } },
      ],
    );
    expect([...ids]).toEqual(["n1"]);
  });
});
