// ADR-0075 (#723): Hong Kong and Macau name their places in Traditional
// Chinese, and OSM has most of those names outside the Traditional tags: in
// `name:zh`, or at the start of a bilingual `name` (「紅磡 Hung Hom」).

import { toTraditional } from "./traditionalChinese";

/** Elsewhere `name:zh` is Simplified or a mapper's translation as often as not. */
export const OWN_CHINESE_NAME_COUNTRIES: readonly string[] = ["hk", "mo"];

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
