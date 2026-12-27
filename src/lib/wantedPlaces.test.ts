import { describe, expect, it, vi } from "vitest";
import { KYOTO, TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { createOsmPlaceSource } from "@/lib/osm/osmPlaceSource";
import type { PackagedPlace } from "@/lib/osm/placeFile";
import { MAX_WANTED_PLACES, WANTED_PLACE_MAX_LENGTH } from "@/lib/inputLimits";
import { TripPreferencesSchema } from "@/lib/schemas";

vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async (name: string) =>
    ({ 東京: TOKYO, 京都: KYOTO })[name] ?? null,
}));

const { matchWantedPlaces, WANTED_PLACE_MAX_KM } =
  await import("@/lib/wantedPlaces");

const KM_PER_DEGREE_LAT = 111.2;
const at = (center: { lat: number; lng: number }, km: number) => ({
  lat: center.lat + km / KM_PER_DEGREE_LAT,
  lng: center.lng,
});
const sight = (
  id: string,
  name: string,
  where: { lat: number; lng: number },
  more: Partial<PackagedPlace> = {},
): PackagedPlace => ({
  id,
  name,
  ...where,
  categories: ["sights"],
  kind: { tourism: "attraction" },
  ...more,
});
const restaurant = (
  id: string,
  name: string,
  where: { lat: number; lng: number },
): PackagedPlace => ({
  id,
  name,
  ...where,
  categories: ["restaurants"],
  kind: { amenity: "restaurant" },
});

const file = syntheticJapanFile();
const source = createOsmPlaceSource([
  {
    ...file,
    places: [
      ...file.places,
      // Kyoto's is the famous one; Tokyo's is nearer its city's center.
      sight("w9001", "清水寺", at(KYOTO, 3), { sitelinks: 60 }),
      sight("w9002", "清水寺", at(TOKYO, 1)),
      sight("w9003", "浅草寺", at(TOKYO, 5), {
        zh: "淺草寺",
        en: "Senso-ji Temple",
        sitelinks: 50,
      }),
      sight("w9004", "北野天満宮", at(KYOTO, 4)),
      // More famous than the plain 八坂塔, but only contains its name.
      sight("w9005", "八坂塔", at(KYOTO, 2)),
      sight("w9006", "八坂塔展望台", at(TOKYO, 2), { sitelinks: 60 }),
      sight("w9007", "Old Bridge", at(TOKYO, 2)),
      sight("w9008", "近郊名所", at(TOKYO, WANTED_PLACE_MAX_KM - 2)),
      sight("w9009", "遠方名所", at(TOKYO, WANTED_PLACE_MAX_KM + 5)),
      restaurant("n9010", "名物食堂", at(TOKYO, 1)),
      // A sight's name that a restaurant took too.
      restaurant("n9011", "北野天満宮", at(KYOTO, 1)),
      // Something in the park goes by the park's name without the city.
      sight("n9012", "夢幻樂園", at(TOKYO, 10)),
      sight("w9013", "東京夢幻樂園", at(TOKYO, 10), { sitelinks: 40 }),
      // The other way around: the one with the city is the lesser known.
      sight("w9014", "中央塔", at(TOKYO, 3), { sitelinks: 40 }),
      sight("w9015", "東京中央塔", at(TOKYO, 3)),
      // Only a restaurant goes by the city and the name.
      restaurant("n9016", "東京星空之丘", at(TOKYO, 1)),
      // The station by the tower goes by the city and the name.
      {
        id: "n9018",
        name: "東京展望塔",
        ...at(TOKYO, 6),
        categories: ["stations"],
        kind: { railway: "station" },
        sitelinks: 12,
      },
      sight("w9019", "東京展望塔（電波塔）", at(TOKYO, 6), { sitelinks: 70 }),
      sight("w9017", "星空之丘展望台", at(TOKYO, 2)),
      // A far shop labeled with a person's name, and a restaurant near by.
      sight("n9020", "Studio Shop", at(KYOTO, 5), { zh: "某導演" }),
      restaurant("n9021", "月見食堂", at(TOKYO, 1)),
    ],
  },
]);
const match = (names: string[], cities = ["東京", "京都"]) =>
  matchWantedPlaces(names, cities, source);

describe("matchWantedPlaces", () => {
  it("finds each place, by any of its names, with the city it's nearest to", async () => {
    const { found, missed } = await match(["Senso-ji Temple", "近郊名所"]);
    expect(missed).toEqual([]);
    expect(found).toEqual([
      {
        name: "Senso-ji Temple",
        place: expect.objectContaining({
          placeId: "osm:w9003",
          name: "淺草寺",
        }),
        cityName: "東京",
        km: expect.closeTo(5, 1),
      },
      expect.objectContaining({ name: "近郊名所", cityName: "東京" }),
    ]);
  });

  it("takes the best known of two cities' places with one name, not the nearest", async () => {
    const { found } = await match(["清水寺"]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      place: { placeId: "osm:w9001" },
      cityName: "京都",
    });
  });

  it("takes the one on the route when the better known isn't", async () => {
    const { found } = await match(["清水寺"], ["東京"]);
    expect(found[0].place.placeId).toBe("osm:w9002");
  });

  it("takes the exact name before a better known place that contains it", async () => {
    const { found } = await match(["八坂塔"]);
    expect(found[0].place.placeId).toBe("osm:w9005");
  });

  it("takes the best known when only the city's name sets them apart", async () => {
    const { found } = await match(["夢幻樂園", "中央塔"]);
    expect(found.map((f) => f.place.placeId)).toEqual([
      "osm:w9013",
      "osm:w9014",
    ]);
  });

  it("only puts the route's cities before the name", async () => {
    const { found } = await match(["夢幻樂園"], ["京都", "東京"]);
    expect(found[0].place.placeId).toBe("osm:w9013");
    expect((await match(["夢幻樂園"], ["京都"])).missed).toEqual([
      { name: "夢幻樂園", reason: "off_route" },
    ]);
  });

  it("doesn't take a station for the sight it's named after", async () => {
    const { found } = await match(["展望塔"]);
    expect(found[0].place.placeId).toBe("osm:w9019");
  });

  it("isn't stopped by a restaurant that goes by the city and the name", async () => {
    const { found, missed } = await match(["星空之丘"]);
    expect(missed).toEqual([]);
    expect(found[0].place.placeId).toBe("osm:w9017");
  });

  it("takes a place that contains the name when none goes by it", async () => {
    const { found } = await match(["八坂塔展望"]);
    expect(found[0].place.placeId).toBe("osm:w9006");
  });

  it("reads past a city's name before the place's", async () => {
    const { found } = await match(["京都 北野天満宮"]);
    expect(found[0].place.placeId).toBe("osm:w9004");
  });

  it("never takes a place for one word of its name", async () => {
    expect(await match(["Golden Bridge"])).toEqual({
      found: [],
      missed: [{ name: "Golden Bridge", reason: "not_found" }],
    });
  });

  it("counts a place once, however often and by whichever name it's given", async () => {
    const { found, missed } = await match([
      "浅草寺",
      " 浅草寺 ",
      "淺草寺",
      "Senso-ji Temple",
    ]);
    expect(found.map((f) => f.name)).toEqual(["浅草寺"]);
    expect(missed).toEqual([]);
  });

  it("says why each of the others wasn't taken, and still takes the rest", async () => {
    const { found, missed } = await match([
      "存在しない寺",
      "名物食堂",
      "遠方名所",
      "浅草寺",
    ]);
    expect(found.map((f) => f.name)).toEqual(["浅草寺"]);
    expect(missed).toEqual([
      { name: "存在しない寺", reason: "not_found" },
      { name: "名物食堂", reason: "not_a_sight" },
      { name: "遠方名所", reason: "off_route" },
    ]);
  });

  it("names what it found when that isn't what was typed", async () => {
    expect((await match(["某導演", "月見食"], ["東京"])).missed).toEqual([
      { name: "某導演", reason: "off_route", matched: "Studio Shop" },
      { name: "月見食", reason: "not_a_sight", matched: "月見食堂" },
    ]);
  });

  it("says a place in a city the route doesn't go to is off the route", async () => {
    expect((await match(["北野天満宮"], ["東京"])).missed).toEqual([
      { name: "北野天満宮", reason: "off_route" },
    ]);
  });

  it("passes over a city the place file doesn't have", async () => {
    const { found } = await match(["浅草寺"], ["どこか", "東京"]);
    expect(found[0].cityName).toBe("東京");
  });
});

describe("TripPreferencesSchema — 想去的地方", () => {
  const parse = (wantedPlaces: unknown) =>
    TripPreferencesSchema.safeParse({ wantedPlaces, leaveGaps: true });

  it("takes trimmed names and whether to leave the gaps empty", () => {
    expect(parse([" 清水寺 "]).data).toEqual({
      wantedPlaces: ["清水寺"],
      leaveGaps: true,
    });
  });

  it("refuses a blank name, one too long, and too many", () => {
    expect(parse(["  "]).success).toBe(false);
    expect(parse(["寺".repeat(WANTED_PLACE_MAX_LENGTH + 1)]).success).toBe(
      false,
    );
    expect(parse(Array(MAX_WANTED_PLACES).fill("寺")).success).toBe(true);
    expect(parse(Array(MAX_WANTED_PLACES + 1).fill("寺")).success).toBe(false);
  });
});
