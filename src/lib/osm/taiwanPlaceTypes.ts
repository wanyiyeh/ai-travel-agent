// PLAN-021 (#788): the place types Taiwan's domestic interests search for,
// which OSM has no tag for, so the name tells. Added when the source answers
// rather than in placeTypesOf, which the stored descriptions are keyed by.

import type { PackagedPlace } from "./placeFile";

export const NIGHT_MARKET_TYPE = "night_market";
export const OLD_STREET_TYPE = "old_street";
export const HOT_SPRING_HOTEL_TYPE = "hot_spring_hotel";

const DOMESTIC_TYPES: ReadonlySet<string> = new Set([
  NIGHT_MARKET_TYPE,
  OLD_STREET_TYPE,
  HOT_SPRING_HOTEL_TYPE,
]);

/** Whether a search is for one of these types. */
export const isDomesticSearch = (types: readonly string[]) =>
  types.some((t) => DOMESTIC_TYPES.has(t));

const TAIWAN = "tw";

/** Closed for good or for now, which mappers write in the name. */
const SHUT_NAME = /歇業|休業|停業/;

const NIGHT_MARKET_NAME = /夜市/;
/** Part of a night market, or one with no name of its own. */
const NOT_A_NIGHT_MARKET_NAME = /入口|牌樓|停車場|^夜市區?$/;
/**
 * 「青草湖週三夜市」: open on the days its name says. Left out unless its
 * hours are known too, as nothing else would keep it off the other days.
 */
const WEEKDAY_IN_NAME = /(星期|週|周)[一二三四五六日]/;

/** 「九份老街」, 「埔頭街(鹿港老街)」; not 「老街溪」 or a shop named after one. */
const OLD_STREET_NAME = /老街(徒步區)?[)）]?$/;
/** Well-known old streets whose name doesn't say so, by OSM id. */
const OLD_STREETS_BY_ID: Readonly<Record<string, string>> = {
  w159143986: "神農街 (台南)",
  n1741566804: "墾丁大街",
  w332797863: "中央街 (澎湖)",
};

const HOT_SPRING_NAME = /溫泉|温泉|湯/;
/** Lodging with 湯 in its name and no hot spring, by OSM id. */
const NOT_HOT_SPRINGS: Readonly<Record<string, string>> = {
  w943704758: "湯野精品旅館: a motel in 民雄, by no hot spring",
};
const RECEPTION_NAME = /接待處/;

type Named = Pick<
  PackagedPlace,
  "id" | "name" | "zh" | "categories" | "kind" | "tags"
>;

function domesticTypesOf(p: Named): string[] {
  const names = [p.name, p.zh].filter((n): n is string => !!n);
  const says = (pattern: RegExp) => names.some((n) => pattern.test(n));
  if (says(SHUT_NAME)) return [];
  const isSight = p.categories.includes("sights");

  if (p.categories.includes("lodging"))
    return says(HOT_SPRING_NAME) &&
      !says(RECEPTION_NAME) &&
      !(p.id in NOT_HOT_SPRINGS)
      ? [HOT_SPRING_HOTEL_TYPE]
      : [];
  if (
    (isSight || p.categories.includes("markets")) &&
    says(NIGHT_MARKET_NAME) &&
    !says(NOT_A_NIGHT_MARKET_NAME) &&
    !(says(WEEKDAY_IN_NAME) && !p.tags?.opening_hours)
  )
    return [NIGHT_MARKET_TYPE];
  if (isSight && (says(OLD_STREET_NAME) || p.id in OLD_STREETS_BY_ID))
    return [OLD_STREET_TYPE];
  return [];
}

/**
 * A place's types with those of Taiwan's domestic interests after them, so
 * its main type stays what it was. Every other country's are left alone.
 */
export const withDomesticTypes = (
  country: string | undefined,
  p: Named,
  types: string[],
): string[] => (country === TAIWAN ? [...types, ...domesticTypesOf(p)] : types);
