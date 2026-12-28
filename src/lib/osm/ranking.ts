// PLAN-010 (#477): the order OpenStreetMap places are offered to the rule
// engine in, and the fame a sight carries. Moved from the quality gate's
// osmRanking.ts (src/lib/experimental) (#457). OSM has no popularity, so sights go by
// how widely Wikipedia covers them and food by how much is known about a
// place. A sight Claude scored at packaging time (ADR-0031, sightScores.ts)
// goes by that score instead.

import { haversineKm } from "@/lib/geo";

import { isHawkerCentreKind } from "./hawkerCentres";
import type { PackagedPlace } from "./placeFile";
import { displayNameOf, foldName, namesOf, type Ranker } from "./placeSearch";
import { isFood, isSight } from "./placeTypes";

/** Fame handed to the engine, which scores it in place of a rating. */
const SIGHT_SCORE_MIN = 2;
const SIGHT_SCORE_MAX = 10;
/** A sight this widely covered gets the top score; 東京タワー has about 70 pages. */
const SITELINKS_FOR_MAX = 60;
/**
 * Above 1 sets the famous apart from the merely known. On a log scale 浅草寺
 * and 国立新美術館 scored 9.8 and 9.5, so the one nearer the hotel won.
 */
const FAME_EXPONENT = 2;
/**
 * Most of a city's scored sights share a few whole scores: in 서울 ten got
 * an 8, and the nearest of them filled the days whatever they were. Up to
 * this much of a point goes by Wikipedia coverage, so among equal scores 宗廟
 * (47 editions) comes before 南山골한옥마을 (8). Under one point, so coverage
 * never outranks a higher score (#500).
 */
const COVERAGE_TIEBREAK_MAX = 0.9;

/** Two entries with one name closer than this are one place. */
const SAME_PLACE_MAX_KM = 1;
/** A name used by this many places in the area is a chain. */
const CHAIN_MIN_BRANCHES = 4;
/** One extra kilometre costs a meal place as much as one missing detail. */
const FOOD_POINTS_PER_KM = 1;
const CHAIN_PENALTY = 5;
/**
 * The country's own food counts as much as one more known detail: foreign
 * restaurants have more of theirs filled in, and came up more than their share
 * (#633). Small, so a well-known foreign one still comes up. Not for one
 * that is also a sight or lodging: it is ranked among those too, and moving
 * it there changed where a trip stays and what each day sees.
 */
const LOCAL_FOOD_BONUS = 2;
/**
 * On top of LOCAL_FOOD_BONUS, for a hawker centre (Singapore only). Few have
 * a cuisine, hours or website tagged, so they came up for about one lunch or
 * dinner in seven, though it is where travelers there eat (#675). About one a
 * day with this: the day's other meal avoids a second one.
 */
const HAWKER_CENTRE_BONUS = 4;
/**
 * Taken off a vegetarian-only restaurant when the search asks for them last.
 * Vietnam's have more tags filled in than its other restaurants, and most
 * are local food too: half of 胡志明市's meals were at one (#646). As much as
 * the bonus, so a good one still comes up now and then.
 */
const VEGETARIAN_ONLY_PENALTY = 2;

/** 2 (unknown) to 10 (world-famous), from the Wikipedia editions about it. */
export function sightScore(sitelinks: number | undefined): number {
  const share =
    Math.min(1, (sitelinks ?? 0) / SITELINKS_FOR_MAX) ** FAME_EXPONENT;
  return SIGHT_SCORE_MIN + (SIGHT_SCORE_MAX - SIGHT_SCORE_MIN) * share;
}

/** Claude's 1-10 on the same scale, spread the same way. */
export function claudeSightScore(score: number): number {
  return (
    SIGHT_SCORE_MIN +
    (SIGHT_SCORE_MAX - SIGHT_SCORE_MIN) * (score / 10) ** FAME_EXPONENT
  );
}

/** A sight's fame: Claude's score where it has one, else its coverage. */
export function fameScore(
  p: Pick<PackagedPlace, "score" | "sitelinks">,
): number {
  return p.score !== undefined
    ? claudeSightScore(p.score)
    : sightScore(p.sitelinks);
}

/**
 * The fame the engine schedules a sight by: fameScore, with a scored sight's
 * coverage breaking ties between equal scores (COVERAGE_TIEBREAK_MAX). Only
 * the scheduling uses it, not which places are offered: ranking by it put
 * 代々木公園 in 東京's pool, and 皇居 dropped out.
 */
export function sightRating(
  p: Pick<PackagedPlace, "score" | "sitelinks">,
): number {
  if (p.score === undefined) return sightScore(p.sitelinks);
  const coverage = Math.min(1, (p.sitelinks ?? 0) / SITELINKS_FOR_MAX);
  return claudeSightScore(
    Math.min(10, p.score + COVERAGE_TIEBREAK_MAX * coverage),
  );
}

type ChainKey = (p: PackagedPlace) => string;

/**
 * A place's chain: its brand tag, else a brand some other branch is tagged
 * with that its name starts with as a whole word (タリーズコーヒー
 * ルミネエスト新宿B1店 has no brand tag), else its name.
 */
export function createChainKey(places: readonly PackagedPlace[]): ChainKey {
  const brands = [
    ...new Set(
      places
        .map((p) => p.tags?.brand?.normalize("NFKC").trim())
        .filter((b): b is string => !!b),
    ),
  ].sort((a, b) => b.length - a.length);
  return (p) => {
    if (p.tags?.brand) return foldName(p.tags.brand);
    const name = p.name.normalize("NFKC");
    const brand = brands.find(
      (b) => name.startsWith(b) && /^\s/u.test(name.slice(b.length)),
    );
    return foldName(brand ?? p.name);
  };
}

/** Names or brands with many branches among `places`. */
export function findChains(
  places: readonly PackagedPlace[],
  chainKey: ChainKey = createChainKey(places),
): Set<string> {
  const counts = new Map<string, number>();
  for (const p of places) {
    if (!p.kind.amenity && !p.kind.shop) continue;
    const key = chainKey(p);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return new Set(
    [...counts]
      .filter(([k, n]) => k && n >= CHAIN_MIN_BRANCHES)
      .map(([k]) => k),
  );
}

/** Drops later entries for a place already kept: same Wikidata item, or same name nearby. */
export function withoutDuplicates(
  places: readonly PackagedPlace[],
): PackagedPlace[] {
  const kept: PackagedPlace[] = [];
  const items = new Set<string>();
  const byName = new Map<string, PackagedPlace[]>();
  for (const p of places) {
    const item = p.tags?.wikidata;
    if (item && items.has(item)) continue;
    const names = new Set(
      [p.name, displayNameOf(p)].map(foldName).filter(Boolean),
    );
    const twin = [...names].some((n) =>
      byName
        .get(n)
        ?.some(
          (q) => haversineKm(p.lat, p.lng, q.lat, q.lng) <= SAME_PLACE_MAX_KM,
        ),
    );
    if (twin) continue;
    if (item) items.add(item);
    for (const n of names) byName.set(n, [...(byName.get(n) ?? []), p]);
    kept.push(p);
  }
  return kept;
}

/** Details that suggest an established place someone bothered to describe. */
function foodDetail(p: PackagedPlace): number {
  const tags = p.tags ?? {};
  return (
    (tags.cuisine ? 2 : 0) +
    (tags.opening_hours ? 2 : 0) +
    (tags.website ? 2 : 0) +
    (tags.wikidata ? 4 : 0) +
    Math.min(2, namesOf(p).length - 1)
  );
}

export interface OsmRanking {
  rank: Ranker;
  /** `rank`, with vegetarian-only restaurants lower. */
  rankVegetarianLast: Ranker;
  /** A sight's fame for the engine's scoring; undefined for anything else. */
  fameOf: (p: PackagedPlace) => number | undefined;
  /** The chain a restaurant or shop is a branch of, if it is one. */
  chainOf: (p: PackagedPlace) => string | undefined;
}

export function createOsmRanking(
  places: readonly PackagedPlace[],
  isLocal: (p: PackagedPlace) => boolean = () => false,
  isVegetarian: (p: PackagedPlace) => boolean = () => false,
): OsmRanking {
  const chainKey = createChainKey(places);
  const chains = findChains(places, chainKey);

  const rankWith = (
    candidates: PackagedPlace[],
    center: Parameters<Ranker>[1],
    vegetarianPenalty: number,
  ) => {
    const km = (p: PackagedPlace) =>
      haversineKm(center.lat, center.lng, p.lat, p.lng);
    const score = (p: PackagedPlace) =>
      isFood(p)
        ? foodDetail(p) +
          (isLocal(p) && !isSight(p) && !p.kind.tourism
            ? LOCAL_FOOD_BONUS
            : 0) +
          (isHawkerCentreKind(p.kind) ? HAWKER_CENTRE_BONUS : 0) -
          (vegetarianPenalty && isVegetarian(p) ? vegetarianPenalty : 0) -
          FOOD_POINTS_PER_KM * km(p) -
          (chains.has(chainKey(p)) ? CHAIN_PENALTY : 0)
        : // Ties only. Two entries for one sight: the better named one wins
          // (明治神宮, not its 本殿). Distance the engine weighs itself.
          fameScore(p) + namesOf(p).length / 1e4 - km(p) / 1e6;
    // A repeat goes even when the entry it stands for isn't among these (it
    // may come from another search), unless nothing else answers.
    const originals = candidates.filter((p) => !p.sameAs);
    const ordered = (originals.length ? originals : candidates)
      .map((p) => ({ p, s: score(p) }))
      .sort((a, b) => b.s - a.s || a.p.id.localeCompare(b.p.id))
      .map(({ p }) => p);
    // One branch of a chain is enough for a whole trip.
    const seen = new Set<string>();
    return withoutDuplicates(ordered).filter((p) => {
      if (!isFood(p) || !chains.has(chainKey(p))) return true;
      const fresh = !seen.has(chainKey(p));
      seen.add(chainKey(p));
      return fresh;
    });
  };

  return {
    rank: (candidates, center) => rankWith(candidates, center, 0),
    rankVegetarianLast: (candidates, center) =>
      rankWith(candidates, center, VEGETARIAN_ONLY_PENALTY),
    fameOf: (p) => (!isFood(p) && isSight(p) ? sightRating(p) : undefined),
    chainOf: (p) => {
      const key = isFood(p) ? chainKey(p) : undefined;
      return key !== undefined && chains.has(key) ? key : undefined;
    },
  };
}
