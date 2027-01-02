import { describe, expect, it } from "vitest";

import {
  localNameFirst,
  ownChineseName,
  withStationSuffix,
} from "./ownChineseNames";

// Story: a trip to Hong Kong shows 紅磡, not 「紅磡 Hung Hom」 (#723).
describe("ownChineseName", () => {
  it("takes name:zh, in Traditional", () => {
    expect(
      ownChineseName({ name: "紅磡 Hung Hom", "name:zh": "紅磡" }, "hk"),
    ).toBe("紅磡");
    expect(
      ownChineseName({ name: "Lan Fong Yuen", "name:zh": "兰芳园" }, "hk"),
    ).toBe("蘭芳園");
  });

  it.each([
    ["黃竹坑道花園", "黃竹坑道花園"],
    ["洪聖廟 Hung Shing Temple", "洪聖廟"],
    [
      "安樂村二號休憩處 On Lok Tsuen Sitting-out Area No. 2",
      "安樂村二號休憩處",
    ],
    ["觀景台 (南面) Viewing Point (South)", "觀景台 (南面)"],
    ["世記咖啡 Café Sei Kee", "世記咖啡"],
  ])("reads the Chinese name out of %s", (name, expected) => {
    expect(ownChineseName({ name }, "mo")).toBe(expected);
  });

  it.each([
    "Plato Cafe & Bistro 佐敦店",
    "YKY自家麵",
    "利寶茶餐廳Li Bao Dim Sum",
    "Shari Shari 氷屋 Kakigori House",
    "すき家 Sukiya",
    "鮨の苑",
    "Garden Restaurant",
  ])("does not split %s", (name) => {
    expect(ownChineseName({ name }, "hk")).toBeUndefined();
  });

  it("passes over a name:zh without Chinese", () => {
    const names = { name: "海景餐廳 V King", "name:zh": "V King" };
    expect(ownChineseName(names, "hk")).toBe("海景餐廳");
    expect(
      ownChineseName({ name: "Mikiki", "name:zh": "Mikiki" }, "hk"),
    ).toBeUndefined();
  });

  it("is for places that name themselves in Chinese only", () => {
    const names = { name: "浅草寺", "name:zh": "浅草寺" };
    expect(ownChineseName(names, "jp")).toBeUndefined();
  });
});

// Story: a trip to Taipei shows the sign's name, not a mapper's wrong tag (#773).
describe("localNameFirst", () => {
  it("takes a name all in Chinese over the tags, in Taiwan", () => {
    const names = { name: "芳珍蔬食", "name:zh-TW": "八方雲集" };
    expect(localNameFirst(names, "tw")).toBe("芳珍蔬食");
    expect(localNameFirst(names, "hk")).toBeUndefined();
  });

  it.each(["73 Steps", "すき家", "木思 MOST"])(
    "leaves %s to the tags",
    (name) => {
      expect(localNameFirst({ name }, "tw")).toBeUndefined();
    },
  );
});

describe("withStationSuffix", () => {
  it.each([
    ["沙田", "沙田站"],
    ["屯門碼頭", "屯門碼頭站"],
    ["山景 (南)", "山景 (南)站"],
    ["沙田站", "沙田站"],
    ["洪天路緊急月台", "洪天路緊急月台"],
  ])("names the station %s as %s", (zh, expected) => {
    expect(withStationSuffix(zh, ["stations"], "hk")).toBe(expected);
  });

  it("leaves other places and other countries alone", () => {
    expect(withStationSuffix("沙田", ["districts"], "hk")).toBe("沙田");
    expect(withStationSuffix("清水", ["stations"], "jp")).toBe("清水");
  });
});
