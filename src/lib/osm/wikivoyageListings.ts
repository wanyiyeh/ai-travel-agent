// PLAN-020 (#683): the sights English Wikivoyage lists in an article, to set
// beside Claude's visitor access answers. The knowledge file drops listings
// (src/lib/rag/wikitext.ts), so they are read from the page here. Pure.

import { haversineKm } from "@/lib/geo";
import { wikitextToPlain, withoutComments } from "@/lib/rag/wikitext";

import type { PackagedPlace } from "./placeFile";
import { foldName, namesOf } from "./placeSearch";

export interface WikivoyageListing {
  /** The article it is in. */
  article: string;
  /** Folded names, to compare with (foldName). */
  names: string[];
  wikidata?: string;
  lat?: number;
  lng?: number;
}

/** Listings of things to visit; a brewery may be under Drink. */
const LISTING_START = /\{\{\s*(?:see|do|drink|listing|marker)\s*(?=\|)/gi;
/**
 * A same-named listing further than this is another place. Wide, because a
 * lake's position here is where visitors arrive, not its middle.
 */
const SAME_NAME_MAX_KM = 10;
/** Shorter names ("滝") are not a name of one place. */
const MIN_NAME_LENGTH = 2;

/**
 * The template's fields from just after its name. A bar inside a nested
 * template or a link doesn't start a new field.
 */
function fieldsFrom(text: string, start: number): Map<string, string> {
  const parts: string[] = [];
  let depth = 0;
  let from = start;
  let i = start;
  for (; i < text.length; i++) {
    const two = text.slice(i, i + 2);
    if (two === "{{" || two === "[[") {
      depth++;
      i++;
    } else if (two === "}}" || two === "]]") {
      if (depth === 0) break;
      depth--;
      i++;
    } else if (text[i] === "|" && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from, i));
  const fields = new Map<string, string>();
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq > 0)
      fields.set(
        part.slice(0, eq).trim().toLowerCase(),
        part.slice(eq + 1).trim(),
      );
  }
  return fields;
}

/** 「函館山 ''hakodate-yama'', 334m」 gives 函館山 among its names. */
function namesIn(value: string): string[] {
  const plain = wikitextToPlain(value);
  const local = plain.match(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々ヶ・]+/gu,
  );
  return [plain, ...plain.split(/[,、;/()（）]/), ...(local ?? [])];
}

function coordinate(value: string | undefined): number | undefined {
  const n = value ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

export function wikivoyageListings(
  article: string,
  wikitext: string,
): WikivoyageListing[] {
  const text = withoutComments(wikitext);
  const out: WikivoyageListing[] = [];
  for (const match of text.matchAll(LISTING_START)) {
    const fields = fieldsFrom(text, match.index + match[0].length);
    const names = [
      ...new Set(
        [fields.get("name"), fields.get("alt")]
          .flatMap((v) => (v ? namesIn(v) : []))
          .map(foldName)
          .filter((n) => n.length >= MIN_NAME_LENGTH),
      ),
    ];
    const wikidata = /^Q\d+$/.exec(fields.get("wikidata") ?? "")?.[0];
    if (names.length === 0 && !wikidata) continue;
    const lat = coordinate(fields.get("lat"));
    const lng = coordinate(fields.get("long"));
    out.push({
      article,
      names,
      ...(wikidata ? { wikidata } : {}),
      ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
    });
  }
  return out;
}

/** The listing about a place: the same Wikidata item, or its name nearby. */
export function listingOf(
  place: PackagedPlace,
  listings: readonly WikivoyageListing[],
): WikivoyageListing | undefined {
  const item = place.tags?.wikidata;
  const names = new Set(namesOf(place).map(foldName));
  return (
    listings.find((l) => item && l.wikidata === item) ??
    listings.find(
      (l) =>
        l.lat !== undefined &&
        l.lng !== undefined &&
        l.names.some((n) => names.has(n)) &&
        haversineKm(place.lat, place.lng, l.lat, l.lng) <= SAME_NAME_MAX_KM,
    )
  );
}
