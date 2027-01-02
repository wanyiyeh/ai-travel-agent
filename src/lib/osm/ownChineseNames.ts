// ADR-0075 (#723): Hong Kong and Macau name their places in Traditional
// Chinese, and OSM has most of those names outside the Traditional tags: in
// `name:zh`, or at the start of a bilingual `name` (「紅磡 Hung Hom」).

import { toTraditional } from "./traditionalChinese";

/** Elsewhere `name:zh` is Simplified or a mapper's translation as often as not. */
export const OWN_CHINESE_NAME_COUNTRIES: readonly string[] = ["hk", "mo", "tw"];
/**
 * Where a `name` all in Chinese is what the sign says, and beats every
 * Chinese tag (#773): Taiwan's tags are mappers' extras, some of another
 * place (芳珍蔬食 has 八方雲集).
 */
const LOCAL_NAME_FIRST_COUNTRIES: readonly string[] = ["tw"];

const HAN = /\p{Script=Han}/u;
/** Not a Chinese name, whatever Han characters are in it. */
const JAPANESE_OR_KOREAN =
  /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const LATIN = /\p{Script=Latin}/u;
/**
 * Chinese, a space, then only foreign text. The other way round the Chinese
 * may be just the branch (「Plato Cafe & Bistro 佐敦店」), and with no space
 * it is half of a name (「YKY自家麵」), so those are not split.
 */
const CHINESE_THEN_FOREIGN =
  /^([^\p{Script=Latin}]*\p{Script=Han}[^\p{Script=Latin}]*?)\s+[\p{Script=Latin}\d][^\p{Script=Han}]*$/u;

const isChinese = (text: string) =>
  HAN.test(text) && !JAPANESE_OR_KOREAN.test(text);

/** The local name, where it comes before OSM's Chinese tags; else undefined. */
export function localNameFirst(
  names: Readonly<Record<string, string>>,
  country: string,
): string | undefined {
  if (!LOCAL_NAME_FIRST_COUNTRIES.includes(country)) return undefined;
  const name = names.name?.trim() ?? "";
  return isChinese(name) && !LATIN.test(name) ? toTraditional(name) : undefined;
}

/** The Chinese name the place goes by locally, or undefined when unclear. */
export function ownChineseName(
  names: Readonly<Record<string, string>>,
  country: string,
): string | undefined {
  if (!OWN_CHINESE_NAME_COUNTRIES.includes(country)) return undefined;
  const tagged = names["name:zh"]?.trim() ?? "";
  if (isChinese(tagged)) return toTraditional(tagged);
  const name = names.name?.trim() ?? "";
  if (!isChinese(name)) return undefined;
  const chinese = LATIN.test(name)
    ? CHINESE_THEN_FOREIGN.exec(name)?.[1].trim()
    : name;
  return chinese ? toTraditional(chinese) : undefined;
}

/** Already says what it is: a station, or an emergency platform. */
const NAMED_AS_STATION = /(站|月台)$/u;

/**
 * A station's Chinese name with 「站」, which OSM leaves out there: 「沙田」 is
 * also the district and 「天后」 a temple. Elsewhere the session that writes
 * the names adds it (NAME_RULES).
 */
export function withStationSuffix(
  zh: string,
  categories: readonly string[],
  country: string,
): string {
  return OWN_CHINESE_NAME_COUNTRIES.includes(country) &&
    categories.includes("stations") &&
    !NAMED_AS_STATION.test(zh)
    ? `${zh}站`
    : zh;
}
