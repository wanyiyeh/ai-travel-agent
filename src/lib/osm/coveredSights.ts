// #700: areas a visit to a better known sight inside them takes the place of,
// by OSM id. 新加坡環球影城 is in 聖淘沙名勝世界, which is on 聖淘沙, and one day
// had all three as separate stops. Named one by one: outlines alone would also
// drop 六本木 for 森美術館 and 宮島 for its summit, and partOf.ts only ever
// drops the less known inner sight.

const SENTOSA_POINT = "n1873935437";
const SENTOSA_BOUNDARY = "r19910279";
const RESORTS_WORLD_SENTOSA = "r9574726";
const UNIVERSAL_STUDIOS_SINGAPORE = "w95756945";

/** The sights whose visit covers this one, read like a place's own partOf. */
export const COVERED_BY: Readonly<Record<string, readonly string[]>> = {
  [SENTOSA_POINT]: [UNIVERSAL_STUDIOS_SINGAPORE],
  [SENTOSA_BOUNDARY]: [UNIVERSAL_STUDIOS_SINGAPORE],
  [RESORTS_WORLD_SENTOSA]: [UNIVERSAL_STUDIOS_SINGAPORE],
};
