// ADR-0048 (#552): which OpenStreetMap restaurants and cafés fit what a
// traveler asked for (「拉麵」「安靜的咖啡廳」). Almost none has a description,
// so this goes by the cuisine tag, the kind of place and the name, in code.
// Whatever the data can't tell (「安靜」) comes back as unmet, to be said
// rather than passed off as a match. Pure.

import type { PlaceCandidate } from "@/lib/placeSource";

import { CUISINE_LABEL_NAMES, knownCuisineLabels } from "./placeDetails";
import { foldName } from "./placeSearch";

/** Conditions no OSM field can confirm, for a place to eat or to visit. */
const NO_DATA_WORDS =
  /安靜|清靜|人少|人不多|人潮少|不擠|不用排隊|免排隊|便宜|平價|不貴|高級|好吃|美味|好喝|道地|有氣氛|氣氛好|浪漫|網美|好拍|漂亮|舒適|有插座|有包廂|有座位|有停車場|評價高|評價好|高評價|有名|人氣|熱門|推薦/g;
/** Words around a condition that say nothing about the place. */
const FILLER =
  /的|想吃|想喝|想找|可以|附近|餐廳|餐館|飯館|店家|小店|早餐|午餐|晚餐|宵夜|點心|一間|一家|隨便|其他|一點|比較|又|很|地方|店/g;
/** 「拉麵或壽司」: any one of them will do. */
const ALTERNATIVES = /或是|或者|或|、|\/|，|,/;

interface Concept {
  /** How the traveler may say it; also looked for in the place's name. */
  words: string[];
  /** Any of these cuisine labels (placeDetails.ts), or … */
  labels?: string[];
  /** … any of these place types (placeTypes.ts), or … */
  types?: string[];
  /** … both of these cuisine labels, or … */
  bothLabels?: [string, string];
  /** … a local name like this. */
  localName?: RegExp;
}

// Seoul's barbecue places mostly have no cuisine tag; their names say pork
// belly, ribs or charcoal. Not 닭갈비 (stir-fried chicken) or 갈비탕 (a soup).
const KOREAN_BARBECUE_NAME = /삼겹|숯불|소금구이|연탄구이|(?<!닭)갈비(?!탕)/;
/** A place serving more cuisines than this does none of them in particular. */
const SPECIALIST_MAX_CUISINES = 2;

// What a cuisine's own label doesn't cover: other names for it, and kinds
// of place that are types, not cuisines.
const CONCEPTS: Concept[] = [
  {
    words: ["咖啡廳", "咖啡店", "咖啡館", "咖啡"],
    types: ["cafe", "coffee_shop"],
  },
  { words: ["酒吧", "小酒館"], types: ["bar", "pub"] },
  {
    words: ["居酒屋"],
    labels: ["居酒屋"],
    types: ["japanese_izakaya_restaurant"],
  },
  { words: ["麵包店", "麵包"], labels: ["麵包"], types: ["bakery"] },
  { words: ["速食"], types: ["fast_food_restaurant"] },
  { words: ["全素", "純素"], types: ["vegan_restaurant"] },
  {
    words: ["素食", "蔬食", "吃素"],
    types: ["vegetarian_restaurant", "vegan_restaurant"],
  },
  { words: ["清真"], types: ["halal_restaurant"] },
  {
    words: ["烤肉"],
    labels: ["燒肉", "燒烤", "韓式烤肉"],
    localName: KOREAN_BARBECUE_NAME,
  },
  {
    words: ["韓式烤肉", "韓國烤肉"],
    labels: ["韓式烤肉"],
    bothLabels: ["韓國料理", "燒烤"],
    localName: KOREAN_BARBECUE_NAME,
  },
  { words: ["日式料理", "日式", "日料"], labels: ["日本料理"] },
  { words: ["韓式料理", "韓式", "韓料"], labels: ["韓國料理"] },
  { words: ["中式料理", "中式", "中餐"], labels: ["中華料理"] },
  { words: ["義式料理", "義式"], labels: ["義大利菜", "義大利麵", "披薩"] },
  { words: ["抹茶", "喝茶", "茶館"], labels: ["茶"] },
  {
    words: ["甜點", "甜食"],
    labels: ["甜點", "蛋糕", "冰淇淋", "可麗餅"],
    types: ["ice_cream_shop"],
  },
];

const SPOKEN_FOR = new Set(CONCEPTS.flatMap((c) => c.words));
/** Longest first, so 「韓式烤肉」 isn't read as 「烤肉」. */
const VOCABULARY = [
  ...CONCEPTS.flatMap((concept) =>
    concept.words.map((word) => ({ word, concept })),
  ),
  ...CUISINE_LABEL_NAMES.filter(
    // One character (茶) is in too many other words.
    (label) => label.length > 1 && label !== "早餐" && !SPOKEN_FOR.has(label),
  ).map((label) => ({
    word: label,
    concept: { words: [label], labels: [label] },
  })),
].sort((a, b) => b.word.length - a.word.length) as {
  word: string;
  concept: Concept;
}[];

interface Option {
  /** All of these must hold. */
  concepts: Concept[];
  /** What is left once they are taken out: a shop's name, or something we don't know. */
  rest: string;
}

/** The conditions in the text that the place data can't confirm, as written. */
export function noDataWordsIn(text: string): string[] {
  return [...new Set(text.match(NO_DATA_WORDS) ?? [])];
}

function readOption(text: string): Option {
  let left = text.replace(NO_DATA_WORDS, " ");
  const concepts: Concept[] = [];
  for (const { word, concept } of VOCABULARY) {
    if (!left.includes(word)) continue;
    left = left.replaceAll(word, " ");
    if (!concepts.includes(concept)) concepts.push(concept);
  }
  return { concepts, rest: left.replace(FILLER, " ").replace(/\s+/g, "") };
}

function readOptions(wanted: string): Option[] {
  return wanted
    .split(ALTERNATIVES)
    .map(readOption)
    .filter((o) => o.concepts.length > 0 || o.rest);
}

/** Whether the text names nothing to look for: 「安靜一點的」 is any place, said to be unconfirmed. */
export function isOpenMealRequest(wanted: string): boolean {
  return readOptions(wanted).length === 0;
}

type Meal = Pick<PlaceCandidate, "name" | "originalName" | "cuisine" | "types">;

function hasConcept(place: Meal, concept: Concept): boolean {
  const labels = knownCuisineLabels(place.cuisine ?? "");
  return (
    !!concept.labels?.some((l) => labels.includes(l)) ||
    !!concept.types?.some((t) => place.types?.includes(t)) ||
    !!concept.bothLabels?.every((l) => labels.includes(l)) ||
    !!concept.localName?.test(place.originalName ?? place.name) ||
    // Half the restaurants have no cuisine tag; many say it in their name.
    concept.words.some((w) => place.name.includes(w))
  );
}

const hasName = (place: Meal, text: string) =>
  [place.name, place.originalName].some(
    (n) => n && foldName(n).includes(foldName(text)),
  );

export interface MealMatch<T> {
  place: T;
  /** Parts of the request this place isn't known to meet, as written. */
  unmet: string[];
}

/**
 * The places that fit `wanted`, in the order given but with those that meet
 * all of it first, then those with few cuisines: in 명동, 「拉麵」 found a
 * steak house that also lists ramen. Empty when none does; also for an open request, which
 * has nothing to match (isOpenMealRequest).
 */
export function matchWantedMeals<T extends Meal>(
  places: readonly T[],
  wanted: string,
): MealMatch<T>[] {
  const options = readOptions(wanted);
  const noData = noDataWordsIn(wanted);
  const matches: MealMatch<T>[] = [];
  for (const place of places) {
    let best: string[] | undefined;
    for (const { concepts, rest } of options) {
      if (!concepts.every((c) => hasConcept(place, c))) continue;
      const named = !rest || hasName(place, rest);
      // Without a cuisine or kind to go by, the name is all there is.
      if (!named && concepts.length === 0) continue;
      if (named) best = [];
      else best ??= [rest];
    }
    if (best) matches.push({ place, unmet: [...best, ...noData] });
  }
  const general = ({ place }: MealMatch<T>) =>
    Number(
      knownCuisineLabels(place.cuisine ?? "").length > SPECIALIST_MAX_CUISINES,
    );
  return matches.sort(
    (a, b) => a.unmet.length - b.unmet.length || general(a) - general(b),
  );
}
