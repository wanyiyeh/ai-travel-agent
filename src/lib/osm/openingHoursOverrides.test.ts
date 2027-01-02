import { describe, expect, it } from "vitest";

import { SHINJUKU, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";

import { isClosedOn } from "./openingHours";
import { OPENING_HOURS_OVERRIDES } from "./openingHoursOverrides";
import { createOsmPlaceSource } from "./osmPlaceSource";

/** The hours a trip gets for the place, whatever OSM says. */
async function hoursOf(id: string, osmHours?: string) {
  const found = await createOsmPlaceSource([
    {
      ...syntheticJapanFile(),
      places: [
        {
          id,
          name: "x",
          ...SHINJUKU,
          categories: ["sights"],
          kind: { tourism: "attraction" },
          ...(osmHours ? { tags: { opening_hours: osmHours } } : {}),
        },
      ],
    },
  ]).nearby({
    coords: SHINJUKU,
    types: ["tourist_attraction"],
    radiusM: 100,
    maxCount: 1,
    detail: "basic",
    match: "any",
  });
  return found?.[0].openingHours;
}

describe("the opening hours checked by hand (#735)", () => {
  it("are all in the syntax the planner reads, from a named source", () => {
    for (const [id, { hours, source }] of Object.entries(
      OPENING_HOURS_OVERRIDES,
    )) {
      expect(id).toMatch(/^[nwr]\d+$/);
      expect(isClosedOn(hours, "2027-05-12"), id).toBeDefined();
      expect(new URL(source).protocol).toBe("https:");
    }
  });

  it.each([
    ["w102474363", "2027-01-26", true],
    ["w102474363", "2027-04-28", true],
    ["w102474363", "2027-04-29", false],
    ["w102474363", "2027-05-12", false],
    ["w102474363", "2026-11-03", false],
    ["w102474363", "2026-11-04", true],
    ["n4252013090", "2027-01-26", true],
    ["n4252183489", "2027-01-25", true],
    ["w257882278", "2026-12-22", false],
    ["w257882278", "2026-12-23", true],
    ["w257882278", "2027-01-07", true],
    ["w257882278", "2027-01-08", false],
    ["n2302330743", "2027-02-10", true],
    ["n2302330743", "2027-03-26", false],
    ["n6037884622", "2027-06-04", true],
    ["n6037884622", "2027-06-05", false],
    ["n4361655612", "2027-01-15", false],
    ["n4361655612", "2027-11-10", true],
    ["n283740485", "2027-01-15", false],
    ["n283740485", "2027-04-20", true],
    ["n283740485", "2027-07-01", false],
    ["w4806832", "2027-02-01", false],
    ["w4806832", "2027-03-20", true],
    ["n1882174874", "2027-03-26", false],
    ["w177805091", "2027-03-26", true],
    ["w39388289", "2027-07-15", true],
    ["n403263015", "2027-01-15", true],
    ["r21151908", "2027-05-01", false],
    ["w212739946", "2027-08-02", false],
    ["w212739946", "2027-11-01", true],
    ["w34109971", "2027-05-10", true],
    ["w237143474", "2027-12-01", true],
  ])("%s on %s: closed %s", async (id, date, closed) => {
    expect(isClosedOn(await hoursOf(id), date)).toBe(closed);
    expect(isClosedOn(await hoursOf(id, "Mo-Su 10:00-15:00"), date)).toBe(
      closed,
    );
  });

  it("leave other places' own hours alone", async () => {
    expect(await hoursOf("n1", "Mo-Su 10:00-15:00")).toBe("Mo-Su 10:00-15:00");
    expect(await hoursOf("n1")).toBeUndefined();
  });
});
