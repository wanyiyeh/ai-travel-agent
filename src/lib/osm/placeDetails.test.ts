import { describe, expect, it } from "vitest";

import { cuisineLabel, openingHoursLines, safeWebsite } from "./placeDetails";

describe("cuisineLabel", () => {
  it("names common cuisines in Chinese and keeps the rest as OSM has them", () => {
    expect(cuisineLabel("ramen;japanese")).toBe("拉麵、日本料理");
    expect(cuisineLabel("korean_barbecue, chicken")).toBe("韓式烤肉、雞肉料理");
    expect(cuisineLabel("jjigae_house")).toBe("jjigae house");
  });
});

describe("openingHoursLines", () => {
  it("puts each rule on its own line with Chinese day names", () => {
    expect(openingHoursLines("Mo-Fr 11:00-22:00; Sa,Su off")).toEqual([
      "週一–週五 11:00–22:00",
      "週六、週日 公休",
    ]);
    expect(openingHoursLines("24/7")).toEqual(["24 小時營業"]);
    expect(openingHoursLines("PH off")).toEqual(["國定假日 公休"]);
  });

  it("leaves syntax it doesn't reword as written", () => {
    expect(openingHoursLines("Jan-Mar Mo 10:00-16:00")).toEqual([
      "Jan-Mar 週一 10:00–16:00",
    ]);
  });
});

describe("safeWebsite", () => {
  it("keeps only http(s) addresses, since the card links to it", () => {
    expect(safeWebsite("https://example.jp/")).toBe("https://example.jp/");
    expect(safeWebsite("javascript:alert(1)")).toBeUndefined();
    expect(safeWebsite("example.jp")).toBeUndefined();
    expect(safeWebsite(undefined)).toBeUndefined();
  });
});
