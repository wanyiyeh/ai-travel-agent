// #633: what a restaurant's cuisine tag says for picking a trip's
// lunches and dinners: whether it is the country's own food, and whether it
// is a meal at all.

import type { PackagedPlace } from "./placeFile";

/** In any country, these say the food is the area's own. */
const LOCAL_ANYWHERE = ["regional", "local"];
/** Served everywhere, but fresh and local more often than not. */
const LOCAL_COMMON = ["seafood", "fish", "noodle", "noodles"];

interface NationalFood {
  /**
   * The place type of the country's own cuisine (placeTypes.ts). Left out
   * where the food is several cuisines, so a day still varies between them.
   */
  type?: string;
  /** Cuisine values, as mappers write them, that are the country's own food. */
  cuisines: readonly string[];
}

/** By country, as place files name them. Add a country when adding its file. */
const NATIONAL_FOOD: Record<string, NationalFood> = {
  jp: {
    type: "japanese_restaurant",
    cuisines: [
      "japanese",
      "ramen",
      "ラーメン",
      "sushi",
      "soba",
      "そば",
      "udon",
      "うどん",
      "tonkatsu",
      "とんかつ",
      "yakitori",
      "yakiniku",
      "焼肉",
      "izakaya",
      "japanese_curry",
      "beef_bowl",
      "donburi",
      "tempura",
      "unagi",
      "うなぎ",
      "okonomiyaki",
      "savory_pancakes",
      "お好み焼き",
      "takoyaki",
      "たこ焼き",
      "teppanyaki",
      "gyoza",
      "shabu_shabu",
      "sukiyaki",
      "kaiseki",
      "okinawan",
    ],
  },
  kr: {
    type: "korean_restaurant",
    cuisines: [
      "korean",
      "korean_food",
      "korean_bbq",
      "barbecue",
      "gimbap",
      "김밥",
      "bibimbap",
      "tteokbokki",
      "떡볶이",
      "분식",
      "삼겹살",
      "칼국수",
      "냉면",
      "족발",
      "감자탕",
      "국밥",
    ],
  },
  th: {
    type: "thai_restaurant",
    cuisines: ["thai", "isan", "อาหารอีสาน", "som_tam", "suki", "หมูกระทะ"],
  },
  vn: {
    type: "vietnamese_restaurant",
    cuisines: [
      "vietnamese",
      "pho",
      "phở",
      "banh_mi",
      "bánh_mì",
      "bun_cha",
      "lẩu",
      "hải_sản",
    ],
  },
  // Chinese, Malay and Indian kitchens are what Singapore eats at home.
  sg: {
    cuisines: [
      "singaporean",
      "chinese",
      "malay",
      "malaysian",
      "indian",
      "peranakan",
      "hainanese",
      "cantonese",
      "hokkien",
      "chicken_rice",
      "laksa",
      "nasi_lemak",
      "dim_sum",
    ],
  },
};

/** Cuisines that are foreign unless the country lists them as its own. */
const FOREIGN = new Set([
  ...Object.values(NATIONAL_FOOD).flatMap((n) =>
    n.type ? [n.type.replace(/_restaurant$/, "")] : [],
  ),
  "ramen",
  "sushi",
  "chinese",
  "taiwanese",
  "indian",
  "nepalese",
  "italian",
  "pizza",
  "italian_pizza",
  "pasta",
  "french",
  "spanish",
  "german",
  "greek",
  "russian",
  "turkish",
  "kebab",
  "mediterranean",
  "european",
  "western",
  "american",
  "mexican",
  "burger",
  "fish_and_chips",
]);

/** Cuisines that are a drink or something sweet, by the place type each means. */
const SWEETS_AND_DRINKS: Record<string, string> = {
  coffee_shop: "coffee_shop",
  coffee: "coffee_shop",
  cafe: "coffee_shop",
  tea: "tea_house",
  bubble_tea: "tea_house",
  juice: "juice_shop",
  donut: "donut_shop",
  ice_cream: "dessert_shop",
  dessert: "dessert_shop",
  cake: "dessert_shop",
  pastry: "dessert_shop",
};

const listOf = (cuisine: string | undefined) =>
  (cuisine ?? "")
    .split(/[;,]/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

/**
 * Whether a cuisine tag is the country's own food. One that also lists a
 * foreign cuisine is not: 「italian;pizza;vietnamese」 is a kitchen for
 * everyone.
 */
export function isLocalFood(
  country: string | undefined,
  cuisine: string | undefined,
): boolean {
  const own = NATIONAL_FOOD[country ?? ""];
  const local = new Set([
    ...LOCAL_ANYWHERE,
    ...(own ? [...LOCAL_COMMON, ...own.cuisines] : []),
  ]);
  const cuisines = listOf(cuisine);
  return (
    cuisines.some((c) => local.has(c)) &&
    cuisines.every((c) => local.has(c) || !FOREIGN.has(c))
  );
}

/**
 * The type of a restaurant whose cuisines are all drinks or sweets, or
 * undefined when it serves anything else or doesn't say. 「regional」 next to
 * them names no dish: 「coffee_shop;regional;tea」 is a coffee shop.
 */
export function sweetsOrDrinksType(
  cuisine: string | undefined,
): string | undefined {
  const types = listOf(cuisine)
    .filter((c) => !LOCAL_ANYWHERE.includes(c))
    .map((c) => SWEETS_AND_DRINKS[c]);
  return types.every(Boolean) ? types[0] : undefined;
}

/** Whether a place's main type is only the cuisine of the country it is in. */
export const isNationalCuisine = (
  country: string | undefined,
  types: readonly string[],
) => types[0] !== undefined && types[0] === NATIONAL_FOOD[country ?? ""]?.type;

/**
 * A place's types with a restaurant that only serves drinks or sweets as
 * that kind of shop. Applied when the source answers rather than in
 * placeTypesOf, which the stored descriptions are keyed by.
 */
export function mealTypesOf(
  p: Pick<PackagedPlace, "tags">,
  types: string[],
): string[] {
  const eateryTypes = ["restaurant", "fast_food_restaurant"];
  if (!types.some((t) => eateryTypes.includes(t))) return types;
  const shop = sweetsOrDrinksType(p.tags?.cuisine);
  return shop
    ? [shop, ...types.filter((t) => !eateryTypes.includes(t))]
    : types;
}
