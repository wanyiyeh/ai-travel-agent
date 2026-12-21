import { describe, expect, it } from "vitest";

import { KIND_LINE_MAX_CUISINES, kindLineOf } from "./kindLine";
import type { PackagedPlace } from "./placeFile";

type Place = Pick<PackagedPlace, "categories" | "kind" | "tags">;
const restaurant = (cuisine?: string): Place => ({
  categories: ["restaurants"],
  kind: { amenity: "restaurant" },
  ...(cuisine ? { tags: { cuisine } } : {}),
});

// Story: every OSM meal and lodging says what it is under its name, even
// when it isn't known enough for a written description (ADR-0028).
describe("kindLineOf", () => {
  it("names the kind and the cuisines we know", () => {
    expect(kindLineOf(restaurant("ramen;japanese"))).toBe(
      "餐廳・拉麵、日本料理",
    );
    expect(kindLineOf(restaurant())).toBe("餐廳");
  });

  it("leaves out cuisines we don't name, repeats, and ones the kind says", () => {
    expect(kindLineOf(restaurant("something_new"))).toBe("餐廳");
    expect(kindLineOf(restaurant("regional;local"))).toBe("餐廳・鄉土料理");
    expect(
      kindLineOf({
        categories: ["cafes"],
        kind: { amenity: "cafe" },
        tags: { cuisine: "coffee_shop;cake" },
      }),
    ).toBe("咖啡廳・蛋糕");
  });

  it(`names at most ${KIND_LINE_MAX_CUISINES} cuisines`, () => {
    expect(kindLineOf(restaurant("sushi;ramen;udon"))).toBe("餐廳・壽司、拉麵");
  });

  it("names lodging", () => {
    expect(
      kindLineOf({ categories: ["lodging"], kind: { tourism: "guest_house" } }),
    ).toBe("民宿");
  });

  it("adds nothing to a sight or a kind we don't name", () => {
    expect(
      kindLineOf({ categories: ["sights"], kind: { tourism: "museum" } }),
    ).toBeUndefined();
    expect(
      kindLineOf({
        categories: ["restaurants"],
        kind: { amenity: "food_court" },
      }),
    ).toBeUndefined();
  });
});
