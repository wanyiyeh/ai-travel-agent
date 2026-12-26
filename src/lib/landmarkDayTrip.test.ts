import { describe, expect, it, vi } from "vitest";

import { findLandmarkDayTrip, landmarkTripEvents } from "@/lib/landmarkDayTrip";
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
    expect(await names(find(source))).toEqual(["上高地", "明神橋"]);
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
});
