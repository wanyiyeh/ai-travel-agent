import { describe, expect, it } from "vitest";

import type { PackagedPlace } from "@/lib/osm/placeFile";

import {
  chunkMatches,
  knowledgeQuestionSchema,
  placeMatches,
  placeQuerySchema,
} from "./evalSets";

describe("chunkMatches", () => {
  const chunk = {
    id: "Japan#3",
    article: "Japan",
    section: ["Buy", "Tipping"],
    text: "x",
  };

  it("matches a section path prefix of the same article", () => {
    expect(chunkMatches(chunk, { article: "Japan", section: ["Buy"] })).toBe(
      true,
    );
    expect(chunkMatches(chunk, { article: "Japan", section: [] })).toBe(true);
    expect(
      chunkMatches(chunk, { article: "Japan", section: ["Respect"] }),
    ).toBe(false);
    expect(chunkMatches(chunk, { article: "Tokyo", section: ["Buy"] })).toBe(
      false,
    );
  });
});

describe("placeMatches", () => {
  const ramen: PackagedPlace = {
    id: "n1",
    name: "一蘭",
    lat: 35,
    lng: 139,
    categories: ["restaurants"],
    kind: { amenity: "restaurant" },
    tags: { cuisine: "ramen;noodle", "diet:vegetarian": "no" },
  };

  it("needs every condition to hold", () => {
    expect(
      placeMatches(ramen, { categories: ["restaurants"], cuisine: ["ramen"] }),
    ).toBe(true);
    expect(placeMatches(ramen, { categories: ["cafes"] })).toBe(false);
    expect(
      placeMatches(ramen, { kind: { amenity: ["restaurant", "fast_food"] } }),
    ).toBe(true);
    expect(placeMatches(ramen, { cuisine: ["sushi"] })).toBe(false);
    expect(placeMatches(ramen, { diet: ["vegetarian"] })).toBe(false);
  });
});

describe("schemas", () => {
  it("defaults cities and refuses an empty match", () => {
    expect(
      knowledgeQuestionSchema.parse({
        id: "a",
        country: "jp",
        q: "q",
        relevant: [{ article: "Japan", section: ["Buy"] }],
      }).cities,
    ).toEqual([]);
    expect(() =>
      placeQuerySchema.parse({
        id: "a",
        country: "jp",
        city: "Tokyo",
        q: "q",
        relevant: [{}],
      }),
    ).toThrow();
  });
});
