// Readable forms of the raw OSM tag values a place keeps (placeStorage.ts
// OSM_FIELDS): cuisine and opening hours in Chinese, and a website safe to
// link. Pure, so the client, the server and tests share it. The details card
// that first showed them is gone (#479); the place descriptions (#485) are
// meant to start from these.

// Common OSM cuisine values in Japan and Korea. Anything else is shown as
// OSM has it, underscores spaced out, rather than dropped.
const CUISINE_LABELS: Record<string, string> = {
  japanese: "日本料理",
  korean: "韓國料理",
  chinese: "中華料理",
  taiwanese: "台灣料理",
  italian: "義大利菜",
  french: "法國菜",
  indian: "印度菜",
  thai: "泰國菜",
  vietnamese: "越南菜",
  western: "西餐",
  american: "美式",
  ramen: "拉麵",
  sushi: "壽司",
  udon: "烏龍麵",
  soba: "蕎麥麵",
  noodle: "麵食",
  tempura: "天婦羅",
  tonkatsu: "炸豬排",
  yakitori: "串燒",
  yakiniku: "燒肉",
  okonomiyaki: "大阪燒",
  takoyaki: "章魚燒",
  izakaya: "居酒屋",
  curry: "咖哩",
  donburi: "丼飯",
  barbecue: "燒烤",
  korean_barbecue: "韓式烤肉",
  seafood: "海鮮",
  fish: "魚料理",
  chicken: "雞肉料理",
  fried_chicken: "炸雞",
  steak_house: "牛排",
  burger: "漢堡",
  pizza: "披薩",
  sandwich: "三明治",
  coffee_shop: "咖啡",
  tea: "茶",
  dessert: "甜點",
  cake: "蛋糕",
  ice_cream: "冰淇淋",
  bakery: "麵包",
  breakfast: "早餐",
  vegetarian: "素食",
  vegan: "純素",
  // The most common values the list above missed in the 2026-12-17 Japan
  // and Korea files (#485), so the kind line under a meal can name them.
  beef_bowl: "牛丼",
  regional: "鄉土料理",
  local: "鄉土料理",
  donut: "甜甜圈",
  pasta: "義大利麵",
  asian: "亞洲料理",
  international: "異國料理",
  gyoza: "餃子",
  friture: "炸物",
  fried_food: "炸物",
  mexican: "墨西哥菜",
  spanish: "西班牙菜",
  turkish: "土耳其料理",
  nepalese: "尼泊爾菜",
  kebab: "土耳其烤肉",
  savory_pancakes: "煎餅",
  bubble_tea: "珍珠奶茶",
  noodles: "麵食",
  steak: "牛排",
  meat: "肉料理",
  beef: "牛肉料理",
  grill: "燒烤",
  teppanyaki: "鐵板燒",
  buffet: "自助餐",
  coffee: "咖啡",
  juice: "果汁",
  crepe: "可麗餅",
  bread: "麵包",
  gimbap: "紫菜飯捲",
  unagi: "鰻魚",
  salad: "沙拉",
  hot_dog: "熱狗",
  bento: "便當",
  hot_pot: "火鍋",
  焼肉: "燒肉",
  ラーメン: "拉麵",
  お好み焼き: "大阪燒",
};

/** Every Chinese cuisine name we have, for reading a traveler's words (wantedMeals.ts). */
export const CUISINE_LABEL_NAMES: readonly string[] = [
  ...new Set(Object.values(CUISINE_LABELS)),
];

/** The Chinese names of the cuisine values we know, in order, without repeats; others are left out. */
export function knownCuisineLabels(cuisine: string): string[] {
  const labels = cuisine
    .split(/[;,]/)
    .map((c) => CUISINE_LABELS[c.trim().toLowerCase()])
    .filter((l): l is string => Boolean(l));
  return [...new Set(labels)];
}

/** `ramen;japanese` → 「拉麵、日本料理」. */
export function cuisineLabel(cuisine: string): string {
  return cuisine
    .split(/[;,]/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)
    .map((c) => CUISINE_LABELS[c] ?? c.replace(/_/g, " "))
    .join("、");
}

const DAY_LABELS: Record<string, string> = {
  Mo: "週一",
  Tu: "週二",
  We: "週三",
  Th: "週四",
  Fr: "週五",
  Sa: "週六",
  Su: "週日",
  PH: "國定假日",
};

/**
 * OSM opening_hours, one rule per line with day names in Chinese:
 * `Mo-Fr 11:00-22:00; Sa,Su off` → 「週一–週五 11:00–22:00」「週六、週日 公休」.
 * Only the common parts are reworded; the rest of the syntax (week numbers,
 * months) is left as written, so nothing is lost by a partial rewrite.
 */
export function openingHoursLines(openingHours: string): string[] {
  return openingHours
    .split(";")
    .map((rule) => rule.trim())
    .filter(Boolean)
    .map((rule) => {
      if (rule === "24/7") return "24 小時營業";
      return rule
        .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DAY_LABELS[d])
        .replace(/(\d{1,2}:\d{2})-(\d{1,2}:\d{2}\+?)/g, "$1–$2")
        .replace(/(週.|國定假日)-(週.)/g, "$1–$2")
        .replace(/(週.|國定假日),/g, "$1、")
        .replace(/\boff\b|\bclosed\b/g, "公休");
    });
}

/** The address only when it's an http(s) one: the card links to it. */
export function safeWebsite(website: string | undefined): string | undefined {
  if (!website) return undefined;
  try {
    const url = new URL(website);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}
