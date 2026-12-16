// PLAN-009 (#457): the order OpenStreetMap places are offered to the rule
// engine in. OSM has no popularity, so sights go by how widely Wikipedia
// covers them, and food by how much is known about a place. Experimental:
// nothing on the production path imports this module (a test checks).

import {
  displayNameOf,
  foldName,
  googleTypesOf,
  type OsmPlace,
  type Ranker,
  type RatingOf,
} from "@/lib/experimental/osmGoogleFetch";
import type { SightScores } from "@/lib/experimental/osmSightScores";
import type { WikidataInfo } from "@/lib/experimental/wikidataSitelinks";
import { haversineKm } from "@/lib/geo";

/** Scores handed to the engine as a rating. */
const SIGHT_SCORE_MIN = 2;
const SIGHT_SCORE_MAX = 10;
/** A sight this widely covered gets the top score; 東京タワー has about 70 pages. */
const SITELINKS_FOR_MAX = 60;
/**
 * Above 1 sets the famous apart from the merely known. On a log scale 浅草寺
 * and 国立新美術館 scored 9.8 and 9.5, so the one nearer the hotel won.
 */
const FAME_EXPONENT = 2;
/** A Chinese article counts as this many more pages. */
const ZH_WIKI_BONUS = 5;

/** Two entries with one name closer than this are one place. */
const SAME_PLACE_MAX_KM = 1;
/** A name used by this many places in the area is a chain. */
const CHAIN_MIN_BRANCHES = 4;
/** One extra kilometre costs a meal place as much as one missing detail. */
const FOOD_POINTS_PER_KM = 1;
const CHAIN_PENALTY = 5;

/** 2 (unknown) to 10 (world-famous). */
export function sightScore(info: WikidataInfo | undefined): number {
  const pages = info ? info.sitelinks + (info.zhWiki ? ZH_WIKI_BONUS : 0) : 0;
  const share = Math.min(1, pages / SITELINKS_FOR_MAX) ** FAME_EXPONENT;
  return SIGHT_SCORE_MIN + (SIGHT_SCORE_MAX - SIGHT_SCORE_MIN) * share;
}

/** Claude's 1–10 on the same scale, spread the same way. */
export function claudeSightScore(score: number): number {
  return (
    SIGHT_SCORE_MIN +
    (SIGHT_SCORE_MAX - SIGHT_SCORE_MIN) * (score / 10) ** FAME_EXPONENT
  );
}

const chainKey = (p: OsmPlace) =>
  foldName(p.tags["brand"] ?? p.names.name ?? "");

/** Names or brands with many branches among `places`. */
export function findChains(places: OsmPlace[]): Set<string> {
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

/** Drops later entries for a place already kept: same item, or same name nearby. */
export function withoutDuplicates(places: OsmPlace[]): OsmPlace[] {
  const kept: OsmPlace[] = [];
  const items = new Set<string>();
  const byName = new Map<string, OsmPlace[]>();
  for (const p of places) {
    const item = p.tags.wikidata;
    if (item && items.has(item)) continue;
    const names = new Set(
      [p.names.name ?? "", displayNameOf(p)].map(foldName).filter(Boolean),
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

const FOOD_KINDS = new Set([
  "restaurant",
  "fast_food",
  "cafe",
  "ice_cream",
  "bar",
  "pub",
]);
const isFood = (p: OsmPlace) =>
  FOOD_KINDS.has(p.kind.amenity ?? "") || p.kind.shop === "bakery";
export const isSight = (p: OsmPlace) =>
  googleTypesOf(p).includes("tourist_attraction") ||
  !!p.kind.leisure ||
  !!p.kind.historic;

/** Details that suggest an established place someone bothered to describe. */
function foodDetail({ tags, names }: OsmPlace): number {
  return (
    (tags.cuisine ? 2 : 0) +
    (tags.opening_hours ? 2 : 0) +
    (tags.website ? 2 : 0) +
    (tags.wikidata ? 4 : 0) +
    Math.min(2, Object.keys(names).length - 1)
  );
}

export function createOsmRanking(
  places: OsmPlace[],
  info: ReadonlyMap<string, WikidataInfo>,
  claude: SightScores = new Map(),
): { rank: Ranker; ratingOf: RatingOf } {
  const chains = findChains(places);
  const claudeOf = (p: OsmPlace) => claude.get(p.tags.wikidata ?? "");
  const scoreOf = (p: OsmPlace) => {
    const scored = claudeOf(p);
    return scored
      ? claudeSightScore(scored.score)
      : sightScore(info.get(p.tags.wikidata ?? ""));
  };

  const rank: Ranker = (candidates, center) => {
    const km = (p: OsmPlace) =>
      haversineKm(center.lat, center.lng, p.lat, p.lng);
    const score = (p: OsmPlace) =>
      isFood(p)
        ? foodDetail(p) -
          FOOD_POINTS_PER_KM * km(p) -
          (chains.has(chainKey(p)) ? CHAIN_PENALTY : 0)
        : // Ties only. Two entries for one sight: the better named one wins
          // (明治神宮, not its 本殿). Distance the engine weighs itself.
          scoreOf(p) + Object.keys(p.names).length / 1e4 - km(p) / 1e6;
    // The entry a repeat stands for may come from another search, so a repeat
    // goes even when that one isn't here, unless nothing else answers.
    const originals = candidates.filter((p) => !claudeOf(p)?.sameAs);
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
    rank,
    ratingOf: (p) => (!isFood(p) && isSight(p) ? scoreOf(p) : undefined),
  };
}
