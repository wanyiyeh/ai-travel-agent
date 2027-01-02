import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  expectOnlyAsUserData,
  llmRequests,
  replyWith,
} from "@tests/contracts/llm";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import { createGooglePlaceSource } from "@/lib/googlePlaceSource";

// The key only shows up in request headers; fetch is faked in these tests.
const placeSource = createGooglePlaceSource("key");

const generateObject = vi.fn();
vi.mock("@/lib/llm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/llm")>()),
  generateObject: (req: unknown) => generateObject(req),
}));
const findUniqueMock = vi.fn();
const upsertMock = vi.fn();
vi.mock("@/lib/db", () => ({
  prisma: {
    seasonalHighlightCache: {
      findUnique: (...args: unknown[]) => findUniqueMock(...args),
      upsert: (...args: unknown[]) => upsertMock(...args),
    },
  },
}));
const textSearchMock = vi.fn();
vi.mock("@/lib/fetchCityRestaurants", () => ({
  searchTextCandidates: (...args: unknown[]) => textSearchMock(...args),
}));
const climateMock = vi.fn();
vi.mock("@/lib/climate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/climate")>()),
  getClimate: (...args: unknown[]) => climateMock(...args),
}));

const {
  findSeasonalDay,
  listSeasonalHighlights,
  nearbyHighlights,
  nightHighlightEvent,
  pickHighlightMatch,
  seasonalDayIndex,
} = await import("@/lib/seasonalHighlights");

const kyoto = { lat: 35.0116, lng: 135.7681 };
const place = (
  placeId: string,
  lat: number,
  lng: number,
  types: string[] = ["tourist_attraction"],
): PlaceCandidate => ({
  name: placeId,
  placeId,
  lat,
  lng,
  address: "",
  types,
});
const tofukuji = place("東福寺", 34.9767, 135.7738, [
  "buddhist_temple",
  "tourist_attraction",
]);
const arashiyama = place("嵐山", 35.0094, 135.6668);
const eikando = place("永觀堂", 35.0146, 135.7942);

const aiReturns = (json: unknown) =>
  generateObject.mockImplementationOnce(replyWith(json));
const fall = {
  label: "賞楓",
  highlights: [
    { name: "東福寺", note: "通常在 11 月中下旬最美" },
    { name: "嵐山", note: "通常在 11 月下旬最美" },
    { name: "永觀堂", night: true, note: "秋季夜間點燈" },
  ],
};

beforeEach(() => {
  generateObject.mockReset();
  findUniqueMock.mockReset();
  upsertMock.mockReset();
  textSearchMock.mockReset();
  climateMock.mockReset();
  findUniqueMock.mockResolvedValue(null);
});

describe("listSeasonalHighlights", () => {
  it("asks for places, not dated festivals, and caches the answer per city and month", async () => {
    aiReturns(fall);

    const list = await listSeasonalHighlights("京都", 11, "m");

    expect(list?.highlights.map((h) => h.name)).toEqual([
      "東福寺",
      "嵐山",
      "永觀堂",
    ]);
    expect(list?.highlights[0].night).toBe(false); // defaults filled in
    const prompt = llmRequests(generateObject)[0].system as string;
    expect(prompt).toContain("不列節慶或活動");
    expect(upsertMock.mock.calls[0][0].where).toEqual({ cacheKey: "京都|11" });
  });

  it("keeps the city, which the traveler can type, out of the system prompt", async () => {
    aiReturns(fall);
    await listSeasonalHighlights("測試市", 11, "m");
    expectOnlyAsUserData(llmRequests(generateObject)[0], "測試市");
  });

  it("caches an empty month too, and serves the cache without asking again", async () => {
    aiReturns({ label: "", highlights: [] });
    await listSeasonalHighlights("大阪", 2, "m");
    expect(upsertMock).toHaveBeenCalled();

    findUniqueMock.mockResolvedValue({ list: JSON.stringify(fall) });
    expect((await listSeasonalHighlights("京都", 11, "m"))?.label).toBe("賞楓");
    expect(generateObject).toHaveBeenCalledTimes(1);
  });

  it("keeps at most 4", async () => {
    aiReturns({
      label: "賞櫻",
      highlights: Array.from({ length: 6 }, (_, i) => ({ name: `p${i}` })),
    });
    expect(
      (await listSeasonalHighlights("東京", 4, "m"))?.highlights,
    ).toHaveLength(4);
  });

  it("doesn't cache a failed call", async () => {
    generateObject.mockRejectedValueOnce(new Error("timeout"));
    expect(await listSeasonalHighlights("京都", 11, "m")).toBeUndefined();
    expect(upsertMock).not.toHaveBeenCalled();
  });
});

describe("pickHighlightMatch", () => {
  it("skips a hotel or restaurant named after the place, one far away, and one already used", () => {
    const hotel = place("嵐山 Hotel", 35.01, 135.67, ["lodging", "hotel"]);
    const elsewhere = place("嵐山 (北海道)", 43.0, 141.3);
    expect(
      pickHighlightMatch([hotel, elsewhere, arashiyama], kyoto, new Set())
        ?.placeId,
    ).toBe("嵐山");
    expect(
      pickHighlightMatch([arashiyama], kyoto, new Set(["嵐山"])),
    ).toBeUndefined();
  });

  it("skips an area named like the place", () => {
    // 「箕面公園」 came back as Minookoen, the 箕面 neighbourhood, not the park
    const osaka = { lat: 34.6952, lng: 135.5012 };
    const neighbourhood = place("Minookoen", 34.84, 135.47, [
      "sublocality_level_2",
      "sublocality",
      "political",
    ]);
    const park = place("明治の森箕面国定公園", 34.85, 135.47, [
      "national_park",
      "park",
      "tourist_attraction",
    ]);
    expect(
      pickHighlightMatch([neighbourhood], osaka, new Set()),
    ).toBeUndefined();
    expect(
      pickHighlightMatch([neighbourhood, park], osaka, new Set())?.placeId,
    ).toBe("明治の森箕面国定公園");
  });
});

describe("findSeasonalDay", () => {
  const byName: Record<string, PlaceCandidate> = {
    東福寺: tofukuji,
    嵐山: arashiyama,
    永觀堂: eikando,
  };

  it("confirms each listed place with Text Search, and keeps the ones near each other", async () => {
    aiReturns(fall);
    textSearchMock.mockImplementation(async (name: string) => [byName[name]]);

    const day = await findSeasonalDay(
      "京都",
      kyoto,
      placeSource,
      "2026-11-20",
      "m",
      new Set(),
    );

    expect(day?.label).toBe("賞楓");
    // 嵐山 is ~9km west of the other two
    expect(day?.highlights.map((h) => [h.place.placeId, h.night])).toEqual([
      ["東福寺", false],
      ["永觀堂", true],
    ]);
    expect(textSearchMock.mock.calls[0].slice(0, 4)).toEqual([
      "東福寺",
      kyoto,
      placeSource,
      30000,
    ]);
  });

  it("keeps one place for the evening and sends the rest by day", async () => {
    aiReturns({
      label: "賞櫻",
      highlights: ["東福寺", "嵐山", "永觀堂"].map((name) => ({
        name,
        night: true,
      })),
    });
    textSearchMock.mockImplementation(async (name: string) => [byName[name]]);

    const day = await findSeasonalDay(
      "京都",
      kyoto,
      placeSource,
      "2027-04-01",
      "m",
      new Set(),
    );

    expect(day?.highlights.map((h) => h.night)).toEqual([true, false]);
  });

  it("isn't a day's theme with fewer than 2 places found", async () => {
    aiReturns(fall);
    textSearchMock.mockImplementation(async (name: string) =>
      name === "東福寺" ? [tofukuji] : [],
    );

    expect(
      await findSeasonalDay(
        "京都",
        kyoto,
        placeSource,
        "2026-11-20",
        "m",
        new Set(),
      ),
    ).toBeUndefined();
  });

  it("leaves stations out of an OSM search, and a Google one as it was (#780)", async () => {
    for (const name of ["osm", "google"] as const) {
      textSearchMock.mockReset();
      textSearchMock.mockImplementation(async (n: string) => [byName[n]]);
      aiReturns(fall);
      await findSeasonalDay(
        "京都",
        kyoto,
        { ...placeSource, name },
        "2026-11-20",
        "m",
        new Set(),
      );
      expect(textSearchMock.mock.calls[0][5]).toEqual(
        name === "osm" ? { sightsOnly: true } : {},
      );
    }
  });

  it("drops a place closed that month, when the source knows (#686)", async () => {
    aiReturns(fall);
    textSearchMock.mockImplementation(async (name: string) => [byName[name]]);
    const osm = {
      ...placeSource,
      name: "osm" as const,
      accessOf: (id: string) => (id === "東福寺" ? { closedMonths: [11] } : {}),
    };

    const day = await findSeasonalDay(
      "京都",
      kyoto,
      osm,
      "2026-11-20",
      "m",
      new Set(),
    );

    expect(day?.highlights.map((h) => h.place.placeId)).not.toContain("東福寺");
  });

  it("drops a place whose opening hours say it is closed that day (#735)", async () => {
    aiReturns(fall);
    textSearchMock.mockImplementation(async (name: string) => [
      name === "東福寺"
        ? { ...byName[name], openingHours: "Mo-Su 09:00-17:00; Nov 20 off" }
        : byName[name],
    ]);
    const osm = {
      ...placeSource,
      name: "osm" as const,
      accessOf: () => ({}),
    };

    const day = await findSeasonalDay(
      "京都",
      kyoto,
      osm,
      "2026-11-20",
      "m",
      new Set(),
    );

    expect(day?.highlights.length).toBeGreaterThan(0);
    expect(day?.highlights.map((h) => h.place.placeId)).not.toContain("東福寺");
  });

  it("drops a snow sight without last year's snow", async () => {
    aiReturns({
      label: "雪景",
      highlights: [
        { name: "東福寺", needsSnow: true },
        { name: "嵐山" },
        { name: "永觀堂" },
      ],
    });
    textSearchMock.mockImplementation(async (name: string) => [byName[name]]);
    climateMock.mockResolvedValue({ avgMaxTempC: 9, avgSnowDepthM: 0 });

    const day = await findSeasonalDay(
      "京都",
      kyoto,
      placeSource,
      "2027-01-10",
      "m",
      new Set(),
    );

    // 嵐山 and 永觀堂 are ~11km apart, so the first listed keeps the day
    expect(day?.highlights.map((h) => h.place.placeId)).toEqual(["嵐山"]);
    expect(textSearchMock).toHaveBeenCalledTimes(2);
  });

  it("titles the day 季節限定 when the model gave no label", async () => {
    aiReturns({ ...fall, label: " " });
    textSearchMock.mockImplementation(async (name: string) => [byName[name]]);

    expect(
      (
        await findSeasonalDay(
          "京都",
          kyoto,
          placeSource,
          "2026-11-20",
          "m",
          new Set(),
        )
      )?.label,
    ).toBe("季節限定");
  });
});

describe("nightHighlightEvent", () => {
  it("blocks the evening for an illumination, with its note", () => {
    const event = nightHighlightEvent({
      place: eikando,
      night: true,
      note: "秋季夜間點燈",
    });
    expect(event.block).toEqual({
      startMinute: 18 * 60 + 30,
      endMinute: 20 * 60,
    });
    expect(event.stop?.description).toBe("秋季夜間點燈");
  });
});

describe("seasonalDayIndex", () => {
  it("takes a day free of fixed events and the day trip, the arrival day last", () => {
    expect(seasonalDayIndex([0, 0, 0], 1)).toBe(2);
    expect(seasonalDayIndex([0, 1, 0], undefined)).toBe(2);
    expect(seasonalDayIndex([0, 1], undefined)).toBe(0);
    expect(seasonalDayIndex([1, 1], undefined)).toBeUndefined();
  });

  it("skips every taken day, for a second themed day", () => {
    expect(seasonalDayIndex([0, 0, 0, 0], [1, 2])).toBe(3);
    expect(seasonalDayIndex([0, 0, 0], [1, 2])).toBe(0);
  });
});

describe("nearbyHighlights", () => {
  const at = (name: string, lat: number, lng: number) => ({
    name,
    place: { lat, lng },
  });
  const names = (list: { name: string }[]) => list.map((h) => h.name);

  it("keeps the most places within 5km of each other", () => {
    // 東京's November list: 18km from 井之頭 to 上野, all on one day
    const tokyo = [
      at("上野恩賜公園", 35.7156, 139.7745),
      at("新宿御苑", 35.6852, 139.7101),
      at("明治神宮外苑", 35.6788, 139.7186),
      at("井之頭恩賜公園", 35.6997, 139.5732),
    ];
    expect(names(nearbyHighlights(tokyo))).toEqual([
      "新宿御苑",
      "明治神宮外苑",
    ]);
  });

  it("keeps the first alone when no two are close", () => {
    // 大阪's October list, 18.8km apart: 箕面 has the day
    const osaka = [
      at("箕面公園", 34.8536, 135.4716),
      at("大阪城公園", 34.6873, 135.5262),
    ];
    expect(names(nearbyHighlights(osaka))).toEqual(["箕面公園"]);
  });

  it("prefers the group with the earlier places when two are as big", () => {
    const list = [
      at("a", 0, 0),
      at("far", 0, 0.5),
      at("b", 0, 0.01),
      at("c", 0, 0.51),
    ];
    expect(names(nearbyHighlights(list))).toEqual(["a", "b"]);
  });

  it("keeps a whole list that's close together", () => {
    // 鎌倉's November list, 3.4km end to end
    const kamakura = [
      at("長谷寺", 35.3125, 139.5332),
      at("鶴岡八幡宮", 35.3259, 139.5564),
      at("報國寺", 35.3195, 139.5715),
      at("源氏山公園", 35.3236, 139.5413),
    ];
    expect(nearbyHighlights(kamakura)).toHaveLength(4);
  });
});
