import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  expectOnlyAsUserData,
  llmRequests,
  replyWith,
} from "@tests/contracts/llm";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import { createGooglePlaceSource } from "@/lib/googlePlaceSource";
import { claudeSightScore } from "@/lib/osm/ranking";
import { PARK_STAY_MINUTES } from "@/lib/parkStay";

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
    classicDayTripCache: {
      findUnique: (...args: unknown[]) => findUniqueMock(...args),
      upsert: (...args: unknown[]) => upsertMock(...args),
    },
  },
}));
const textSearchMock = vi.fn();
vi.mock("@/lib/fetchCityRestaurants", () => ({
  searchTextCandidates: (...args: unknown[]) => textSearchMock(...args),
}));
const cityCenterMock = vi.fn();
vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: (...args: unknown[]) => cityCenterMock(...args),
}));

const {
  byInterest,
  classicTripEvents,
  findClassicDayTrip,
  listClassicDayTrips,
  travelMinutes,
} = await import("@/lib/classicDayTrips");

const tokyo = { lat: 35.6812, lng: 139.7671 };
const towns: Record<string, { lat: number; lng: number }> = {
  鎌倉: { lat: 35.3192, lng: 139.5467 }, // ~45km straight-line, ~1 hour by train
  箱根: { lat: 35.2324, lng: 139.1069 }, // ~78km
  日光: { lat: 36.7199, lng: 139.6982 }, // ~116km
  横浜: { lat: 35.4437, lng: 139.638 }, // ~29km: not out of town
};
const sight = (
  placeId: string,
  at: { lat: number; lng: number },
): PlaceCandidate => ({
  name: placeId,
  placeId,
  lat: at.lat + 0.005,
  lng: at.lng,
  address: "",
  types: ["tourist_attraction"],
});

const aiReturns = (json: unknown) =>
  generateObject.mockImplementationOnce(replyWith(json));
const list = {
  trips: [
    { town: "横浜", sights: ["山下公園", "中華街"], interests: ["food"] },
    {
      town: "箱根",
      sights: ["箱根神社", "大涌谷", "蘆之湖"],
      interests: ["nature"],
    },
    {
      town: "日光",
      sights: ["日光東照宮", "華嚴瀑布"],
      interests: ["culture", "nature"],
    },
  ],
};

beforeEach(() => {
  generateObject.mockReset();
  findUniqueMock.mockReset();
  upsertMock.mockReset();
  textSearchMock.mockReset();
  cityCenterMock.mockReset();
  findUniqueMock.mockResolvedValue(null);
  cityCenterMock.mockImplementation(
    async (town: string) => towns[town] ?? null,
  );
  textSearchMock.mockImplementation(
    async (name: string, center: { lat: number; lng: number }) => [
      sight(name, center),
    ],
  );
});

describe("listClassicDayTrips", () => {
  it("asks for towns 1-2 hours out, and caches the answer per city", async () => {
    aiReturns(list);

    const result = await listClassicDayTrips("東京", "m");

    expect(result?.trips.map((t) => t.town)).toEqual(["横浜", "箱根", "日光"]);
    expect(llmRequests(generateObject)[0].system).toContain("40～150 km");
    expect(upsertMock.mock.calls[0][0].where).toEqual({ city: "東京" });
  });

  it("keeps the city, which the traveler can type, out of the system prompt", async () => {
    aiReturns(list);
    await listClassicDayTrips("測試市", "m");
    expectOnlyAsUserData(llmRequests(generateObject)[0], "測試市");
  });

  it("serves the cache without asking again, and doesn't cache a failure", async () => {
    findUniqueMock.mockResolvedValueOnce({ list: JSON.stringify(list) });
    expect((await listClassicDayTrips("東京", "m"))?.trips).toHaveLength(3);
    expect(generateObject).not.toHaveBeenCalled();

    generateObject.mockRejectedValueOnce(new Error("timeout"));
    expect(await listClassicDayTrips("大阪", "m")).toBeUndefined();
    expect(upsertMock).not.toHaveBeenCalled();
  });
});

describe("byInterest", () => {
  it("puts towns that suit the traveler first, otherwise keeps the most famous first", () => {
    expect(byInterest(list.trips, ["culture"]).map((t) => t.town)).toEqual([
      "日光",
      "横浜",
      "箱根",
    ]);
    expect(byInterest(list.trips, []).map((t) => t.town)).toEqual([
      "横浜",
      "箱根",
      "日光",
    ]);
  });
});

describe("findClassicDayTrip", () => {
  it("takes 鎌倉, under 50km as the crow flies but an hour by train", async () => {
    findUniqueMock.mockResolvedValue({
      list: JSON.stringify({
        trips: [
          { town: "鎌倉", sights: ["鶴岡八幡宮", "鎌倉大佛"], interests: [] },
        ],
      }),
    });

    expect(
      (await findClassicDayTrip("東京", tokyo, placeSource, [], "m", new Set()))
        ?.town,
    ).toBe("鎌倉");
  });

  it("skips a town too close to count as a day out, and confirms the sights of the next", async () => {
    findUniqueMock.mockResolvedValue({ list: JSON.stringify(list) });

    const trip = await findClassicDayTrip(
      "東京",
      tokyo,
      placeSource,
      [],
      "m",
      new Set(),
    );

    expect(trip?.town).toBe("箱根");
    expect(trip?.km).toBeGreaterThan(70);
    expect(trip?.sights.map((s) => s.placeId)).toEqual([
      "箱根神社",
      "大涌谷",
      "蘆之湖",
    ]);
    expect(textSearchMock.mock.calls[0].slice(0, 4)).toEqual([
      "箱根神社",
      towns["箱根"],
      placeSource,
      15000,
    ]);
  });

  it("skips a town the route already stays in", async () => {
    findUniqueMock.mockResolvedValue({ list: JSON.stringify(list) });

    const trip = await findClassicDayTrip(
      "東京",
      tokyo,
      placeSource,
      [],
      "m",
      new Set(),
      async (town) => town !== towns["箱根"],
    );

    expect(trip?.town).toBe("日光");
  });

  it("needs at least 2 sights found, each in season", async () => {
    findUniqueMock.mockResolvedValue({
      list: JSON.stringify({ trips: [list.trips[1]] }),
    });

    const trip = await findClassicDayTrip(
      "東京",
      tokyo,
      placeSource,
      [],
      "m",
      new Set(),
      undefined,
      async (p) => p.placeId === "箱根神社",
    );

    expect(trip).toBeUndefined();
  });

  describe("with one sight found in each town (#655)", () => {
    const hanoi = { lat: 21.02833, lng: 105.85404 };
    const vietnam: typeof towns = {
      寧平: { lat: 20.25725, lng: 105.97189 }, // ~86km
      下龍灣: { lat: 20.95626, lng: 107.07632 }, // ~127km
    };
    const fromHanoi = {
      trips: [
        { town: "寧平", sights: ["長安名勝區", "華蘆古都"], interests: [] },
        { town: "下龍灣", sights: ["下龍灣", "天宮洞"], interests: [] },
      ],
    };
    const findWithFame = (fame: Record<string, number | undefined>) => {
      findUniqueMock.mockResolvedValue({ list: JSON.stringify(fromHanoi) });
      cityCenterMock.mockImplementation(
        async (town: string) => vietnam[town] ?? null,
      );
      textSearchMock.mockImplementation(
        async (name: string, center: { lat: number; lng: number }) =>
          name in fame ? [{ ...sight(name, center), fame: fame[name] }] : [],
      );
      return findClassicDayTrip("河內", hanoi, placeSource, [], "m", new Set());
    };

    it("takes a world-famous one alone", async () => {
      const trip = await findWithFame({
        長安名勝區: claudeSightScore(9),
        下龍灣: claudeSightScore(10),
      });
      expect(trip?.town).toBe("下龍灣");
      expect(trip?.sights.map((s) => s.name)).toEqual(["下龍灣"]);
    });

    it("prefers a town with 2, even listed later", async () => {
      const trip = await findWithFame({
        長安名勝區: claudeSightScore(10),
        下龍灣: undefined,
        天宮洞: undefined,
      });
      expect(trip?.town).toBe("下龍灣");
      expect(trip?.sights).toHaveLength(2);
    });

    it("takes none that is less famous, or whose fame isn't known (Google)", async () => {
      expect(
        await findWithFame({ 長安名勝區: claudeSightScore(9) }),
      ).toBeUndefined();
      expect(await findWithFame({ 下龍灣: undefined })).toBeUndefined();
    });
  });

  describe("when the model's names aren't the place file's (#722)", () => {
    const hanoi = { lat: 21.02833, lng: 105.85404 };
    const vietnam: typeof towns = {
      下龍灣: { lat: 20.95626, lng: 107.07632 }, // ~127km
      寧平: { lat: 20.25725, lng: 105.97189 }, // ~86km
    };
    const top = ["舞洞", "三谷碧洞", "長安生態旅遊區"].map((n) =>
      sight(n, vietnam["寧平"]),
    );
    const topSightsOf = vi.fn(async (town: { lat: number }) =>
      town.lat === vietnam["寧平"].lat ? top : undefined,
    );
    /** The list Claude really gave; `fame` has the names that are found. */
    const findFrom = (
      fame: Record<string, number>,
      { interests = [] as string[], staysIn = "" } = {},
    ) => {
      findUniqueMock.mockResolvedValue({
        list: JSON.stringify({
          trips: [
            {
              town: "下龍灣",
              sights: ["下龍灣", "天宮洞", "統景島"],
              interests: ["nature", "water"],
            },
            {
              town: "寧平",
              sights: ["寧平 Tam Cốc", "香花寺", "Hang Mua"],
              interests: ["nature", "culture", "water"],
            },
          ],
        }),
      });
      cityCenterMock.mockImplementation(
        async (town: string) => vietnam[town] ?? null,
      );
      textSearchMock.mockImplementation(
        async (name: string, center: { lat: number; lng: number }) =>
          name in fame ? [{ ...sight(name, center), fame: fame[name] }] : [],
      );
      return findClassicDayTrip(
        "河內",
        hanoi,
        placeSource,
        interests,
        "m",
        new Set(),
        async (town) => town.lat !== vietnam[staysIn]?.lat,
        undefined,
        topSightsOf,
      );
    };
    const found = {
      下龍灣: claudeSightScore(10),
      "寧平 Tam Cốc": claudeSightScore(8),
    };

    it("goes to the town's top sights when the route stays in 下龍灣", async () => {
      const trip = await findFrom(found, { staysIn: "下龍灣" });
      expect(trip?.town).toBe("寧平");
      expect(trip?.sights).toEqual(top);
    });

    it("keeps the list's order between a lone top sight and top sights", async () => {
      expect((await findFrom(found))?.sights.map((s) => s.name)).toEqual([
        "下龍灣",
      ]);
      const culture = await findFrom(found, { interests: ["culture"] });
      expect(culture?.town).toBe("寧平");
    });

    it("doesn't go to 寧平 when the route stays there", async () => {
      const trip = await findFrom(found, { staysIn: "寧平" });
      expect(trip?.town).toBe("下龍灣");
    });

    it("prefers a town with 2 of its names found, even listed later", async () => {
      const trip = await findFrom({ "寧平 Tam Cốc": 7, "Hang Mua": 7 });
      expect(trip?.sights.map((s) => s.name)).toEqual([
        "寧平 Tam Cốc",
        "Hang Mua",
      ]);
    });
  });

  it("skips a town a long way round a bay, on an OpenStreetMap trip only (#726)", async () => {
    const thailand: typeof towns = {
      甲米: { lat: 8.063, lng: 98.916 }, // ~61km, some 165km by road
      考拉: { lat: 8.64, lng: 98.25 }, // ~85km, on the same shore
    };
    findUniqueMock.mockResolvedValue({
      list: JSON.stringify({
        trips: Object.keys(thailand).map((town) => ({
          town,
          sights: [`${town} 1`, `${town} 2`],
          interests: [],
        })),
      }),
    });
    cityCenterMock.mockImplementation(async (town: string) => thailand[town]);
    textSearchMock.mockImplementation(
      async (name: string, center: { lat: number; lng: number }) => [
        sight(name, center),
      ],
    );
    const townFrom = async (source: typeof placeSource) =>
      (
        await findClassicDayTrip(
          "普吉",
          { lat: 7.884, lng: 98.391 },
          source,
          [],
          "m",
          new Set(),
        )
      )?.town;
    expect(await townFrom({ ...placeSource, name: "osm" })).toBe("考拉");
    expect(await townFrom(placeSource)).toBe("甲米");
  });

  // Story: a day out of 台東 never needs a boat or a flight (#787).
  it("skips an island off Taiwan, on an OpenStreetMap trip only", async () => {
    const taiwan: typeof towns = {
      蘭嶼: { lat: 22.0446, lng: 121.5482 }, // ~94km, by boat or plane
      三仙台: { lat: 23.1235, lng: 121.4125 }, // ~47km up the coast
    };
    findUniqueMock.mockResolvedValue({
      list: JSON.stringify({
        trips: Object.keys(taiwan).map((town) => ({
          town,
          sights: [`${town} 1`, `${town} 2`],
          interests: [],
        })),
      }),
    });
    cityCenterMock.mockImplementation(async (town: string) => taiwan[town]);
    textSearchMock.mockImplementation(
      async (name: string, center: { lat: number; lng: number }) => [
        sight(name, center),
      ],
    );
    const townFrom = async (source: typeof placeSource) =>
      (
        await findClassicDayTrip(
          "台東",
          { lat: 22.7934, lng: 121.1233 },
          source,
          [],
          "m",
          new Set(),
        )
      )?.town;
    expect(await townFrom({ ...placeSource, name: "osm" })).toBe("三仙台");
    expect(await townFrom(placeSource)).toBe("蘭嶼");
  });

  it("doesn't take a sight found far from the town", async () => {
    findUniqueMock.mockResolvedValue({
      list: JSON.stringify({ trips: [list.trips[2]] }),
    });
    textSearchMock.mockImplementation(async (name: string) => [
      sight(name, name === "華嚴瀑布" ? tokyo : towns["日光"]),
    ]);

    expect(
      await findClassicDayTrip("東京", tokyo, placeSource, [], "m", new Set()),
    ).toBeUndefined();
  });
});

describe("classicTripEvents", () => {
  const hakone = {
    town: "箱根",
    km: 78,
    sights: ["箱根神社", "大涌谷", "蘆之湖"].map((n) =>
      sight(n, towns["箱根"]),
    ),
  };

  it("fills the day with back-to-back blocks, so the city gets no stops", () => {
    const events = classicTripEvents(hakone, "東京", 9 * 60, 18 * 60, "rail");

    expect(events[0].block.startMinute).toBe(9 * 60);
    expect(events.at(-1)!.block.endMinute).toBe(18 * 60);
    for (let i = 1; i < events.length; i++)
      expect(events[i].block.startMinute).toBe(events[i - 1].block.endMinute);
  });

  it("says how to get there and back", () => {
    const events = classicTripEvents(hakone, "東京", 9 * 60, 18 * 60, "rail");

    expect(events[0].stop?.description).toContain(
      "從東京搭火車約 1.5 小時到箱根",
    );
    expect(events.at(-1)!.stop?.description).toContain("傍晚搭火車回東京");
    expect(
      classicTripEvents(hakone, "東京", 9 * 60, 18 * 60, "drive")[0].stop
        ?.description,
    ).toContain("開車");
    // #310: no trains in Iceland
    const bus = classicTripEvents(
      { ...hakone, town: "古佛斯" },
      "雷克雅維克",
      9 * 60,
      18 * 60,
      "bus",
    );
    expect(bus[0].stop?.description).toContain("從雷克雅維克搭巴士約");
    expect(bus.at(-1)!.stop?.description).toContain("傍晚搭巴士回雷克雅維克");
    expect(bus.map((e) => e.stop?.description).join()).not.toContain("火車");
  });

  it("gives a town's only sight the day between the rides, both ways said", () => {
    const [event, ...rest] = classicTripEvents(
      { town: "下龍灣", km: 127, sights: [hakone.sights[0]] },
      "河內",
      9 * 60,
      18 * 60,
      "bus",
    );

    expect(rest).toEqual([]);
    expect(event.block).toEqual({ startMinute: 9 * 60, endMinute: 18 * 60 });
    expect(event.stop?.duration_minutes).toBe(9 * 60 - 2 * 127);
    expect(event.stop?.description).toContain("從河內搭巴士約 2 小時到下龍灣");
    expect(event.stop?.description).toContain("傍晚搭巴士回河內");
  });

  it("drops a sight that doesn't fit after a long ride out, keeping two", () => {
    const nikko = { ...hakone, town: "日光", km: 140 };
    expect(
      classicTripEvents(nikko, "東京", 9 * 60, 18 * 60, "rail"),
    ).toHaveLength(2);
  });

  it("puts a ride's worth of time before the first sight", () => {
    expect(travelMinutes(30)).toBe(45);
    expect(travelMinutes(78)).toBe(78);
    expect(travelMinutes(200)).toBe(150);
    expect(travelMinutes(61, true)).toBe(150);
    expect(
      classicTripEvents(hakone, "東京", 9 * 60, 18 * 60, "rail")[0].stop
        ?.time_of_day,
    ).toBe("morning");
  });

  describe("with a well-known theme park (#715)", () => {
    const sasebo = { lat: 33.0895, lng: 129.7907 };
    const at = (
      name: string,
      km: number,
      more: Partial<PlaceCandidate> = {},
    ) => ({
      ...sight(name, sasebo),
      lat: sasebo.lat + km / 111,
      fame: claudeSightScore(8),
      ...more,
    });
    const park = (score = 9) =>
      at("豪斯登堡", 0, {
        types: ["amusement_park"],
        fame: claudeSightScore(score),
      });
    const day = (sights: PlaceCandidate[], km = 79, end = 20) =>
      classicTripEvents(
        { town: "佐世保", km, sights },
        "福岡",
        9 * 60,
        end * 60,
        "rail",
      );
    const minutesOf = (events: ReturnType<typeof day>) =>
      events.map((e) => [e.stop?.name, e.stop?.duration_minutes]);

    it("gives it the long stay, and adds only the sight nearest it", () => {
      const events = day([at("九十九島", 12), park(), at("教堂", 3)]);

      expect(minutesOf(events)).toEqual([
        ["豪斯登堡", PARK_STAY_MINUTES],
        ["教堂", 90],
      ]);
      expect(events[0].stop?.description).toContain("到佐世保");
      expect(events[1].block.startMinute).toBe(events[0].block.endMinute);
      expect(events[1].block.endMinute).toBe(20 * 60);
    });

    it("goes to the park alone when the day has no time for both", () => {
      const events = day([at("九十九島", 12), park()], 79, 18);

      expect(minutesOf(events)).toEqual([["豪斯登堡", PARK_STAY_MINUTES]]);
      expect(events[0].block.endMinute).toBe(18 * 60);
      expect(events[0].stop?.description).toContain("傍晚搭火車回福岡");
    });

    it("shortens the park rather than run past the day's end", () => {
      const [event, ...rest] = day([at("九十九島", 12), park()], 120, 18);

      expect(rest).toEqual([]);
      expect(event.stop?.duration_minutes).toBe(9 * 60 - 2 * 120);
      expect(event.block.endMinute).toBe(18 * 60);
    });

    it("leaves a lesser park and a Google one as any other sight", () => {
      for (const p of [park(8), { ...park(), fame: undefined }])
        expect(minutesOf(day([at("九十九島", 12), p]))).toEqual([
          ["九十九島", 90],
          ["豪斯登堡", 90],
        ]);
    });
  });
});
