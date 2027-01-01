import { describe, expect, it } from "vitest";

import {
  SIGHT_SCORE_OVERRIDES,
  withScoreOverrides,
} from "./sightScoreOverrides";

describe("the sight scores corrected by hand (#705)", () => {
  it("win over Claude's, keep the rest of the answer, and add no score", () => {
    const [[id, fixed], [unscored]] = Object.entries(SIGHT_SCORE_OVERRIDES);
    const scores = withScoreOverrides(
      new Map([
        [id, { score: 8, night: true as const }],
        ["n1", { score: 9 }],
      ]),
    );
    expect(scores.get(id)).toEqual({ score: fixed.score, night: true });
    expect(scores.get("n1")).toEqual({ score: 9 });
    expect(scores.has(unscored)).toBe(false);
  });

  it("are keyed by OSM id, with a score Claude could have given", () => {
    for (const [id, { score }] of Object.entries(SIGHT_SCORE_OVERRIDES)) {
      expect(id).toMatch(/^[nwr]\d+$/);
      expect(Number.isInteger(score) && score >= 1 && score <= 10).toBe(true);
    }
  });
});
