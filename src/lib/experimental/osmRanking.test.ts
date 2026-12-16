import { describe, expect, it } from "vitest";

import type { OsmPlace } from "@/lib/experimental/osmGoogleFetch";
import {
  createOsmRanking,
  findChains,
  sightScore,
  withoutDuplicates,
} from "@/lib/experimental/osmRanking";

const CENTER = { lat: 35.69, lng: 139.69 };
const place = (id: string, over: Partial<OsmPlace> = {}): OsmPlace => ({
  id,
  ...CENTER,
  names: { name: id },
  kind: { tourism: "attraction" },
  tags: {},
  ...over,
});
const cafe = (
  id: string,
  name: string,
  tags: Record<string, string> = {},
  lat = CENTER.lat,
) => place(id, { names: { name }, kind: { amenity: "cafe" }, tags, lat });
const ids = (places: OsmPlace[]) => places.map((p) => p.id);

describe("sightScore", () => {
  it("grows with coverage, between 2 and 10", () => {
    expect(sightScore(undefined)).toBe(2);
    expect(sightScore({ sitelinks: 500, zhWiki: true })).toBe(10);
    expect(sightScore({ sitelinks: 10, zhWiki: true })).toBeGreaterThan(
      sightScore({ sitelinks: 10, zhWiki: false }),
    );
  });

  it("sets a famous temple well apart from a known museum", () => {
    const temple = sightScore({ sitelinks: 32, zhWiki: true });
    const museum = sightScore({ sitelinks: 23, zhWiki: true });
    expect(temple / museum).toBeGreaterThan(1.2);
  });
});

describe("ranking", () => {
  it("puts a famous sight far away before an unknown one next door", () => {
    const famous = place("famous", { lat: 35.78, tags: { wikidata: "Q1" } });
    const unknown = place("unknown");
    const { rank, ratingOf } = createOsmRanking(
      [unknown, famous],
      new Map([["Q1", { sitelinks: 71, zhWiki: true }]]),
    );
    expect(ids(rank([unknown, famous], CENTER))).toEqual(["famous", "unknown"]);
    expect(ratingOf(famous)).toBe(10);
  });

  it("keeps the better named of two entries for one sight", () => {
    const tags = { wikidata: "Q287165" };
    const hall = place("hall", { names: { name: "本殿" }, tags });
    const shrine = place("shrine", {
      lat: 35.68,
      names: { name: "明治神宮", "name:zh": "明治神宮" },
      tags,
    });
    const { rank } = createOsmRanking([hall, shrine], new Map());
    expect(ids(rank([hall, shrine], CENTER))).toEqual(["shrine"]);
  });

  it("offers one branch of a chain, after independent places", () => {
    const branches = [1, 2, 3, 4].map((i) =>
      cafe(`b${i}`, `Tully's ${i}`, { brand: "Tully's", website: "x" }),
    );
    const own = cafe("own", "喫茶店", { website: "x" });
    const all = [...branches, own];
    const { rank, ratingOf } = createOsmRanking(all, new Map());
    expect(ids(rank(all, CENTER))).toEqual(["own", "b1"]);
    expect(ratingOf(own)).toBeUndefined();
  });

  it("prefers a described place nearby over a bare or distant one", () => {
    const bare = cafe("bare", "A");
    const described = cafe("described", "B", {
      cuisine: "coffee_shop",
      opening_hours: "09:00-18:00",
    });
    const distant = cafe(
      "distant",
      "C",
      { cuisine: "coffee_shop", opening_hours: "09:00-18:00" },
      35.78,
    );
    const all = [bare, distant, described];
    expect(ids(createOsmRanking(all, new Map()).rank(all, CENTER))).toEqual([
      "described",
      "bare",
      "distant",
    ]);
  });
});

describe("findChains", () => {
  it("needs several branches", () => {
    expect(findChains([1, 2, 3].map((i) => cafe(`${i}`, "Same"))).size).toBe(0);
    expect(findChains([1, 2, 3, 4].map((i) => cafe(`${i}`, "Same"))).size).toBe(
      1,
    );
  });
});

describe("withoutDuplicates", () => {
  it("merges one sight mapped twice, but not a namesake across town", () => {
    const area = place("area", {
      names: { name: "경복궁" },
      tags: { wikidata: "Q1" },
    });
    const sameItem = place("item", {
      names: { name: "Palace" },
      tags: { wikidata: "Q1" },
    });
    const point = place("point", {
      names: { name: "경복궁" },
      lat: CENTER.lat + 0.002,
    });
    const namesake = place("namesake", {
      names: { name: "경복궁" },
      lat: CENTER.lat + 0.1,
    });
    expect(ids(withoutDuplicates([area, sameItem, point, namesake]))).toEqual([
      "area",
      "namesake",
    ]);
  });
});
