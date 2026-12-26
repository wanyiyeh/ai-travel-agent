import { describe, expect, it } from "vitest";

import { MAX_WANTED_PLACES, WANTED_PLACE_MAX_LENGTH } from "./inputLimits";
import { addPlaceNames } from "./wantedPlaceNames";

describe("addPlaceNames", () => {
  it("splits a pasted list and keeps names with spaces whole", () => {
    expect(
      addPlaceNames(["晴空塔"], "淺草寺、 teamLab Planets\n明治神宮，上野"),
    ).toEqual(["晴空塔", "淺草寺", "teamLab Planets", "明治神宮", "上野"]);
  });

  it("drops blanks and repeats", () => {
    expect(addPlaceNames(["晴空塔"], " 、晴空塔\n\n")).toEqual(["晴空塔"]);
  });

  it("stays within what the server accepts", () => {
    const many = Array.from({ length: 50 }, (_, i) => `p${i}`).join("、");
    expect(addPlaceNames([], many)).toHaveLength(MAX_WANTED_PLACES);
    expect(addPlaceNames([], "x".repeat(WANTED_PLACE_MAX_LENGTH + 1))).toEqual(
      [],
    );
  });
});
