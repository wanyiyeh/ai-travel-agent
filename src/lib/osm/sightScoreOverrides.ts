// #705 (ADR-0072): sight scores corrected by hand, for what Claude can't tell
// from a name and a kind. They win over Claude's whenever scores are written
// into a place file; the paid cache keeps Claude's own answers.

import type { SightScore } from "./sightScores";

interface Override {
  /** For a reader; the OSM id is what counts. */
  name: string;
  score: number;
  reason: string;
}

/** The boat starts 1.5 to 2.8 km away: too far for partOf and for sameAs. */
const TAM_COC_BOAT_REASON =
  "A river cave the Tam Cốc boat ride (n4567308091) goes through, no stop of its own";

/** By OSM id. */
export const SIGHT_SCORE_OVERRIDES: Readonly<Record<string, Override>> = {
  n3393595444: { name: "Hang Cả", score: 3, reason: TAM_COC_BOAT_REASON },
  n3189559919: { name: "Hang Hai", score: 3, reason: TAM_COC_BOAT_REASON },
  n3189559920: { name: "Hang Ba", score: 3, reason: TAM_COC_BOAT_REASON },
};

/** `scores` with the corrections in; a place without a score gets none. */
export function withScoreOverrides(
  scores: ReadonlyMap<string, SightScore>,
): Map<string, SightScore> {
  return new Map(
    [...scores].map(([id, s]) => {
      const fixed = SIGHT_SCORE_OVERRIDES[id];
      return [id, fixed ? { ...s, score: fixed.score } : s];
    }),
  );
}
