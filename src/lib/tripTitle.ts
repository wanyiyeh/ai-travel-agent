// The trip title is the model's free text from generation ("首爾 5 天",
// "京阪五日遊"). When 重新規劃 changes how many days the trip has, the day
// count written in it would contradict the trip (#378), so it is rewritten
// in place; a title without one stays as it is.

const DIGITS = "零一二三四五六七八九";
const CHINESE_NUMBER = "[一二兩三四五六七八九十]+";

// A number followed by 天/日, optionally then N夜. Not after 月 or a digit,
// so a date such as 11月5日 is never taken for the trip's length.
const DAY_COUNT = new RegExp(
  `(?<![月\\d])(\\d+|${CHINESE_NUMBER})(\\s*)(天|日)(?:(\\d+|${CHINESE_NUMBER})(\\s*)夜)?`,
  "g",
);

function chineseToNumber(text: string): number | undefined {
  const digit = (c: string) => (c === "兩" ? 2 : DIGITS.indexOf(c));
  if (text === "十") return 10;
  const [tens, ones] = text.split("十");
  if (ones === undefined) return text.length === 1 ? digit(text) : undefined;
  const t = tens === "" ? 1 : digit(tens);
  const o = ones === "" ? 0 : digit(ones);
  if (t < 1 || o < 0 || tens.length > 1 || ones.length > 1) return undefined;
  return t * 10 + o;
}

function numberToChinese(n: number): string {
  if (n < 10) return DIGITS[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return (
    (tens === 1 ? "" : DIGITS[tens]) + "十" + (ones === 0 ? "" : DIGITS[ones])
  );
}

const valueOf = (text: string) =>
  /^\d+$/.test(text) ? Number(text) : chineseToNumber(text);

// Written the way the title wrote the number it replaces.
const writeLike = (text: string, n: number) =>
  /^\d+$/.test(text) || n >= 100 ? String(n) : numberToChinese(n);

/** The title with its day count (and nights) moved from `before` to `after`. */
export function retitleForDayCount(
  title: string,
  before: number,
  after: number,
): string {
  if (!title || before === after || after < 1) return title;
  return title.replace(
    DAY_COUNT,
    (
      match,
      days: string,
      gap: string,
      unit: string,
      nights?: string,
      nightGap?: string,
    ) => {
      if (valueOf(days) !== before) return match;
      const night =
        nights !== undefined && valueOf(nights) === before - 1
          ? `${writeLike(nights, after - 1)}${nightGap}夜`
          : nights !== undefined
            ? `${nights}${nightGap}夜`
            : "";
      return `${writeLike(days, after)}${gap}${unit}${night}`;
    },
  );
}
