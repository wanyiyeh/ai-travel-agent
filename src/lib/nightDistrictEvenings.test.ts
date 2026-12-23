import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {}, j: (v: unknown) => v }));

import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import type { DayFixedEvents } from "@/lib/fixedEvents";
import {
  findNightDistrict,
  NIGHT_DISTRICT_START_MINUTE,
  nightDistrictDayIndex,
  nightDistrictEvent,
  withEveningOut,
} from "@/lib/nightDistrictEvenings";
import { DISTRICT_TYPE, NIGHT_DISTRICT_TYPE } from "@/lib/osm/placeTypes";
import type { PlaceSource } from "@/lib/placeSource";
import { placeCandidatesToStopCandidates } from "@/lib/scheduler/placeCandidatesToStopCandidates";

const DAY_END = 18 * 60;
const CENTER = { lat: 35.6938, lng: 139.7034 };

const goldenGai: PlaceCandidate = {
  name: "新宿黃金街",
  placeId: "osm:n1",
  lat: 35.6941,
  lng: 139.7046,
  address: "新宿區",
  types: [DISTRICT_TYPE, "tourist_attraction", NIGHT_DISTRICT_TYPE],
  placeDescription: "兩百多家小酒吧擠在窄巷裡",
};
const ginza: PlaceCandidate = {
  name: "銀座",
  placeId: "osm:n2",
  lat: 35.6717,
  lng: 139.765,
  address: "中央區",
  types: [DISTRICT_TYPE, "tourist_attraction"],
};

const block = (startMinute: number, endMinute: number) =>
  ({ block: { startMinute, endMinute } }) as DayFixedEvents[number];

describe("night districts in a stay (ADR-0035)", () => {
  it("never becomes one of the day's stops; an ordinary district does", () => {
    const { candidates } = placeCandidatesToStopCandidates([goldenGai, ginza]);
    expect(candidates.map((c) => c.id)).toEqual(["osm:n2"]);
  });

  it("is an evening out after dinner, not before 18:00", () => {
    const event = nightDistrictEvent(goldenGai);
    expect(event.block.startMinute).toBe(NIGHT_DISTRICT_START_MINUTE);
    expect(event.block.startMinute).toBeGreaterThanOrEqual(DAY_END);
    expect(event.stop).toMatchObject({
      placeId: "osm:n1",
      name: "新宿黃金街",
      time_of_day: "evening",
      // The place's own description wins over the generic one.
      description: "兩百多家小酒吧擠在窄巷裡",
    });
  });

  it("goes on the last day whose evening is free", () => {
    expect(nightDistrictDayIndex([[], [], []], DAY_END, new Set())).toBe(2);
    // An illumination or a show runs past the day's end: that evening is taken.
    expect(
      nightDistrictDayIndex(
        [[], [], [block(18 * 60 + 30, 20 * 60)]],
        DAY_END,
        new Set(),
      ),
    ).toBe(1);
    // A morning event leaves the evening free.
    expect(
      nightDistrictDayIndex([[], [block(9 * 60, 12 * 60)]], DAY_END, new Set()),
    ).toBe(1);
    // A night market dinner or the night camping.
    expect(nightDistrictDayIndex([[], []], DAY_END, new Set([1]))).toBe(0);
    expect(nightDistrictDayIndex([[]], DAY_END, new Set([0]))).toBeUndefined();
  });

  it("puts dinner right before it and drops the 小酌", () => {
    const stops = [
      { placeId: "osm:a" },
      { placeId: "osm:b" },
      { placeId: "osm:n1" },
    ];
    const { meals, mealPositions } = withEveningOut(
      stops,
      {
        lunch: { name: "午餐" },
        dinner: { name: "晚餐" },
        nightcap: { name: "小酌" },
      },
      "osm:n1",
    );
    expect(mealPositions).toEqual({ dinner: 2 });
    expect(Object.keys(meals)).toEqual(["lunch", "dinner"]);
  });

  it("changes nothing when the stop isn't on the day", () => {
    const meals = { nightcap: { name: "小酌" } };
    expect(withEveningOut([{ placeId: "osm:a" }], meals, "osm:n1")).toEqual({
      meals,
    });
  });

  it("asks only an OpenStreetMap source, and skips one already on the trip", async () => {
    const nearby = vi.fn(async () => [goldenGai]);
    const source = (name: "google" | "osm") =>
      ({ name, nearby }) as unknown as PlaceSource;
    expect(
      await findNightDistrict(CENTER, source("google"), new Set()),
    ).toBeUndefined();
    expect(nearby).not.toHaveBeenCalled();
    expect(await findNightDistrict(CENTER, source("osm"), new Set())).toEqual(
      goldenGai,
    );
    expect(
      await findNightDistrict(CENTER, source("osm"), new Set(["osm:n1"])),
    ).toBeUndefined();
  });
});
