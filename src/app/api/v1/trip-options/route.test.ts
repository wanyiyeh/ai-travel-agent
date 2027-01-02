import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signInAs } from "@tests/setup/mockAuth";

import { GET } from "./route";

const wantedPlaces = async (query: string) =>
  (await (await GET(new Request(`http://test/api?${query}`))).json())
    .wantedPlaces;

const notOpen = async (query: string) =>
  (await (await GET(new Request(`http://test/api?${query}`))).json()).notOpen;

beforeEach(() => {
  vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP");
  vi.stubEnv("OSM_PLACE_COUNTRIES", "KR");
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /trip-options", () => {
  it("offers the traveler's own places for a trip made from OpenStreetMap", async () => {
    expect(await wantedPlaces("arrival=NRT&returnDeparture=KIX")).toBe(true);
  });

  it.each([
    ["another country", "arrival=CDG&returnDeparture=CDG"],
    ["leaving from another country", "arrival=NRT&returnDeparture=CDG"],
    ["a country only admins have", "arrival=ICN&returnDeparture=ICN"],
    ["an airport nobody has", "arrival=ZZZ&returnDeparture=NRT"],
    ["no airports", ""],
  ])("doesn't for %s", async (_label, query) => {
    expect(await wantedPlaces(query)).toBe(false);
  });

  it("doesn't for a domestic trip with a pet, which stays Google's", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP,TW");
    const tainan = "arrival=TW-TNN&returnDeparture=TW-TNN";
    expect(await wantedPlaces(tainan)).toBe(true);
    expect(await wantedPlaces(`${tainan}&pets=1`)).toBe(false);
    expect(await wantedPlaces("arrival=NRT&returnDeparture=NRT&pets=1")).toBe(
      true,
    );
  });

  it("says when a country isn't open, and nothing when it is", async () => {
    expect(await notOpen("arrival=CDG&returnDeparture=CDG")).toContain("法國");
    expect(await notOpen("arrival=NRT&returnDeparture=KIX")).toBeNull();
    expect(await notOpen("")).toBeNull();
  });

  it("offers an admin-only country to an admin", async () => {
    signInAs({ id: "a1", email: "admin@example.com" });
    expect(await wantedPlaces("arrival=ICN&returnDeparture=ICN")).toBe(true);
  });
});
