import { describe, expect, it } from "vitest";

import {
  sortForTranslation,
  translationTier,
  type PriorityInput,
} from "@/lib/osm/translationPriority";

const TOKYO = { lat: 35.69, lng: 139.7 };
const KYOTO = { lat: 35.0, lng: 135.76 };
const COUNTRYSIDE = { lat: 39.7, lng: 141.15 };

const task = (over: Partial<PriorityInput>): PriorityInput => ({
  group: "sight",
  sitelinks: 0,
  name: "すし",
  name_en: "",
  zh_hint: "",
  ...TOKYO,
  ...over,
});

describe("translationTier", () => {
  it("puts well-known places first, wherever they are", () => {
    expect(translationTier(task({ sitelinks: 3, ...COUNTRYSIDE }))).toBe(1);
  });

  it("puts the acceptance cities next, food after the rest", () => {
    expect(translationTier(task({ group: "lodging" }))).toBe(2);
    expect(translationTier(task({ group: "restaurant" }))).toBe(3);
  });

  it("puts other major cities, then everywhere else", () => {
    expect(translationTier(task({ ...KYOTO }))).toBe(4);
    expect(translationTier(task({ ...COUNTRYSIDE }))).toBe(5);
  });

  it("puts last an unreadable name that has an English one to show", () => {
    expect(translationTier(task({ name_en: "Sushi Bar" }))).toBe(6);
    // Readable as it is: the English name doesn't matter.
    expect(translationTier(task({ name: "浅草", name_en: "Asakusa" }))).toBe(2);
    expect(translationTier(task({ zh_hint: "壽司", name_en: "Sushi" }))).toBe(
      2,
    );
  });
});

describe("sortForTranslation", () => {
  it("orders by tier, then fame, then distance from the centre", () => {
    const sorted = sortForTranslation([
      task({ name: "far", ...COUNTRYSIDE }),
      task({ name: "edge", lat: 35.8, lng: 139.8 }),
      task({ name: "known", sitelinks: 1, ...COUNTRYSIDE }),
      task({ name: "centre", lat: 35.682, lng: 139.766 }),
    ]);
    expect(sorted.map((t) => [t.name, t.tier])).toEqual([
      ["known", 1],
      ["centre", 2],
      ["edge", 2],
      ["far", 5],
    ]);
  });
});
