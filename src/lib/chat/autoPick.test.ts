import { beforeEach, describe, expect, it, vi } from "vitest";

// The auto-pick's choice rules, with the three candidate searches faked.
const findMealCandidates = vi.fn();
const findLodgingCandidates = vi.fn();
const findStopCandidates = vi.fn();
vi.mock("@/lib/mealCandidates", () => ({
  findMealCandidates: (i: unknown) => findMealCandidates(i),
}));
vi.mock("@/lib/lodgingCandidates", () => ({
  findLodgingCandidates: (i: unknown) => findLodgingCandidates(i),
}));
vi.mock("@/lib/stopCandidates", () => ({
  findStopCandidates: (i: unknown) => findStopCandidates(i),
}));

const { autoPicker } = await import("@/lib/chat/autoPick");

const days = [
  { id: "d1", stops: [{ id: "s1", placeId: "p-here" }], meals: {} },
];
const pick = autoPicker({ config: {}, title: "東京" });

beforeEach(() => {
  vi.stubEnv("MOCK_AI", "");
  vi.clearAllMocks();
});

describe("autoPicker", () => {
  it("takes the first meal that isn't the current one, preferring places not planned elsewhere", async () => {
    findMealCandidates.mockResolvedValue({
      ok: true,
      candidates: [
        { placeId: "now", isCurrent: true },
        { placeId: "again", plannedElsewhere: "第2天午餐" },
        { placeId: "fresh" },
      ],
    });
    const result = await pick(
      {
        action: "replace_meal",
        params: { dayId: "d1", mealType: "dinner", request: "拉麵" },
      },
      days,
    );
    expect(result).toEqual({ ok: true, item: { placeId: "fresh" } });
    expect(findMealCandidates).toHaveBeenCalledWith(
      expect.objectContaining({
        dayId: "d1",
        mealType: "dinner",
        wanted: "拉麵",
      }),
    );
  });

  it("takes the place the plan already found, without searching (ADR-0048)", async () => {
    const picked = { placeId: "osm:n1", name: "京都水族館" };
    expect(
      await pick(
        {
          action: "suggest_stops",
          params: { dayId: "d1", request: "室內", picked },
        },
        days,
      ),
    ).toEqual({ ok: true, item: picked });
    expect(findStopCandidates).not.toHaveBeenCalled();
  });

  it("goes back to a place planned elsewhere when it's all there is", async () => {
    findLodgingCandidates.mockResolvedValue({
      ok: true,
      candidates: [{ placeId: "again", plannedElsewhere: "x" }],
    });
    expect(
      await pick(
        { action: "replace_accommodation", params: { dayId: "d1" } },
        days,
      ),
    ).toMatchObject({
      ok: true,
      item: { placeId: "again" },
    });
  });

  it("adds a real, nearby place the day doesn't have, and never the text fallback", async () => {
    findStopCandidates.mockResolvedValue({
      ok: true,
      isFallback: false,
      candidates: [
        { placeId: "p-here" },
        { placeId: "far", suspicious: true },
        { name: "no id" },
        { placeId: "good" },
      ],
    });
    expect(
      await pick(
        { action: "suggest_stops", params: { dayId: "d1", request: null } },
        days,
      ),
    ).toEqual({
      ok: true,
      item: { placeId: "good" },
    });
    expect(findStopCandidates).toHaveBeenCalledWith(
      expect.objectContaining({ textFallback: false }),
    );

    findStopCandidates.mockResolvedValue({
      ok: true,
      isFallback: true,
      candidates: [],
    });
    expect(
      await pick(
        { action: "replace_stop", params: { dayId: "d1", stopId: "s1" } },
        days,
      ),
    ).toEqual({
      ok: false,
      problem: "第1天附近找不到可以換的景點",
    });
  });

  it("says which day failed when the search can't run", async () => {
    findMealCandidates.mockResolvedValue({
      ok: false,
      status: 422,
      error: "無法定位這天的餐廳搜尋範圍",
    });
    expect(
      await pick(
        {
          action: "replace_meal",
          params: { dayId: "d1", mealType: "lunch", request: null },
        },
        days,
      ),
    ).toEqual({
      ok: false,
      problem: "第1天挑選失敗：無法定位這天的餐廳搜尋範圍",
    });
  });

  it("uses the pickers' fixtures under MOCK_AI, without searching", async () => {
    vi.stubEnv("MOCK_AI", "1");
    const result = await pick(
      { action: "replace_accommodation", params: { dayId: "d1" } },
      days,
    );
    expect(result.ok).toBe(true);
    expect(findLodgingCandidates).not.toHaveBeenCalled();
  });
});
