import { describe, expect, it, vi } from "vitest";

import {
  dayTripAround,
  findLandmarkDayTrip,
  findTownTopSights,
  landmarkTripEvents,
} from "@/lib/landmarkDayTrip";
import { PARK_STAY_MINUTES } from "@/lib/parkStay";
import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";

vi.mock("@/lib/db", () => ({ prisma: {}, j: (v: unknown) => v }));

const DA_NANG = { lat: 16.068, lng: 108.212 };
const APART_KM = 5;
/** `km` north of 峴港. */
const place = (
  name: string,
  km: number,
  fame = 10,
  over: Partial<PlaceCandidate> = {},
): PlaceCandidate => ({
  name,
  placeId: `osm:${name}`,
  lat: DA_NANG.lat + km / 111.2,
  lng: DA_NANG.lng,
  address: "",
  types: ["tourist_attraction"],
  fame,
  ...over,
});
const sourceOf = (landmarks: PlaceCandidate[], around: PlaceCandidate[]) => {
  const nearby = vi.fn(async () => around);
  return {
    nearby,
    source: {
      name: "osm",
      nearby,
      landmarksOutOf: async () => landmarks,
    } as unknown as PlaceSource,
  };
};
const find = (
  source: PlaceSource,
  used: string[] = [],
  accept: (p: PlaceCandidate) => Promise<boolean> = async () => true,
) => findLandmarkDayTrip(DA_NANG, source, new Set(used), APART_KM, accept);
const names = async (trip: ReturnType<typeof find>) =>
  (await trip)?.sights.map((s) => s.name);

const bridge = place("金橋", 25);

describe("findLandmarkDayTrip (ADR-0055)", () => {
  it("adds the two best known sights around the landmark", async () => {
    const { source } = sourceOf(
      [bridge],
      [bridge, place("巴拿山", 26), place("溫泉", 27, 4), place("塔", 24, 4)],
    );
    expect(await names(find(source))).toEqual(["金橋", "巴拿山", "溫泉"]);
  });

  it("goes to the landmark alone rather than to places hardly anyone visits", async () => {
    const { source } = sourceOf([bridge], [bridge, place("小廟", 25.5, 2.7)]);
    expect(await names(find(source))).toEqual(["金橋"]);
  });

  it("keeps every two sights within the day's distance", async () => {
    const { source } = sourceOf(
      [bridge],
      [place("北", 29), place("南", 21), place("旁", 26)],
    );
    expect(await names(find(source))).toEqual(["金橋", "北", "旁"]);
  });

  it("pairs 上高地 only with sights in its own valley", async () => {
    const at = (name: string, lat: number, lng: number) =>
      place(name, 0, 10, { lat, lng });
    const { source } = sourceOf(
      [at("上高地", 36.2462, 137.6355)],
      [
        at("西穗高口站 展望台", 36.2682, 137.6016),
        at("明神橋", 36.2526, 137.6662),
      ],
    );
    const matsumoto = { lat: 36.238, lng: 137.972 };
    const trip = findLandmarkDayTrip(
      matsumoto,
      source,
      new Set(),
      APART_KM,
      async () => true,
    );
    expect(await names(trip)).toEqual(["上高地", "明神橋"]);
  });

  it("takes the next landmark when the first is used or not accepted", async () => {
    const landmarks = [bridge, place("古道", 20), place("瀑布", 22)];
    const { source } = sourceOf(landmarks, []);
    const open = async (p: PlaceCandidate) => p.name !== "古道";
    expect(await names(find(source, [bridge.placeId], open))).toEqual(["瀑布"]);
  });

  it("asks a Google trip's source nothing", async () => {
    const { source, nearby } = sourceOf([], []);
    const google = { ...source, name: "google", landmarksOutOf: undefined };
    expect(await find(google as PlaceSource)).toBeUndefined();
    expect(nearby).not.toHaveBeenCalled();
  });
});

describe("findTownTopSights (ADR-0074)", () => {
  const top = async (
    source: PlaceSource,
    used: string[] = [],
    accept: (p: PlaceCandidate) => Promise<boolean> = async () => true,
  ) =>
    (
      await findTownTopSights(DA_NANG, source, new Set(used), APART_KM, accept)
    )?.map((s) => s.name);
  const cave = place("舞洞", 3);
  const boats = place("三谷碧洞", 4);
  const museum = place("三谷博物館", 4.5, 7.1);

  it("takes the best known sight and two around it", async () => {
    const { source } = sourceOf([], [cave, boats, place("長安", 5), museum]);
    expect(await top(source)).toEqual(["舞洞", "三谷碧洞", "長安"]);
  });

  it("goes on to the next top sight when the first is used, closed or alone", async () => {
    const around = [place("遠寺", 14), cave, boats, museum];
    const { source } = sourceOf([], around);
    expect(await top(source)).toEqual(["舞洞", "三谷碧洞", "三谷博物館"]);
    expect(await top(source, [cave.placeId])).toEqual([
      "三谷碧洞",
      "三谷博物館",
    ]);
    expect(await top(source, [], async (p) => p !== cave)).toEqual([
      "三谷碧洞",
      "三谷博物館",
    ]);
  });

  it("finds none in a town without a top sight", async () => {
    const { source } = sourceOf([], [museum, place("古都", 4, 8.5)]);
    expect(await top(source)).toBeUndefined();
  });

  it("asks a Google trip's source nothing", async () => {
    const { source, nearby } = sourceOf([], [cave, boats]);
    const google = { ...source, name: "google", landmarksOutOf: undefined };
    expect(await top(google as PlaceSource)).toBeUndefined();
    expect(nearby).not.toHaveBeenCalled();
  });
});

describe("a landmark a long way round a bay (#726)", () => {
  const PHUKET = { lat: 7.884, lng: 98.391 };
  const at = (name: string, lat: number, lng: number) =>
    place(name, 0, 10, { lat, lng });
  const tigerCave = at("虎穴寺", 8.1265, 98.9227);
  const visit = async (around: PlaceCandidate[]) => {
    const { source } = sourceOf([], around);
    const trip = await dayTripAround(
      [tigerCave],
      PHUKET,
      source,
      new Set(),
      APART_KM,
      async () => true,
    );
    return landmarkTripEvents(trip, "普吉", 9 * 60, 19 * 60, "drive");
  };

  it("isn't picked for the day out", async () => {
    const bay = at("洪島", 8.0794, 98.6771);
    const cape = at("神仙半島", 7.7619, 98.3054);
    const { source } = sourceOf([bay, cape], []);
    const trip = await findLandmarkDayTrip(
      PHUKET,
      source,
      new Set(),
      APART_KM,
      async () => true,
    );
    expect(trip?.sights).toEqual([cape]);
  });

  it("gets the longest ride, and so fewer sights, when the traveler wants it", async () => {
    const day = await visit([at("洞穴", 8.12, 98.92), at("寺廟", 8.13, 98.93)]);
    expect(day.map((e) => e.stop?.name)).toEqual(["虎穴寺", "洞穴"]);
    expect(day[0].stop?.description).toBe(
      "一日遊：從普吉開車約 2.5 小時到虎穴寺",
    );
    expect(day[1].stop?.description).toBe("傍晚開車回普吉，約 2.5 小時");
  });

  it("says how long the way is with nothing around it too", async () => {
    const [day, ...rest] = await visit([]);
    expect(rest).toEqual([]);
    expect(day.block).toEqual({ startMinute: 9 * 60, endMinute: 19 * 60 });
    expect(day.stop?.duration_minutes).toBe(300);
    expect(day.stop?.description).toBe(
      "一日遊：從普吉開車約 2.5 小時到虎穴寺。傍晚開車回普吉，約 2.5 小時",
    );
  });
});

// Story: 綠島藍洞 is a top sight 36 km from 台東, but 50 minutes by boat (#787).
describe("a landmark on an island off Taiwan", () => {
  const GREEN_ISLAND = { lat: 22.6608, lng: 121.4907 };
  const at = (name: string, lat: number, lng: number) =>
    place(name, 0, 10, { lat, lng });
  const pick = async (center: { lat: number; lng: number }) => {
    const { source } = sourceOf(
      [at("綠島藍洞", 22.676, 121.4835), at("三仙台", 23.1235, 121.4125)],
      [],
    );
    const trip = await findLandmarkDayTrip(
      center,
      source,
      new Set(),
      APART_KM,
      async () => true,
    );
    return trip?.sights.map((s) => s.name);
  };

  it("isn't a day out of 台東, which goes up the coast instead", async () => {
    expect(await pick({ lat: 22.7934, lng: 121.1233 })).toEqual(["三仙台"]);
  });

  it("is still one for travelers staying on the island", async () => {
    expect(await pick(GREEN_ISLAND)).toEqual(["綠島藍洞"]);
  });
});

describe("landmarkTripEvents", () => {
  const events = (sights: PlaceCandidate[], travel: "rail" | "drive") =>
    landmarkTripEvents({ km: 25, sights }, "峴港", 9 * 60, 19 * 60, travel);

  it("fills the day without gaps, and promises no train", () => {
    const day = events([bridge, place("巴拿山", 26)], "rail");
    expect(day).toHaveLength(2);
    expect(day[0].block.startMinute).toBe(9 * 60);
    expect(day[1].block.startMinute).toBe(day[0].block.endMinute);
    expect(day[1].block.endMinute).toBe(19 * 60);
    expect(day[0].stop?.description).toBe("一日遊：從峴港搭車約 1 小時到金橋");
    expect(day[1].stop?.description).toContain("傍晚搭車回峴港");
  });

  it("spends the whole day at a landmark with nothing around it", () => {
    const [day, ...rest] = events([bridge], "drive");
    expect(rest).toEqual([]);
    expect(day.block).toEqual({ startMinute: 9 * 60, endMinute: 19 * 60 });
    expect(day.stop?.name).toBe("金橋");
  });

  describe("with a well-known theme park (#708)", () => {
    const park = (km: number, fame = 10) =>
      place("樂園", km, fame, { types: ["amusement_park"] });
    const minutesOf = (day: ReturnType<typeof events>) =>
      day.map((e) => [e.stop?.name, e.stop?.duration_minutes]);
    const tripEvents = (
      sights: PlaceCandidate[],
      start: number,
      end: number,
      chosen?: number,
    ) =>
      landmarkTripEvents(
        { km: 25, sights, chosen },
        "峴港",
        start * 60,
        end * 60,
        "bus",
      );

    it("keeps the landmark beside the park, and not what is inside it", () => {
      const inside = place("教堂", 26, 4, { containingPlaceIds: ["osm:樂園"] });
      const day = events([bridge, park(26), inside], "rail");
      expect(minutesOf(day)).toEqual([
        ["金橋", 90],
        ["樂園", PARK_STAY_MINUTES],
      ]);
      expect(day[1].block.startMinute).toBe(day[0].block.endMinute);
      expect(day[1].block.endMinute).toBe(19 * 60);
    });

    it("adds only the sight nearest a park that is the landmark", () => {
      const day = events(
        [park(25), place("動物園", 29, 8), place("塔", 25.4, 6)],
        "rail",
      );
      expect(minutesOf(day)).toEqual([
        ["樂園", PARK_STAY_MINUTES],
        ["塔", 90],
      ]);
    });

    it("goes to the park alone when the day has no time for both", () => {
      const sights = [park(25), place("塔", 25.4, 6)];
      const day = tripEvents(sights, 11, 19);
      expect(minutesOf(day)).toEqual([["樂園", PARK_STAY_MINUTES]]);
      expect(day[0].stop?.description).toContain("傍晚搭車回峴港");
    });

    it("shortens the park rather than run past the day's end", () => {
      const ride = 45;
      const [first, second] = tripEvents([bridge, park(26)], 11, 19);
      const stay = Number(second.stop?.duration_minutes);
      expect(first.stop?.name).toBe("金橋");
      expect(stay).toBeGreaterThan(90);
      expect(stay).toBeLessThan(PARK_STAY_MINUTES);
      expect(second.block.startMinute + 20 + stay + ride).toBe(19 * 60);
      expect(second.block.endMinute).toBe(19 * 60);
    });

    it("keeps every sight the traveler chose", () => {
      const day = tripEvents([bridge, place("古道", 24), park(26)], 9, 19, 2);
      expect(minutesOf(day).map(([name]) => name)).toEqual([
        "金橋",
        "古道",
        "樂園",
      ]);
    });

    it("leaves a lesser park and a Google one as any other sight", () => {
      for (const p of [park(26, 8), { ...park(26), fame: undefined }])
        expect(minutesOf(events([bridge, p], "rail"))).toEqual([
          ["金橋", 90],
          ["樂園", 90],
        ]);
    });
  });
});
