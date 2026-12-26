import { describe, expect, it } from "vitest";

import { placeTypesOf } from "./placeTypes";

const restaurant = (name: string, kind: Record<string, string> = {}) => ({
  name,
  kind: { amenity: "restaurant", ...kind },
});

describe("placeTypesOf: convenience stores (#614)", () => {
  it.each([
    "7-11",
    "7-Eleven",
    "セブン-イレブン 広島家庭裁判所前店",
    "セブンイレブン　いすみ深堀店",
    "ファミリーマート",
    "ローソン サテライト 東海大学 GLOBAL AGORA店",
    "세븐일레븐 청담스타점",
    "emart24",
    "CU",
    "CU 명동역점",
  ])("%s is no restaurant, whatever its tag says", (name) => {
    expect(placeTypesOf(restaurant(name))).toEqual(["convenience_store"]);
  });

  it.each(["เซเว่น เฟลเวอรส์", "CU Goodday", "Cu-SuKe", "711 Kitchen"])(
    "%s only sounds like one",
    (name) => {
      expect(placeTypesOf(restaurant(name))).toEqual(["restaurant"]);
    },
  );

  it("keeps a real eatery also tagged or branded as one", () => {
    expect(placeTypesOf(restaurant("ราดหน้า", { shop: "convenience" }))).toEqual(
      ["restaurant"],
    );
    expect(
      placeTypesOf({ ...restaurant("吉野家"), tags: { brand: "7 ELEVEN" } }),
    ).toEqual(["restaurant"]);
  });
});
