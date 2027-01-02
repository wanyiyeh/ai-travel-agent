import { describe, expect, it } from "vitest";

import { TOKYO } from "@tests/fixtures/osmPlaceFile";
import { fitsMainMeal, fitsMealSlot } from "@/lib/cafeMealSlots";
import { pickMeals, specificFoodType } from "@/lib/mealLodgingPicks";

import { isLocalFood, mealTypesOf, sweetsOrDrinksType } from "./localFood";
import { createOsmPlaceSource } from "./osmPlaceSource";
import {
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  type PackagedPlace,
} from "./placeFile";

// #633: an OSM trip's lunches and dinners lean to the country's own food.

const eatery = (
  id: string,
  cuisine: string | undefined,
  tags: Record<string, string> = {},
): PackagedPlace => ({
  id,
  name: `Eatery ${id}`,
  lat: TOKYO.lat,
  lng: TOKYO.lng,
  categories: ["restaurants"],
  kind: { amenity: "restaurant" },
  tags: { ...(cuisine ? { cuisine } : {}), ...tags },
});

const sourceOf = (country: string, places: PackagedPlace[]) =>
  createOsmPlaceSource([
    {
      format: PLACE_FILE_FORMAT,
      country,
      version: "2026-12-20",
      extractTimestamp: "2026-12-20T00:00:00Z",
      attribution: OSM_ATTRIBUTION,
      places,
      cities: [],
    },
  ]);

const restaurants = async (country: string, places: PackagedPlace[]) =>
  (await sourceOf(country, places).nearby({
    coords: TOKYO,
    types: ["restaurant"],
    radiusM: 1000,
    maxCount: 20,
    detail: "basic",
    match: "any",
  }))!;

describe("isLocalFood", () => {
  it.each([
    ["vn", "vietnamese"],
    ["vn", "coffee_shop;vietnamese"],
    ["vn", "Phở; noodle"],
    ["jp", "udon"],
    ["kr", "korean;barbecue"],
    ["th", "thai;seafood"],
    ["sg", "chinese"],
    ["sg", "indian;malay"],
    ["my", "nasi_kandar"],
    ["my", "chinese;steamboat"],
    ["hk", "cantonese"],
    ["hk", "cha_chaan_teng"],
    ["mo", "portuguese"],
    ["tw", "taiwanese"],
    ["tw", "beef_noodle;chinese"],
    ["cz", "regional"],
    ["cz", "czech"],
    ["it", "pizza;italian"],
    ["it", "regional"],
    ["gb", "british"],
    ["gb", "fish_and_chips"],
    ["ch", "swiss"],
    ["ch", "fondue;raclette"],
  ])("in %s, %s is", (country, cuisine) => {
    expect(isLocalFood(country, cuisine)).toBe(true);
  });

  it.each([
    ["vn", "indian"],
    ["vn", "italian;pizza;vietnamese"],
    ["vn", "asian"],
    ["vn", "fish_and_chips"],
    ["kr", "japanese"],
    ["jp", "korean"],
    ["jp", "chinese"],
    ["sg", "chinese;italian"],
    ["my", "thai"],
    ["hk", "cantonese;western"],
    ["hk", "taiwanese"],
    ["mo", "burger"],
    ["cz", "czech;pizza"],
    ["it", "pizza;kebab"],
    ["it", "sushi"],
    ["gb", "indian"],
    ["gb", "british;italian"],
    ["ch", "swiss;pizza"],
    ["jp", undefined],
    // A country with no list of its own has only what says it is regional.
    ["fr", "vietnamese"],
  ])("in %s, %s is not", (country, cuisine) => {
    expect(isLocalFood(country, cuisine)).toBe(false);
  });
});

describe("sweetsOrDrinksType", () => {
  it.each([
    ["coffee_shop", "coffee_shop"],
    ["coffee_shop;tea", "coffee_shop"],
    ["甜品;糖水", "dessert_shop"],
    ["coffee_shop;regional;tea", "coffee_shop"],
    ["bubble_tea", "tea_house"],
    ["juice", "juice_shop"],
    ["donut", "donut_shop"],
    ["dessert;cake", "dessert_shop"],
  ])("%s is a %s", (cuisine, type) => {
    expect(sweetsOrDrinksType(cuisine)).toBe(type);
  });

  it.each([
    undefined,
    "",
    "steak_house",
    "regional",
    "coffee_shop;vietnamese",
    "burger;tea",
  ])("%s is a meal, or may be", (cuisine) => {
    expect(sweetsOrDrinksType(cuisine)).toBeUndefined();
  });
});

// #657: Hanoi lunches at coffee shops that are mapped as restaurants.
describe("mealTypesOf", () => {
  const typesOf = (country: string, name: string, cuisine?: string) =>
    mealTypesOf(country, { ...eatery("n1", cuisine), name }, ["restaurant"]);

  it.each([
    ["RueDuCamp Quán cà phê", "vietnamese"],
    ["Cà Phê Milestone", "vietnamese"],
    ["Cafe 43", "coffee_shop;vietnamese"],
    ["HighLand coffee", undefined],
    ["Công Ca Phê", undefined],
    // The same letters with the accents as separate characters.
    ["Quán cà phê".normalize("NFD"), "vietnamese"],
    // Tagged as breakfast and coffee, whatever the name says.
    ["Nhà hàng Nam Long", "breakfast;coffee_shop;local"],
  ])("in Vietnam, %s (%s) is a coffee shop", (name, cuisine) => {
    expect(typesOf("vn", name, cuisine)).toEqual(["coffee_shop"]);
  });

  it.each([
    ["Phở & Coffee", "vietnamese"],
    ["Nhà Hàng Cà Phê Hồ Chí Minh", undefined],
    ["Roselle restaurant and coffee", "vietnamese"],
    ["Bánh Mì & Coffee", undefined],
    ["Kala Cà Phê & Món Chay", "vietnamese"],
    ["Omar's Tandoori cafe", undefined],
    // The cuisine names the dishes.
    ["Cafe des amis", "seafood"],
    ["Kimbap Cafe", "korean"],
    ["Nhà hàng Nam Long", "breakfast;local"],
    ["The Running Bean", "vietnamese"],
    ["The Lagoon Cafeterià", undefined],
  ])("in Vietnam, %s (%s) may be a meal", (name, cuisine) => {
    expect(typesOf("vn", name, cuisine)).toEqual(["restaurant"]);
  });

  it.each([
    ["jp", "Cafe 43", "japanese"],
    ["kr", "Cafe 43", undefined],
    ["th", "Rosemary", "breakfast;coffee_shop"],
    ["sg", "Cafe 43", undefined],
  ])("leaves %s as it was: %s (%s)", (country, name, cuisine) => {
    expect(typesOf(country, name, cuisine)).toEqual(["restaurant"]);
  });

  it("leaves a real café alone, for breakfast and snacks", () => {
    const cafe = { ...eatery("n1", undefined), name: "Cà Phê Milestone" };
    const types = mealTypesOf("vn", cafe, ["cafe"]);
    expect(types).toEqual(["cafe"]);
    expect(fitsMealSlot({ types }, "breakfast")).toBe(true);
    expect(fitsMealSlot({ types }, "snack")).toBe(true);
  });
});

describe("the OSM source's restaurants", () => {
  it("puts local food before foreign food known in as much detail", async () => {
    const found = await restaurants("vn", [
      eatery("n1", "indian"),
      eatery("n2", "vietnamese"),
    ]);
    expect(found.map((p) => p.placeId)).toEqual(["osm:n2", "osm:n1"]);
  });

  it("still puts a much better known foreign one first", async () => {
    const found = await restaurants("vn", [
      eatery("n1", "indian", {
        opening_hours: "10:00-22:00",
        website: "https://example.com",
      }),
      eatery("n2", "vietnamese"),
    ]);
    expect(found.map((p) => p.placeId)).toEqual(["osm:n1", "osm:n2"]);
  });

  it.each([
    ["sights", "attraction", "tourist_attraction"],
    ["lodgings", "hotel", "hotel"],
  ])("leaves the order of the %s alone", async (_, tourism, type) => {
    const also = (id: string, cuisine: string): PackagedPlace => ({
      ...eatery(id, cuisine),
      kind: { amenity: "restaurant", tourism },
    });
    const found = await sourceOf("vn", [
      also("n1", "indian"),
      also("n2", "vietnamese"),
    ]).nearby({
      coords: TOKYO,
      types: [type],
      radiusM: 1000,
      maxCount: 20,
      detail: "basic",
      match: "any",
    });
    expect(found!.map((p) => p.placeId)).toEqual(["osm:n1", "osm:n2"]);
  });

  it("doesn't offer a coffee-only restaurant for a meal", async () => {
    const places = [
      eatery("n1", "coffee_shop"),
      eatery("n2", "coffee_shop;vietnamese"),
    ];
    const found = await restaurants("vn", places);
    expect(found.map((p) => p.placeId)).toEqual(["osm:n2"]);
    const coffee = await sourceOf("vn", places).lookup("osm:n1");
    expect(coffee?.types).toEqual(["coffee_shop"]);
    expect(fitsMainMeal(coffee!)).toBe(false);
  });

  it("doesn't offer a restaurant whose name says coffee for a meal", async () => {
    const places = [
      { ...eatery("n1", "vietnamese"), name: "RueDuCamp Quán cà phê" },
      eatery("n2", "vietnamese"),
    ];
    const found = await restaurants("vn", places);
    expect(found.map((p) => p.placeId)).toEqual(["osm:n2"]);
    const coffee = await sourceOf("vn", places).lookup("osm:n1");
    expect(fitsMainMeal(coffee!)).toBe(false);
  });

  it("has dinner stay with the country's own cuisine after a lunch of it", async () => {
    const places = [
      eatery("n1", "vietnamese"),
      eatery("n2", "vietnamese"),
      eatery("n3", "indian"),
    ];
    const main = await restaurants("vn", places);
    const pools = { breakfast: [], main, snack: [], lodging: [], nightcap: [] };
    const [day] = pickMeals(pools, 1, "VND") as Record<
      string,
      { placeId: string }
    >[];
    expect(day.dinner.placeId).toBe("osm:n2");
    // Looked up again for lunch by the sights (lunchNearSights.ts).
    const again = await sourceOf("vn", places).lookup("osm:n1");
    expect(specificFoodType(again!)).toBeUndefined();
  });

  it("still tells the country's cuisine apart abroad, and its dishes at home", async () => {
    const abroad = await sourceOf("jp", [eatery("n1", "vietnamese")]).lookup(
      "osm:n1",
    );
    expect(specificFoodType(abroad!)).toBe("vietnamese_restaurant");
    const ramen = await sourceOf("jp", [eatery("n1", "ramen")]).lookup(
      "osm:n1",
    );
    expect(specificFoodType(ramen!)).toBe("ramen_restaurant");
  });
});
