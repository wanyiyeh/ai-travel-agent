import { describe, expect, it } from "vitest";

import { mayPlanUnasked } from "./arrivalPoints";
import {
  decodePlaceFile,
  encodePlaceFile,
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  type PackagedCity,
  type PackagedPlace,
} from "./placeFile";
import { sightScoresPrompt, sightShortlist } from "./sightScores";
import type { VisitorAccess } from "./visitorAccess";
import {
  accessCandidateOf,
  accessFromPlaces,
  accessReviewRows,
  accessTasksByCity,
  applyVisitorAccess,
} from "./visitorAccessList";

const LAT = 36.7;
const LNG = 139.5;

const place = (
  id: string,
  categories: PackagedPlace["categories"],
  extra: Partial<PackagedPlace> = {},
): PackagedPlace => ({
  id,
  name: id,
  lat: LAT,
  lng: LNG,
  categories,
  kind: {},
  tags: { wikidata: `Q${id.slice(1)}` },
  ...extra,
});
const town: PackagedCity = {
  id: "n900",
  place: "city",
  name: "日光市",
  lat: LAT,
  lng: LNG,
};
const near = { name: "日光", city: { lat: LAT, lng: LNG } };
const alsoNear = { name: "宇都宮", city: { lat: LAT - 0.2, lng: LNG } };

const yes: VisitorAccess = { access: "yes", closedMonths: [] };

describe("what Claude is asked about (#683)", () => {
  const ids = (places: PackagedPlace[]) =>
    [...accessTasksByCity(places, [alsoNear, near])].map(([city, tasks]) => [
      city,
      tasks.map((t) => t.place.id),
    ]);

  it("asks about a place once, under the nearest of the cities in reach", () => {
    expect(ids([place("n1", ["waterfalls"])])).toEqual([["日光", ["n1"]]]);
  });

  it("asks once about an item that is there twice, by its best named entry", () => {
    const same = { tags: { wikidata: "Q1" } };
    expect(
      ids([
        place("n1", ["lakes"], same),
        place("r2", ["lakes"], { ...same, en: "Lake" }),
      ]),
    ).toEqual([["日光", ["r2"]]]);
  });

  it("leaves out other risks, old sights, far places and ones without an item", () => {
    expect(
      ids([
        place("n1", ["beaches"]),
        place("n2", ["peaks", "capes"]),
        place("n3", ["sights", "waterfalls"]),
        place("n4", ["caves"], { lat: LAT + 2 }),
        place("n5", ["caves"], { tags: {} }),
      ]),
    ).toEqual([]);
  });

  it("says what the place is and where", () => {
    const winery = place("n1", ["breweries"], {
      name: "甲",
      en: "Ko",
      kind: { craft: "winery" },
    });
    expect(accessCandidateOf(winery, [town])).toEqual({
      names: ["甲", "Ko"],
      kind: "酒莊",
      area: "日光市附近",
    });
  });
});

describe("the answers in the place file (#683)", () => {
  const fall = place("n1", ["waterfalls"]);
  const answered = (answer?: VisitorAccess) =>
    applyVisitorAccess([fall], new Map(answer ? [["Q1", answer]] : []))[0];

  it("lets only a clear yes through", () => {
    expect(mayPlanUnasked(answered(yes))).toBe(true);
    expect(mayPlanUnasked(answered())).toBe(false);
    for (const access of ["no", "unsure"] as const)
      expect(mayPlanUnasked(answered({ access, closedMonths: [] }))).toBe(
        false,
      );
  });

  it("doesn't let a yes through without a position to arrive at", () => {
    const lake = place("r1", ["lakes"]);
    const [stuck, moved] = applyVisitorAccess(
      [lake, { ...lake, arrival: "n2" }],
      new Map([["Q1", yes]]),
    );
    expect(mayPlanUnasked(stuck)).toBe(false);
    expect(mayPlanUnasked(moved)).toBe(true);
  });

  it("never lets a peak through, whatever the answers hold", () => {
    const [peak] = applyVisitorAccess(
      [place("n1", ["peaks"])],
      new Map([["Q1", yes]]),
    );
    expect(peak.access).toBeUndefined();
    expect(mayPlanUnasked(peak)).toBe(false);
  });

  it("keeps them through the file, and gives them back for a lost cache", () => {
    const winter: VisitorAccess = { access: "yes", closedMonths: [1, 2, 12] };
    const places = [answered(winter), place("n2", ["sights"])];
    const read = decodePlaceFile(
      encodePlaceFile({
        format: PLACE_FILE_FORMAT,
        country: "jp",
        version: "2026-12-20",
        extractTimestamp: "2026-12-20T00:00:00Z",
        attribution: OSM_ATTRIBUTION,
        places,
        cities: [],
      }),
    ).places;
    expect(read).toEqual(places);
    expect([...accessFromPlaces(read)]).toEqual([
      ["Q1", { name: "n1", ...winter }],
    ]);
  });

  it("takes an answer out again when it is no longer kept", () => {
    expect(applyVisitorAccess([answered(yes)], new Map())).toEqual([fall]);
  });

  it("changes neither other places nor what the sight scores ask", () => {
    const sight = place("n3", ["sights", "waterfalls"], {
      kind: { tourism: "attraction" },
      sitelinks: 5,
      score: 8,
    });
    const before = [fall, sight];
    const after = applyVisitorAccess(
      before,
      new Map([
        ["Q1", yes],
        ["Q3", { access: "no", closedMonths: [] }],
      ]),
    );
    expect(after[1]).toBe(sight);
    const ask = (places: PackagedPlace[]) =>
      sightScoresPrompt("日光", sightShortlist(places, near.city));
    expect(ask(after)).toBe(ask(before));
  });
});

describe("the list to check (#683)", () => {
  it("puts places Wikivoyage lists without a yes first, and lets none through", () => {
    const places = applyVisitorAccess(
      [
        place("n1", ["waterfalls"]),
        place("n2", ["waterfalls"]),
        place("r3", ["lakes"]),
      ],
      new Map<string, VisitorAccess>([
        ["Q1", { access: "yes", closedMonths: [1, 12] }],
        ["Q2", { access: "unsure", closedMonths: [] }],
        ["Q3", { access: "no", closedMonths: [] }],
      ]),
    );
    const rows = accessReviewRows(
      accessTasksByCity(places, [near]),
      places,
      [town],
      [{ article: "Nikko", names: [], wikidata: "Q3" }],
    );
    expect(
      rows.map((r) => [
        r.id,
        r.mismatch,
        r.access,
        r.closedMonths,
        r.plannable,
      ]),
    ).toEqual([
      ["r3", "yes", "no", "", ""],
      ["n1", "", "yes", "1 12", "yes"],
      ["n2", "", "unsure", "", ""],
    ]);
    expect(rows[0]).toMatchObject({
      wikivoyage: "Nikko",
      map: "https://www.openstreetmap.org/relation/3",
    });
  });
});
