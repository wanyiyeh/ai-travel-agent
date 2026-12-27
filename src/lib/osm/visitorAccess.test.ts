import { describe, expect, it } from "vitest";

import {
  readVisitorAccess,
  VISITOR_ACCESS_SYSTEM,
  visitorAccessPrompt,
} from "./visitorAccess";
import testSet from "../../../scripts/visitor-access-eval/places.json";

describe("visitor access (PLAN-020)", () => {
  it("sends the places inside the untrusted wrapper, one per line", () => {
    const prompt = visitorAccessPrompt([
      { names: ["甲滝", "甲\n大滝"], kind: "瀑布", area: "富山縣" },
      { names: ["乙湖"], kind: "湖泊", area: "長野縣" },
    ]);
    expect(prompt).toMatch(
      /<user_input>\n1\. 甲滝 \/ 甲 大滝（瀑布，富山縣）\n2\. 乙湖（湖泊，長野縣）\n<\/user_input>/,
    );
  });

  it("counts a missing or repeated answer as unsure", () => {
    const answers = readVisitorAccess(4, {
      places: [
        { n: 1, access: "yes", closedMonths: [12, 1, 1, 13, 0] },
        { n: 2, access: "no", closedMonths: [1] },
        { n: 3, access: "no", closedMonths: [] },
        { n: 3, access: "yes", closedMonths: [] },
        { n: 9, access: "yes", closedMonths: [] },
      ],
    });
    expect(answers).toEqual([
      { access: "yes", closedMonths: [1, 12] },
      { access: "no", closedMonths: [] },
      { access: "unsure", closedMonths: [] },
      { access: "unsure", closedMonths: [] },
    ]);
  });

  it("has a test set whose answers the prompt doesn't give away", () => {
    const names = testSet.places.flatMap((p) => p.names);
    expect(new Set(names).size).toBe(names.length);
    for (const p of testSet.places) {
      expect(p.sources.length, p.names[0]).toBeGreaterThan(0);
      for (const name of p.names)
        expect(VISITOR_ACCESS_SYSTEM).not.toContain(name);
    }
  });
});
