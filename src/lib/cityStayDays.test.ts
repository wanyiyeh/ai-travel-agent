import { describe, expect, it, vi } from "vitest";
import { NEUTRAL_PREFERENCE_INTENT } from "@/lib/schemas";
import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import { MUST_SEE_PER_DAY } from "@/lib/inputLimits";

// stayContextOf only builds the trip's shared state; nothing here calls out.
vi.mock("@/lib/db", () => ({ prisma: {}, j: (v: unknown) => v }));

const { stayContextOf, mustSeeByDay } = await import("@/lib/cityStayDays");
const { isInOtherCity } = await import("@/lib/suburbTrips");

describe("stayContextOf — Taiwan's other towns", () => {
  const ctx = stayContextOf({
    preferences: undefined,
    preferenceIntent: NEUTRAL_PREFERENCE_INTENT,
    mealPreferences: {},
    budget: undefined,
    currency: "TWD",
    model: "m",
    departureDate: "2026-11-10",
    returnDate: "2026-11-13",
    routeCityNames: ["台南"],
  });

  it("keeps 台南's outdoors day out away from 高雄, not on the route", () => {
    // Where 台南's half day went, 高雄 not being on the route.
    const pier16 = { lat: 22.6195, lng: 120.2817 };
    expect(isInOtherCity(pier16, ctx.townCentersBesides("台南"))).toBe(true);
  });

  it("doesn't count the city itself", () => {
    const anping = { lat: 23.0012, lng: 120.1604 }; // 安平, in 台南
    expect(isInOtherCity(anping, ctx.townCentersBesides("台南"))).toBe(false);
  });
});

describe("mustSeeByDay — the traveler's must-see places (ADR-0037)", () => {
  const place = (id: string, openingHours?: string): PlaceCandidate => ({
    name: id,
    placeId: id,
    lat: 35,
    lng: 135.78,
    address: "",
    rating: 4.5,
    priceLevel: null,
    types: ["tourist_attraction"],
    ...(openingHours ? { openingHours } : {}),
  });
  // 2026-12-28 is a Monday.
  const dates = ["2026-12-28", "2026-12-29", "2026-12-30"];
  const ids = (byDay: (PlaceCandidate[] | undefined)[]) =>
    byDay.map((day) => day?.map((p) => p.placeId));

  it("puts them on the first day", () => {
    expect(ids(mustSeeByDay([place("kiyomizu")], dates))).toEqual([
      ["kiyomizu"],
      undefined,
      undefined,
    ]);
  });

  it("moves on to the next day past the day's limit", () => {
    const many = Array.from({ length: MUST_SEE_PER_DAY + 1 }, (_, i) =>
      place(`p${i}`),
    );
    const byDay = mustSeeByDay(many, dates);
    expect(byDay[0]).toHaveLength(MUST_SEE_PER_DAY);
    expect(ids(byDay)[1]).toEqual([`p${MUST_SEE_PER_DAY}`]);
  });

  it("goes on a day it's open, and is left out when it's closed every day", () => {
    const closedMonday = place("museum", "Tu-Su 09:00-17:00; Mo off");
    const neverOpen = place("closed", "Sa 10:00-16:00");
    expect(ids(mustSeeByDay([closedMonday, neverOpen], dates))).toEqual([
      undefined,
      ["museum"],
      undefined,
    ]);
  });

  it("plans it as before when the dates or hours aren't known", () => {
    const museum = place("museum", "Tu-Su 09:00-17:00; Mo off");
    expect(ids(mustSeeByDay([museum], [undefined, undefined]))[0]).toEqual([
      "museum",
    ]);
  });

  it("skips the day out of the city and counts a place named twice once", () => {
    const kiyomizu = place("kiyomizu");
    expect(
      ids(mustSeeByDay([kiyomizu, kiyomizu], dates, new Set([0]))),
    ).toEqual([undefined, ["kiyomizu"], undefined]);
  });

  it("changes nothing without any", () => {
    expect(mustSeeByDay([], dates)).toEqual([undefined, undefined, undefined]);
  });
});
