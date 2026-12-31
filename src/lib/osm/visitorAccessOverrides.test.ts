import { describe, expect, it } from "vitest";

import {
  VISITOR_ACCESS_OVERRIDES,
  withAccessOverrides,
} from "./visitorAccessOverrides";

describe("the user's corrections (#684)", () => {
  it("win over Claude's answers and leave the others", () => {
    const [[item, fixed]] = Object.entries(VISITOR_ACCESS_OVERRIDES);
    const answers = withAccessOverrides(
      new Map([
        [item, { access: "unsure" as const, closedMonths: [] }],
        ["Q1", { access: "yes" as const, closedMonths: [2] }],
      ]),
    );
    expect(answers.get(item)).toEqual({
      access: fixed.access,
      closedMonths: fixed.closedMonths,
    });
    expect(answers.get("Q1")).toEqual({ access: "yes", closedMonths: [2] });
  });

  it("are keyed by Wikidata item, with closed months only for a yes", () => {
    for (const [item, o] of Object.entries(VISITOR_ACCESS_OVERRIDES)) {
      expect(item).toMatch(/^Q\d+$/);
      expect(o.closedMonths).toEqual(
        [...new Set(o.closedMonths)]
          .filter((m) => m >= 1 && m <= 12)
          .sort((a, b) => a - b),
      );
      if (o.access !== "yes") expect(o.closedMonths).toEqual([]);
    }
  });
});
