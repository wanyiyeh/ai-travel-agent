// PLAN-010 (#477): finding OpenStreetMap places and cities by name, in
// memory. Moved from the quality gate's osmGoogleFetch.ts (src/lib/experimental).

import { haversineKm } from "@/lib/geo";

import type { PackagedCity, PackagedPlace } from "./placeFile";

type LatLng = { lat: number; lng: number };

/** Best first, for a search around `center`. */
export type Ranker = (
  places: PackagedPlace[],
  center: LatLng,
) => PackagedPlace[];

// Character variants that keep one sight's Japanese, Korean and Taiwanese
// spellings apart: 淺草寺 / 浅草寺.
const VARIANTS: Record<string, string> = {
  浅: "淺",
  区: "區",
  国: "國",
  宝: "寶",
  広: "廣",
  駅: "站",
  桜: "櫻",
  黒: "黑",
  沢: "澤",
  渋: "澀",
  横: "橫",
  浜: "濱",
  斉: "齊",
  滝: "瀧",
  鉄: "鐵",
  蔵: "藏",
  竜: "龍",
  円: "圓",
  巌: "巖",
  増: "增",
  亀: "龜",
  楽: "樂",
  気: "氣",
  芸: "藝",
  会: "會",
};

/** Case, width, spacing, punctuation and character variants folded away. */
export function foldName(name: string): string {
  const plain = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, "");
  return [...plain].map((c) => VARIANTS[c] ?? c).join("");
}

/** Every name a place or city goes by: local, Chinese, English. */
export function namesOf(
  p: Pick<PackagedPlace, "name" | "zh" | "en">,
): string[] {
  return [p.name, p.zh, p.en].filter((n): n is string => !!n);
}

/** The name shown: Traditional Chinese if there is one, else the local name. */
export const displayNameOf = (p: Pick<PackagedPlace, "name" | "zh">) =>
  p.zh ?? p.name;

/** A name shorter than this only matches exactly: 「港」 is in hundreds of names. */
const CONTAINS_MIN_LENGTH = 3;
/** Searches are biased within 50 km at most; a same-named place beyond that is another one. */
export const NAME_SEARCH_MAX_KM = 60;
const CITY_PLACE_RANK: Record<string, number> = { city: 2, town: 1 };
/** An OSM node, as its id says ("n123"); boundaries are "r…" and "w…". */
const isNode = (c: Pick<PackagedCity, "id">) => c.id.startsWith("n");

/**
 * The city a name means, the biggest one when several share it. A city's
 * node comes before its boundary: the node is where mappers put the city,
 * while a boundary's point is the middle of its area, which for 釜山 is in
 * the sea and for 高崎 11 km out of town; the boundary's population is often
 * the larger one.
 */
export function findCity(
  cities: readonly PackagedCity[],
  query: string,
): PackagedCity | undefined {
  // 「京都市」 is found by 「京都」 and the other way round.
  const bare = (s: string) => foldName(s).replace(/(特別市|廣域市|市)$/u, "");
  const wanted = bare(query);
  if (!wanted) return undefined;
  return cities
    .filter((c) => namesOf(c).some((n) => bare(n) === wanted))
    .sort(
      (a, b) =>
        (CITY_PLACE_RANK[b.place] ?? 0) - (CITY_PLACE_RANK[a.place] ?? 0) ||
        Number(isNode(b)) - Number(isNode(a)) ||
        (b.population ?? 0) - (a.population ?? 0),
    )[0];
}

/**
 * Places a query names, best match first. The engine appends a district or a
 * city to the name, so every run of words is tried, longest first, except a
 * run that is only a city's name.
 */
export function findByName(
  places: readonly PackagedPlace[],
  cities: readonly PackagedCity[],
  query: string,
  center: LatLng,
  rank: Ranker,
): PackagedPlace[] {
  const words = query.trim().split(/\s+/);
  const runs: string[] = [];
  for (let len = words.length; len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const run = words.slice(i, i + len).join(" ");
      if (words.length > 1 && findCity(cities, run)) continue;
      runs.push(foldName(run));
    }
  }
  const near = places
    .filter(
      (p) =>
        haversineKm(center.lat, center.lng, p.lat, p.lng) <= NAME_SEARCH_MAX_KM,
    )
    .map((p) => ({ p, names: namesOf(p).map(foldName) }));
  for (const run of runs) {
    if (!run) continue;
    const exact = near.filter(({ names }) => names.includes(run));
    if (exact.length)
      return rank(
        exact.map(({ p }) => p),
        center,
      );
    if (run.length < CONTAINS_MIN_LENGTH) continue;
    const partial = near.filter(({ names }) =>
      names.some((n) => n.includes(run)),
    );
    if (partial.length)
      return rank(
        partial.map(({ p }) => p),
        center,
      );
  }
  return [];
}
