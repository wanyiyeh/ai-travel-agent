import { describe, expect, it } from "vitest";

import { simplifiedIn, toTraditional } from "./traditionalChinese";

const TRADITIONAL =
  "國立歷史博物館、淺草寺、台北潮州街黃金骨稻赤、筑波山、仙台、黔岩";

describe("simplifiedIn", () => {
  it("finds each simplified character once", () => {
    expect(simplifiedIn("卧佛寺园园")).toEqual(["卧", "园"]);
  });

  it("leaves Traditional names alone", () => {
    expect(simplifiedIn(TRADITIONAL)).toEqual([]);
  });
});

describe("toTraditional", () => {
  it.each([
    ["翠峰茶园", "翠峰茶園"],
    ["卧佛寺", "臥佛寺"],
    ["灯塔度假村，科兰岛", "燈塔度假村，科蘭島"],
    ["蜀国印象成都火锅", "蜀國印象成都火鍋"],
  ])("converts %s", (from, to) => {
    expect(toTraditional(from)).toBe(to);
  });

  it("leaves Traditional names alone", () => {
    expect(toTraditional(TRADITIONAL)).toBe(TRADITIONAL);
  });
});
