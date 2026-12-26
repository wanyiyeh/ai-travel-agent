// Whether an OSM place is open on a day, or at a minute of it, from its raw
// opening_hours tag (ADR-0033). Only the common subset of the syntax is
// understood — weekdays and ranges, time spans (several, past midnight, or
// open-ended with "+"), off/closed, 24/7 and month-day ranges — which covered
// 95.2% of the 2026-12-17 Japan and Korea files. Anything else in a value
// (comments, sunrise, week numbers, "||" fallbacks) makes the whole value
// unknown: we never guess from the part we read. Public holidays (PH) are
// skipped, there being no holiday calendar: "PH off" closes nothing, and
// "Mo-Su,PH 10:00-21:00" is read by weekday alone.
//
// Pure, and the dates are the trip's local calendar dates ("2026-12-21"):
// the weekday comes from UTC so the server's time zone never shifts it.

const MINUTES_PER_DAY = 24 * 60;

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Minutes since midnight; `end` past MINUTES_PER_DAY runs into the next day. */
type Span = { start: number; end: number };

/** Month-day ordinals (month * 100 + day), inclusive, wrapping past Dec 31 when end < start. */
type MonthDayRange = { from: number; to: number };

type Rule = {
  months?: MonthDayRange[];
  /** 0 = Sunday; undefined means every day. */
  weekdays?: Set<number>;
  /** Empty for off/closed. */
  spans: Span[];
  /** Joined to the rule before by "," rather than ";": adds to it instead of replacing it. */
  additional: boolean;
};

/** A cursor over one ";"-separated part of the value. */
class Reader {
  constructor(
    private readonly text: string,
    public pos = 0,
  ) {}

  skipSpace() {
    while (this.text[this.pos] === " ") this.pos++;
  }

  atEnd(): boolean {
    this.skipSpace();
    return this.pos >= this.text.length;
  }

  peek(pattern: RegExp): RegExpExecArray | null {
    this.skipSpace();
    const match = pattern.exec(this.text.slice(this.pos));
    return match && match.index === 0 ? match : null;
  }

  take(pattern: RegExp): RegExpExecArray | null {
    const match = this.peek(pattern);
    if (match) this.pos += match[0].length;
    return match;
  }
}

const WEEKDAY_TOKEN = /(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/;
const MONTH_TOKEN = new RegExp(`(${MONTHS.join("|")})\\b`);
const TIME = /(\d{1,2}):(\d{2})/;
const SELECTOR_START = new RegExp(
  `${WEEKDAY_TOKEN.source}|${MONTH_TOKEN.source}`,
);

const monthIndex = (name: string) =>
  MONTHS.indexOf(name as (typeof MONTHS)[number]) + 1;
const weekdayIndex = (name: string) =>
  WEEKDAYS.indexOf(name as (typeof WEEKDAYS)[number]);

/** `Dec 26-Jan 10`, `Dec 24-26`, `Dec 25`, `Jan-Mar`, `Dec`, comma-separated. */
function readMonths(reader: Reader): MonthDayRange[] | undefined | null {
  if (!reader.peek(MONTH_TOKEN)) return undefined;
  const ranges: MonthDayRange[] = [];
  do {
    const fromMonth = reader.take(MONTH_TOKEN);
    if (!fromMonth) return null;
    const start = monthIndex(fromMonth[1]);
    const fromDay = reader.take(/(\d{1,2})\b(?!:\d)/);
    let from = start * 100 + (fromDay ? Number(fromDay[1]) : 1);
    let to = start * 100 + (fromDay ? Number(fromDay[1]) : 31);
    if (reader.take(/-/)) {
      const toMonth = reader.take(MONTH_TOKEN);
      const toDay = reader.take(/(\d{1,2})\b(?!:\d)/);
      if (!toMonth && !toDay) return null;
      const end = toMonth ? monthIndex(toMonth[1]) : start;
      if (!fromDay && toDay && !toMonth) return null; // "Jan-5" is not a range
      to = end * 100 + (toDay ? Number(toDay[1]) : 31);
      if (!fromDay) from = start * 100 + 1;
    }
    ranges.push({ from, to });
  } while (
    reader.peek(new RegExp(`,\\s*${MONTH_TOKEN.source}`)) &&
    reader.take(/,/)
  );
  return ranges;
}

/**
 * `Mo-Fr`, `Sa,Su`, `Mo-Su,PH`. Undefined when there is no weekday selector;
 * an empty set when it named only PH (the rule then matches no day); null
 * when it can't be read.
 */
function readWeekdays(reader: Reader): Set<number> | undefined | null {
  if (!reader.peek(WEEKDAY_TOKEN)) return undefined;
  const days = new Set<number>();
  do {
    const first = reader.take(WEEKDAY_TOKEN);
    if (!first) return null;
    if (reader.peek(/\[/)) return null; // "Su[1]", the nth weekday of the month
    if (first[1] === "PH") continue;
    const from = weekdayIndex(first[1]);
    if (reader.take(/-/)) {
      const last = reader.take(/(Mo|Tu|We|Th|Fr|Sa|Su)\b/);
      if (!last) return null;
      const to = weekdayIndex(last[1]);
      for (let d = from; ; d = (d + 1) % 7) {
        days.add(d);
        if (d === to) break;
      }
    } else {
      days.add(from);
    }
  } while (
    reader.peek(new RegExp(`,\\s*${WEEKDAY_TOKEN.source}`)) &&
    reader.take(/,/)
  );
  return days;
}

const minutesOf = (match: RegExpExecArray) =>
  Number(match[1]) * 60 + Number(match[2]);

/** `11:00-15:00, 17:00-22:00`, `18:00-04:00`, `17:00+`. */
function readSpans(reader: Reader): Span[] | null {
  const spans: Span[] = [];
  do {
    const startMatch = reader.take(TIME);
    if (!startMatch) return null;
    const start = minutesOf(startMatch);
    if (start >= MINUTES_PER_DAY || Number(startMatch[2]) >= 60) return null;
    let end: number;
    if (reader.take(/-/)) {
      const endMatch = reader.take(TIME);
      if (!endMatch || Number(endMatch[2]) >= 60) return null;
      end = minutesOf(endMatch);
      if (end > 2 * MINUTES_PER_DAY) return null;
      // 17:00-00:00 ends at midnight; 18:00-04:00 runs into the next day.
      if (end <= start) end += MINUTES_PER_DAY;
      reader.take(/\+/); // "10:00-22:00+": the later end is still a guess
    } else if (reader.take(/\+/)) {
      // Open-ended: open from the start, until late — read as until midnight.
      end = Math.max(start + 1, MINUTES_PER_DAY);
    } else {
      return null;
    }
    spans.push({ start, end });
  } while (reader.peek(/,\s*\d/) && reader.take(/,/));
  return spans;
}

/**
 * One ";"-separated part: a rule, plus any joined to it by "," (additional
 * rules). Null when any of it can't be read; rules naming only PH are dropped.
 */
function readPart(text: string): Rule[] | null {
  const reader = new Reader(text);
  const rules: Rule[] = [];
  let additional = false;
  for (;;) {
    let rule: Rule | undefined;
    let phOnly = false;
    if (reader.take(/24\/7(?![\d:])/)) {
      rule = { spans: [{ start: 0, end: MINUTES_PER_DAY }], additional };
    } else {
      const months = readMonths(reader);
      if (months === null) return null;
      if (months) reader.take(/:/);
      const weekdays = readWeekdays(reader);
      if (weekdays === null) return null;
      phOnly = weekdays?.size === 0;
      if (weekdays) reader.take(/:/);
      if (!months && !weekdays && !reader.peek(TIME)) return null;
      let spans: Span[];
      if (reader.take(/(off|closed)\b/i)) {
        spans = [];
      } else {
        const read = readSpans(reader);
        if (!read) return null;
        spans = read;
      }
      rule = {
        ...(months ? { months } : {}),
        ...(weekdays ? { weekdays } : {}),
        spans,
        additional,
      };
    }
    if (!phOnly) rules.push(rule);
    if (reader.atEnd()) return rules;
    // A "," that isn't inside a list starts an additional rule.
    if (!reader.take(/,/) || !reader.peek(SELECTOR_START)) return null;
    additional = true;
  }
}

/**
 * Whether the whole value is a bare "closed" or "off": how mappers mark a
 * place that has shut down (#611). Beside other rules the word is left
 * unread, since it may only mean "otherwise closed".
 */
export function isShutDown(openingHours: string | undefined): boolean {
  return /^\s*(off|closed)\s*;?\s*$/i.test(openingHours ?? "");
}

/** The value's rules in order, or undefined when any part is outside the subset. */
function parseRules(openingHours: string): Rule[] | undefined {
  if (isShutDown(openingHours)) return [{ spans: [], additional: false }];
  // Comments and fallback rules are outside the subset, whatever they say.
  if (/["|]/.test(openingHours)) return undefined;
  const rules: Rule[] = [];
  for (const part of openingHours.split(";")) {
    if (part.trim() === "") continue;
    const read = readPart(part.trim());
    if (!read) return undefined;
    rules.push(...read);
  }
  // Only PH rules (or nothing): nothing said about ordinary days.
  return rules.length > 0 ? rules : undefined;
}

function parseDate(
  date: string,
): { weekday: number; monthDay: number } | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return undefined;
  const utc = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(utc.getTime())) return undefined;
  return {
    weekday: utc.getUTCDay(),
    monthDay: Number(match[2]) * 100 + Number(match[3]),
  };
}

function inRange(range: MonthDayRange, monthDay: number): boolean {
  return range.from <= range.to
    ? monthDay >= range.from && monthDay <= range.to
    : monthDay >= range.from || monthDay <= range.to;
}

/**
 * The spans that start on `date`. A later rule matching the day replaces what
 * earlier ones said (OSM's rule order), unless it's an additional rule. A day
 * no rule matches is closed.
 */
function spansOn(
  rules: Rule[],
  date: { weekday: number; monthDay: number },
): Span[] {
  let spans: Span[] = [];
  for (const rule of rules) {
    if (rule.weekdays && !rule.weekdays.has(date.weekday)) continue;
    if (rule.months && !rule.months.some((r) => inRange(r, date.monthDay)))
      continue;
    if (rule.spans.length === 0) spans = [];
    else spans = rule.additional ? [...spans, ...rule.spans] : [...rule.spans];
  }
  return spans;
}

function previousDate(date: string): string {
  const utc = new Date(`${date}T00:00:00Z`);
  utc.setUTCDate(utc.getUTCDate() - 1);
  return utc.toISOString().slice(0, 10);
}

/**
 * Whether the place is closed all of `date` (YYYY-MM-DD): no opening that
 * starts that day. Hours running past midnight from the day before don't
 * count as opening the day. Undefined when the value is outside the subset.
 */
export function isClosedOn(
  openingHours: string | undefined,
  date: string,
): boolean | undefined {
  if (!openingHours) return undefined;
  const rules = parseRules(openingHours);
  const day = parseDate(date);
  if (!rules || !day) return undefined;
  return spansOn(rules, day).length === 0;
}

/**
 * Whether the place is open at `minute` (since midnight) on `date`,
 * including hours running past midnight from the day before. Undefined when
 * the value is outside the subset.
 */
export function isOpenAt(
  openingHours: string | undefined,
  date: string,
  minute: number,
): boolean | undefined {
  if (!openingHours) return undefined;
  const rules = parseRules(openingHours);
  const day = parseDate(date);
  if (!rules || !day) return undefined;
  const today = spansOn(rules, day).some(
    (s) => minute >= s.start && minute < s.end,
  );
  if (today) return true;
  const yesterday = parseDate(previousDate(date));
  return (
    yesterday !== undefined &&
    spansOn(rules, yesterday).some((s) => minute < s.end - MINUTES_PER_DAY)
  );
}
