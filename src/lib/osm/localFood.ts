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
  // The same kitchens, under the dishes mappers name there (#676).
  my: {
    cuisines: [
      "malaysian",
      "malay",
      "chinese",
      "indian",
      "south_indian",
      "mamak",
      "peranakan",
      "nyonya",
      "cantonese",
      "hokkien",
      "hainanese",
      "chicken_rice",
      "nasi_lemak",
      "nasi_kandar",
      "roti_canai",
      "laksa",
      "pan_mee",
      "bak_kut_teh",
      "bakuteh",
      "satay",
      "steamboat",
      "dim_sum",
      "kopitiam",
    ],
  },
  // #729: a Chinese lunch is no reason to avoid a Chinese dinner here.
  hk: {
    type: "chinese_restaurant",
    cuisines: [
      "chinese",
      "cantonese",
      "cantonese_noodles",
      "teowchow",
      "hong_kong",
      "hong kong",
      "hong_kong_style",
      "hongkongese",
      "hong_kong_tea_restaurant",
      "cha_chaan_teng",
      "dim_sum",
      "congee",
      "rice_roll",
    ],
  },
  mo: {
    type: "chinese_restaurant",
    cuisines: [
      "chinese",
      "cantonese",
      "macanese",
      "portuguese",
      "cha_chaan_teng",
      "dim_sum",
      "congee",
    ],
  },
  // #773: as in Hong Kong, Chinese food is the country's own. Two in three
  // restaurants have no cuisine tag, and get no preference.
  tw: {
    type: "chinese_restaurant",
    cuisines: [
      "taiwanese",
      "taiwan",
      "chinese",
      "中式",
      "台式",
      "beef_noodle",
      "beef_noodles",
      "牛肉麵",
      "dumpling",
      "dumplings",
      "hotpot",
      "hot_pot",
      "火鍋",
      "小吃",
    ],
  },
  // Most Czech kitchens are tagged 「regional」, which counts anywhere (#737).
  cz: { cuisines: ["czech", "bohemian", "moravian"] },
  it: {
    type: "italian_restaurant",
    cuisines: [
      "italian",
      "pizza",
      "italian_pizza",
      "pasta",
      "piadina",
      "sardinian",
    ],
  },
  fr: {
    type: "french_restaurant",
    cuisines: [
      "french",
      "crepe",
      "crêpe",
      "galette",
      "breton",
      "alsatian",
      "tarte_flambée",
      "flammekueche",
      "lyonnaise",
      "bouchon",
      "provençal",
      "savoyard",
      "fondue",
      "raclette",
      "oyster",
      "brasserie",
      "bistro",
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
  甜品: "dessert_shop",
  糖水: "dessert_shop",
};

/** How one country's coffee shops are told from its restaurants (#657). */
interface CoffeeShopSigns {
  /** In a name, whole words that say coffee. */
  coffeeWords: readonly string[];
  /** In a name, whole words that say there is a meal too. */
  mealWords: readonly string[];
  /** Cuisine values that don't say what is cooked. */
  vagueCuisines: readonly string[];
}

/**
 * Only for countries that map many coffee shops as restaurants. A coffee word
 * alone is not enough: Vietnam has as many 「Restaurant & Coffee」.
 */
const COFFEE_SHOP_SIGNS: Record<string, CoffeeShopSigns> = {
  vn: {
    coffeeWords: [
      "cà phê",
      "ca phê",
      "cà phe",
      "ca phe",
      "cafe",
      "café",
      "coffee",
    ],
    mealWords: [
      "nhà hàng",
      "nhà hang",
      "ẩm thực",
      "thức ăn",
      "quán ăn",
      "món",
      "cơm",
      "phở",
      "pho",
      "bún",
      "bánh",
      "lẩu",
      "chay",
      "restaurant",
      "bistro",
      "kitchen",
      "food",
      "foods",
      "fastfood",
      "grill",
      "grills",
      "bbq",
      "burger",
      "sandwich",
      "sushi",
      "pasta",
      "rolls",
      "tandoori",
      "cuisine",
      "banh mi",
      "vegan",
      "vegetarian",
      "veggies",
    ],
    vagueCuisines: ["vietnamese", "asian", "international", "breakfast"],
  },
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

/** A name as its words, one space between and around them. */
const spacedWords = (name: string) =>
  ` ${name
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .filter(Boolean)
    .join(" ")} `;

/**
 * Whether a place mapped as a restaurant is a coffee shop by the signs of its
 * country: tagged as breakfast next to drinks or sweets only, or named one
 * with no meal in its name or its cuisines. Goes by the local name, as an
 * English one often adds 「Cafe」 to a restaurant.
 */
function isCoffeeShop(
  country: string | undefined,
  place: Pick<PackagedPlace, "name" | "tags">,
): boolean {
  const signs = COFFEE_SHOP_SIGNS[country ?? ""];
  if (!signs) return false;
  const cuisines = listOf(place.tags?.cuisine);
  const rest = cuisines.filter((c) => c !== "breakfast");
  if (rest.length < cuisines.length && sweetsOrDrinksType(rest.join(";")))
    return true;
  const name = spacedWords(place.name);
  const says = (word: string) => name.includes(` ${word} `);
  return (
    signs.coffeeWords.some(says) &&
    !signs.mealWords.some(says) &&
    cuisines.every(
      (c) =>
        c in SWEETS_AND_DRINKS ||
        LOCAL_ANYWHERE.includes(c) ||
        signs.vagueCuisines.includes(c),
    )
  );
}

/**
 * A place's types with a restaurant that only serves drinks or sweets as
 * that kind of shop. Applied when the source answers rather than in
 * placeTypesOf, which the stored descriptions are keyed by.
 */
export function mealTypesOf(
  country: string | undefined,
  p: Pick<PackagedPlace, "name" | "tags">,
  types: string[],
): string[] {
  const eateryTypes = ["restaurant", "fast_food_restaurant"];
  if (!types.some((t) => eateryTypes.includes(t))) return types;
  const shop =
    sweetsOrDrinksType(p.tags?.cuisine) ??
    (isCoffeeShop(country, p) ? "coffee_shop" : undefined);
  return shop
    ? [shop, ...types.filter((t) => t !== shop && !eateryTypes.includes(t))]
    : types;
}
