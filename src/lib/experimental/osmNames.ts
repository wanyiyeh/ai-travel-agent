// PLAN-009 (#457): the list of OpenStreetMap places that still need a
// Traditional Chinese name, and the check of a finished translation file.
// Translations are kept apart from the OSM data, keyed by OSM id with the
// original name, so refreshing the data doesn't lose them and a changed
// name shows up as out of date.

import { isExtraCategory } from "@/lib/osm/extraPlaceTypes";
import type { PlaceCategory } from "@/lib/osm/importFeatures";
import { simplifiedIn } from "@/lib/osm/traditionalChinese";

export interface NameTask {
  id: string;
  country: string;
  group: string;
  /** Wikipedia pages about the place; the list is sorted by it. */
  sitelinks: number;
  name: string;
  name_en: string;
  /** A Chinese name already known, perhaps simplified; "" when there is none. */
  zh_hint: string;
  hint_source: string;
  lat: number;
  lng: number;
  /**
   * The local Chinese name packaging falls back to (ownChineseName). It still
   * can be corrected in a translation file, but nobody has to write one.
   */
  own_zh?: string;
}

const FOOD_CATEGORIES = [
  "restaurants",
  "fastFood",
  "cafes",
  "bars",
] as const satisfies readonly PlaceCategory[];

/**
 * How the translator names a place: a restaurant keeps its own brand, a sight
 * gets a Chinese name. A type added to a place that already had a category
 * (PLAN-020) doesn't change its group, so its kept translation still counts.
 */
export function nameGroupOf(
  categories: readonly string[],
): "sight" | "lodging" | "station" | "restaurant" {
  const basic = categories.filter((c) => !isExtraCategory(c));
  if (basic.length === 0) return "sight";
  const isFood = (c: string) =>
    (FOOD_CATEGORIES as readonly string[]).includes(c);
  if (basic.some((c) => c !== "lodging" && c !== "stations" && !isFood(c)))
    return "sight";
  if (basic.includes("lodging")) return "lodging";
  return basic.includes("stations") ? "station" : "restaurant";
}

/** A list's columns, in order; the translation program reads them by name. */
export const NAME_TASK_COLUMNS = [
  "id",
  "country",
  "group",
  "sitelinks",
  "name",
  "name_en",
  "zh_hint",
  "hint_source",
  "lat",
  "lng",
] as const satisfies readonly (keyof NameTask)[];
/** Excel reads a UTF-8 file as Chinese only with this. */
export const CSV_BOM = "\uFEFF";

export const TRANSLATION_COLUMNS = [
  "id",
  "name",
  "zh",
  "source",
  "confident",
] as const;
export type Translation = Record<(typeof TRANSLATION_COLUMNS)[number], string>;

const SOURCES = new Set(["osm", "wikidata", "ai", "human"]);
/**
 * Share of the well-known and of the other places that must have a name.
 * The translator leaves a name it isn't sure of unconfirmed and the original
 * is shown instead, so many small shops never get one; the first full run
 * (2026-12-19) named 89.7% of Japan's other places and 64.3% of Korea's,
 * and left 16 small restaurants with Wikipedia pages unnamed.
 */
export const REQUIRED_COVERAGE = { known: 0.999, other: 0.6 };

export function toCsv<T extends object>(
  rows: readonly T[],
  columns: readonly (keyof T & string)[],
): string {
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (
    [
      columns.join(","),
      ...rows.map((r) => columns.map((c) => cell(r[c])).join(",")),
    ].join("\n") + "\n"
  );
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  const endRow = () => {
    row.push(cell);
    cell = "";
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) endRow();
  const [header = [], ...body] = rows;
  return body.map((r) =>
    Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ""])),
  );
}

const FOREIGN_SCRIPT =
  /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

/** Whether a Chinese name still has kana, hangul or Thai in it. */
export const leftoverScriptIn = (text: string): boolean =>
  FOREIGN_SCRIPT.test(text);

/**
 * Name to show by OSM id: confident translations only, and only while the
 * original name still matches the data (a renamed place needs a new one).
 */
export function translatedNames(
  rows: readonly Partial<Translation>[],
  places: readonly { id: string; names: Record<string, string> }[],
): Map<string, string> {
  const out = new Map<string, string>();
  for (const { id = "", zh = "" } of usableRows(rows, places))
    out.set(id, zh.trim());
  return out;
}

/**
 * Ids of the usable translations the user entered or confirmed (`human`), which
 * the packaging keeps even when they equal a rejected Wikidata label (ADR-0032).
 */
export function humanTranslatedIds(
  rows: readonly Partial<Translation>[],
  places: readonly { id: string; names: Record<string, string> }[],
): Set<string> {
  return new Set(
    usableRows(rows, places)
      .filter((r) => r.source === "human")
      .map((r) => r.id ?? ""),
  );
}

function usableRows(
  rows: readonly Partial<Translation>[],
  places: readonly { id: string; names: Record<string, string> }[],
): Partial<Translation>[] {
  const nameOf = new Map(places.map((p) => [p.id, p.names.name]));
  return rows.filter(
    ({ id = "", name, zh = "", confident }) =>
      confident === "yes" && zh.trim() !== "" && nameOf.get(id) === name,
  );
}

export interface TranslationReport {
  errors: string[];
  coverage: {
    known: { done: number; total: number };
    other: { done: number; total: number };
  };
  ok: boolean;
}

/**
 * Checks a finished file against the list it was made from. With `required`
 * (ADR-0052), only those places have to be in the file, and an empty name
 * counts: a session looked and left the original name.
 */
export function checkTranslations(
  tasks: readonly Pick<NameTask, "id" | "name" | "sitelinks">[],
  rows: readonly Partial<Translation>[],
  required?: ReadonlySet<string>,
): TranslationReport {
  const errors: string[] = [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const done = new Set<string>();
  const seen = new Set<string>();
  for (const column of TRANSLATION_COLUMNS) {
    if (rows.length > 0 && rows[0][column] === undefined)
      errors.push(`missing column: ${column}`);
  }
  for (const {
    id = "",
    name = "",
    zh = "",
    source = "",
    confident = "",
  } of rows) {
    const task = byId.get(id);
    const fail = (why: string) => errors.push(`${id || "(no id)"}: ${why}`);
    if (!task) {
      fail("not in the list");
      continue;
    }
    if (seen.has(id)) {
      fail("listed twice");
      continue;
    }
    seen.add(id);
    if (name !== task.name)
      fail(`original name differs: "${name}" vs "${task.name}"`);
    // Left empty on purpose: the original name is shown instead.
    if (!zh.trim()) continue;
    if (!SOURCES.has(source))
      fail(`source must be one of ${[...SOURCES].join(", ")}, got "${source}"`);
    if (confident !== "yes" && confident !== "no")
      fail(`confident must be yes or no, got "${confident}"`);
    const simplified = simplifiedIn(zh);
    if (simplified.length)
      fail(`simplified characters in "${zh}": ${simplified.join("")}`);
    if (leftoverScriptIn(zh)) fail(`kana, hangul or Thai left in "${zh}"`);
    if (confident === "yes") done.add(id);
  }
  const share = (known: boolean) => {
    const group = tasks.filter((t) => t.sitelinks > 0 === known);
    return {
      done: group.filter((t) => done.has(t.id)).length,
      total: group.length,
    };
  };
  const coverage = { known: share(true), other: share(false) };
  const enough = (c: { done: number; total: number }, need: number) =>
    c.done >= c.total * need;
  return {
    errors,
    coverage,
    ok:
      errors.length === 0 &&
      (required
        ? [...required].every((id) => seen.has(id))
        : enough(coverage.known, REQUIRED_COVERAGE.known) &&
          enough(coverage.other, REQUIRED_COVERAGE.other)),
  };
}
