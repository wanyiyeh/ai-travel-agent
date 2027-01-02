import { describe, expect, it } from "vitest";

import { placeTypesOf } from "./placeTypes";

const restaurant = (name: string, kind: Record<string, string> = {}) => ({
  name,
  kind: { amenity: "restaurant", ...kind },
});

describe("placeTypesOf: convenience stores (#614)", () => {
  it.each([
    "7-11",
    "7-Eleven",
    "セブン-イレブン 広島家庭裁判所前店",
    "セブンイレブン　いすみ深堀店",
    "ファミリーマート",
    "ローソン サテライト 東海大学 GLOBAL AGORA店",
    "세븐일레븐 청담스타점",
    "emart24",
    "CU",
    "CU 명동역점",
  ])("%s is no restaurant, whatever its tag says", (name) => {
    expect(placeTypesOf(restaurant(name))).toEqual(["convenience_store"]);
  });

  it.each(["เซเว่น เฟลเวอรส์", "CU Goodday", "Cu-SuKe", "711 Kitchen"])(
    "%s only sounds like one",
    (name) => {
      expect(placeTypesOf(restaurant(name))).toEqual(["restaurant"]);
    },
  );

  it("keeps a real eatery also tagged or branded as one", () => {
    expect(placeTypesOf(restaurant("ราดหน้า", { shop: "convenience" }))).toEqual(
      ["restaurant"],
    );
    expect(
      placeTypesOf({ ...restaurant("吉野家"), tags: { brand: "7 ELEVEN" } }),
    ).toEqual(["restaurant"]);
  });
});

describe("placeTypesOf: monuments (#615)", () => {
  const monument = (score?: number, tags?: Record<string, string>) => ({
    name: "Quan Âm",
    kind: { tourism: "artwork", historic: "monument" },
    ...(score !== undefined ? { score } : {}),
    ...(tags ? { tags } : {}),
  });

  it("makes a highly scored one a sight, Wikidata entry or not", () => {
    expect(placeTypesOf(monument(9))).toEqual([
      "monument",
      "historical_landmark",
      "tourist_attraction",
    ]);
  });

  it("leaves the rest out of the sights", () => {
    const plain = ["monument", "historical_landmark"];
    expect(placeTypesOf(monument())).toEqual(plain);
    expect(placeTypesOf(monument(5))).toEqual(plain);
    expect(placeTypesOf(monument(undefined, { wikidata: "Q1" }))).toEqual(
      plain,
    );
  });
});

// 徐尼格觀景台 is tagged as its rack railway's upper station.
describe("placeTypesOf: stations that are sights (#779)", () => {
  const station = (score?: number, kind: Record<string, string> = {}) => ({
    name: "Schynige Platte",
    kind: { railway: "station", ...kind },
    ...(score !== undefined ? { score } : {}),
  });

  it("makes a highly scored attraction a sight, not a station", () => {
    expect(placeTypesOf(station(8, { tourism: "attraction" }))).toEqual([
      "tourist_attraction",
    ]);
  });

  it("keeps every other station one", () => {
    for (const place of [
      station(7, { tourism: "attraction" }),
      station(undefined, { tourism: "attraction" }),
      station(10),
    ])
      expect(placeTypesOf(place)).toContain("train_station");
  });
});

describe("placeTypesOf: archaeological sites (#738)", () => {
  const site = (score?: number, kind: Record<string, string> = {}) => ({
    name: "Scavi archeologici di Ercolano",
    kind: { historic: "archaeological_site", ...kind },
    tags: { wikidata: "Q178813" },
    ...(score !== undefined ? { score } : {}),
  });

  it("makes a highly scored one a sight", () => {
    expect(placeTypesOf(site(9))).toEqual([
      "historical_landmark",
      "tourist_attraction",
    ]);
  });

  it("leaves the rest out of the sights", () => {
    expect(placeTypesOf(site())).toEqual(["historical_landmark"]);
    expect(placeTypesOf(site(5))).toEqual(["historical_landmark"]);
  });

  it("changes nothing for one that other tags describe", () => {
    expect(placeTypesOf(site(9, { tourism: "attraction" }))).toEqual([
      "tourist_attraction",
    ]);
  });
});

describe("placeTypesOf: galleries (#744)", () => {
  const gallery = (score?: number, tags?: Record<string, string>) => ({
    name: "National Gallery",
    kind: { tourism: "gallery" },
    tags: tags ?? { wikidata: "Q180788" },
    ...(score !== undefined ? { score } : {}),
  });

  it("makes a highly scored one a sight", () => {
    expect(placeTypesOf(gallery(6))).toEqual([
      "art_gallery",
      "tourist_attraction",
    ]);
  });

  it("leaves the rest out of the sights", () => {
    expect(placeTypesOf(gallery())).toEqual(["art_gallery"]);
    expect(placeTypesOf(gallery(5))).toEqual(["art_gallery"]);
    expect(placeTypesOf(gallery(9, {}))).toEqual(["art_gallery"]);
  });
});
