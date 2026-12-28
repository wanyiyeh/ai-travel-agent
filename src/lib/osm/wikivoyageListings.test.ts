import { describe, expect, it } from "vitest";

import type { PackagedPlace } from "./placeFile";
import { listingOf, wikivoyageListings } from "./wikivoyageListings";

const page = `Some prose. {{geo|41.7|140.7}}
* {{see
| name=[[Kegon Falls|Kegon Waterfall]] | alt=華厳滝 ''Kegon-no-taki'', 97 m | url=
| lat=36.738 | long=139.502
| wikidata=Q1064547 | content=A {{convert|97|m}} fall | with a lift
}}
* {{Listing | type=see | name=Lake A | alt=甲湖 | lat=36.7 | long=139.5 | content=x}}
* {{do | name=Row on {{lang|ja|乙湖}} | alt= | lat= | long= | content=y}}
<!-- {{see | name=Hidden Falls | alt=隠滝 | lat=36.7 | long=139.5}} -->
* {{sleep | name=Hotel Lake A | alt=甲湖 | lat=36.7 | long=139.5}}`;

const place = (extra: Partial<PackagedPlace>): PackagedPlace => ({
  id: "n1",
  name: "x",
  lat: 36.7,
  lng: 139.5,
  categories: ["lakes"],
  kind: {},
  ...extra,
});

describe("Wikivoyage listings (#683)", () => {
  const listings = wikivoyageListings("Nikko", page);

  it("reads the things to visit, past nested templates and links", () => {
    expect(listings).toHaveLength(3);
    expect(listings[0]).toMatchObject({
      article: "Nikko",
      wikidata: "Q1064547",
      lat: 36.738,
      lng: 139.502,
    });
    expect(listings[0].names).toContain("kegonwaterfall");
  });

  it("finds a place by its item, or by its name nearby", () => {
    const byItem = place({ tags: { wikidata: "Q1064547" }, lat: 30 });
    expect(listingOf(byItem, listings)).toBe(listings[0]);
    // 華厳滝 folds to the same characters as 華厳瀧.
    expect(listingOf(place({ name: "華厳瀧" }), listings)).toBe(listings[0]);
    expect(listingOf(place({ name: "甲湖" }), listings)).toBe(listings[1]);
  });

  it("doesn't take a namesake far away, or one without a position", () => {
    expect(listingOf(place({ name: "甲湖", lat: 35 }), listings)).toBe(
      undefined,
    );
    expect(listingOf(place({ name: "乙湖" }), listings)).toBe(undefined);
    expect(listingOf(place({ name: "隠滝" }), listings)).toBe(undefined);
  });
});
