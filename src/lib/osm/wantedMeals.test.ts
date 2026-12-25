import { describe, expect, it } from "vitest";
import {
  isOpenMealRequest,
  matchWantedMeals,
  noDataWordsIn,
} from "@/lib/osm/wantedMeals";

const place = (name: string, cuisine?: string, ...types: string[]) => ({
  name,
  cuisine,
  types: types.length ? types : ["restaurant"],
});
const ramen = place("麵屋武藏", "ramen;noodle");
const untagged = place("札幌拉麵橫丁");
const sushi = place("築地玉壽司", "sushi");
const cafe = place("星乃", "coffee_shop", "coffee_shop", "cafe");
const vegan = place("T's", "ramen", "vegetarian_restaurant", "restaurant");
const yakiniku = place("敘敘苑", "yakiniku");
const korean = place("豬肉村", "korean;korean_barbecue");
const all = [sushi, ramen, untagged, cafe, vegan, yakiniku, korean];
const found = (wanted: string) =>
  matchWantedMeals(all, wanted).map((m) => m.place.name);

describe("matchWantedMeals", () => {
  it.each([
    ["拉麵", ["麵屋武藏", "札幌拉麵橫丁", "T's"]],
    ["想吃拉麵的店", ["麵屋武藏", "札幌拉麵橫丁", "T's"]],
    ["壽司或咖啡廳", ["築地玉壽司", "星乃"]],
    ["素食拉麵", ["T's"]],
    ["烤肉", ["敘敘苑", "豬肉村"]],
    ["韓式烤肉", ["豬肉村"]],
    ["築地玉壽司", ["築地玉壽司"]],
    ["懷石料理", []],
  ])("%s", (wanted, names) => {
    expect(found(wanted)).toEqual(names);
  });

  it("puts a place that does little else first", () => {
    const steak = place("東京牛排", "japanese;steak;pasta;ramen");
    expect(
      matchWantedMeals([steak, ramen], "拉麵").map((m) => m.place),
    ).toEqual([ramen, steak]);
  });

  it("knows Korean barbecue by the name when it has no cuisine", () => {
    const named = (originalName: string) => ({
      ...place("店"),
      originalName,
    });
    const names = ["유명갈비", "삼성숯불구이", "춘천닭갈비", "남문갈비탕"];
    expect(
      matchWantedMeals(names.map(named), "韓式烤肉").map(
        (m) => m.place.originalName,
      ),
    ).toEqual(["유명갈비", "삼성숯불구이"]);
  });

  it("says what the data can't confirm", () => {
    expect(matchWantedMeals(all, "安靜的咖啡廳")).toEqual([
      { place: cafe, unmet: ["安靜"] },
    ]);
  });

  it("puts the named shop first, and says so when it isn't there", () => {
    expect(matchWantedMeals(all, "武藏拉麵")[0]).toEqual({
      place: ramen,
      unmet: [],
    });
    expect(matchWantedMeals(all, "一蘭拉麵")[0].unmet).toEqual(["一蘭"]);
  });
});

it("tells a request with nothing to look for from an unknown dish", () => {
  expect(isOpenMealRequest("安靜一點的店")).toBe(true);
  expect(isOpenMealRequest("便宜又好吃的餐廳")).toBe(true);
  expect(isOpenMealRequest("便宜的餐廳")).toBe(true);
  expect(isOpenMealRequest("懷石料理")).toBe(false);
  expect(noDataWordsIn("便宜又好吃")).toEqual(["便宜", "好吃"]);
});
