import { describe, expect, it } from "vitest";

import {
  findHotSpringLodging,
  findNightMarkets,
} from "@/lib/domesticInterests";

import { findNightDistrict } from "@/lib/nightDistrictEvenings";

import { createOsmPlaceSource } from "./osmPlaceSource";
import type { PackagedPlace, PlaceFile } from "./placeFile";
import { descriptionInput } from "./placeDescriptions";
import { withDomesticTypes } from "./taiwanPlaceTypes";

const TAINAN = { lat: 22.9971, lng: 120.2127 };
const SIGHT = { tourism: "attraction" };
const MARKET = { amenity: "marketplace" };
const HOTEL = { tourism: "hotel" };

let lastId = 0;
const place = (
  name: string,
  categories: PackagedPlace["categories"],
  kind: PackagedPlace["kind"],
  extra: Partial<PackagedPlace> = {},
): PackagedPlace => ({
  id: `n${++lastId}`,
  name,
  ...TAINAN,
  categories,
  kind,
  ...extra,
});

const market = (name: string, extra: Partial<PackagedPlace> = {}) =>
  place(name, ["markets"], MARKET, extra);
const sight = (name: string, extra: Partial<PackagedPlace> = {}) =>
  place(name, ["sights"], SIGHT, extra);
const stay = (name: string, extra: Partial<PackagedPlace> = {}) =>
  place(name, ["lodging"], HOTEL, extra);

const added = (p: PackagedPlace) => withDomesticTypes("tw", p, []);

describe("withDomesticTypes", () => {
  it("knows a night market, a market or a sight, by its name", () => {
    expect(added(market("花園夜市"))).toEqual(["night_market"]);
    expect(added(sight("士林夜市"))).toEqual(["night_market"]);
  });

  it.each([
    sight("廟口夜市牌樓"),
    market("集集鎮觀光夜市入口"),
    market("花園夜市停車場"),
    market("大同夜市(已歇業)"),
    market("夜市區"),
    market("青草湖週三夜市"),
    place("夜市快餐", ["restaurants"], { amenity: "restaurant" }),
  ])("is not a night market: $name", (p) => {
    expect(added(p)).toEqual([]);
  });

  it("takes one named for a weekday when its hours say which", () => {
    const tags = { opening_hours: "Mo 17:00-22:00" };
    expect(added(market("星期一夜市", { tags }))).toEqual(["night_market"]);
  });

  it("knows an old street by its name, its Chinese one, or its id", () => {
    for (const p of [
      sight("九份老街"),
      sight("埔頭街(鹿港老街)"),
      sight("中正路", { zh: "淡水老街" }),
      sight("神農街", { id: "w159143986" }),
    ])
      expect(added(p)).toEqual(["old_street"]);
  });

  it.each([
    sight("老街溪河岸公園"),
    sight("神農街"),
    place("鶯歌老街陶館", ["shopping"], { shop: "mall" }),
    stay("九份老街"),
  ])("is not an old street: $name", (p) => {
    expect(added(p)).toEqual([]);
  });

  it("knows a hot-spring hotel, not a closed one or a front desk", () => {
    expect(added(stay("礁溪溫泉飯店"))).toEqual(["hot_spring_hotel"]);
    expect(added(stay("烏來湯館"))).toEqual(["hot_spring_hotel"]);
    expect(added(stay("東森海洋溫泉酒店(歇業)"))).toEqual([]);
    expect(added(stay("大路觀溫泉酒店接待處"))).toEqual([]);
    expect(added(sight("地獄谷溫泉"))).toEqual([]);
  });

  it("leaves every other country's types alone, and the main type first", () => {
    const p = stay("箱根湯本溫泉");
    expect(withDomesticTypes("jp", p, ["hotel"])).toEqual(["hotel"]);
    expect(withDomesticTypes("tw", p, ["hotel"])).toEqual([
      "hotel",
      "hot_spring_hotel",
    ]);
  });

  // Stored descriptions are keyed by this input: a new type would drop them.
  it("is not part of what a description is written from", () => {
    expect(descriptionInput(market("花園夜市")).kind).not.toContain(
      "night_market",
    );
  });
});

describe("searches of an OpenStreetMap trip", () => {
  const file: PlaceFile = {
    format: 1,
    country: "tw",
    version: "2026-12-31",
    extractTimestamp: "",
    attribution: "© OpenStreetMap contributors",
    places: [
      sight("花園夜市牌樓", { score: 9 }),
      market("大東夜市", { score: 7 }),
      market("花園夜市", { score: 8 }),
      stay("關子嶺溫泉山莊"),
      stay("台南飯店"),
    ],
    cities: [],
  };
  const names = (found: { name: string }[]) => found.map((p) => p.name);

  it("finds night markets, the best known first, and hot-spring hotels", async () => {
    const source = createOsmPlaceSource([file]);
    const markets = await findNightMarkets(TAINAN, source, 2, new Set());
    expect(names(markets)).toEqual(["花園夜市", "大東夜市"]);
    expect(names(await findHotSpringLodging(TAINAN, source))).toEqual([
      "關子嶺溫泉山莊",
    ]);
  });

  it("takes the nearer of two nobody knows, whatever names they have", async () => {
    const far = market("新庄子夜市", {
      lat: TAINAN.lat + 0.1,
      en: "Night Mkt",
    });
    const source = createOsmPlaceSource([
      { ...file, places: [far, market("後站夜市")] },
    ]);
    const markets = await findNightMarkets(TAINAN, source, 1, new Set());
    expect(names(markets)).toEqual(["後站夜市", "新庄子夜市"]);
  });

  it("has no second night market for the evening out", async () => {
    const source = createOsmPlaceSource([
      {
        ...file,
        places: [sight("文化路夜市", { night: true, score: 9 })],
      },
    ]);
    const evening = (noNightMarket: boolean) =>
      findNightDistrict(TAINAN, source, new Set(), noNightMarket);
    expect((await evening(false))?.name).toBe("文化路夜市");
    expect(await evening(true)).toBeUndefined();
  });

  it("finds none where there are none", async () => {
    const source = createOsmPlaceSource([{ ...file, places: [] }]);
    expect(await findNightMarkets(TAINAN, source, 2, new Set())).toEqual([]);
    expect(await findHotSpringLodging(TAINAN, source)).toEqual([]);
  });
});
