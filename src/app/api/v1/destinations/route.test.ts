import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signInAs } from "@tests/setup/mockAuth";

import { GET } from "./route";

type Destination = { code: string; country: string; featured?: boolean };
const destinations = async (): Promise<Destination[] | null> =>
  (await (await GET()).json()).destinations;
const countries = async () => [
  ...new Set((await destinations())?.map((d) => d.country)),
];

beforeEach(() => {
  vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP,TH");
  vi.stubEnv("OSM_PLACE_COUNTRIES", "KR");
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /destinations", () => {
  it("lists only the public countries to everyone else", async () => {
    signInAs(null);
    expect(await countries()).toEqual(["日本", "泰國"]);
    signInAs({ id: "m1", email: "member@example.com" });
    expect(await countries()).toEqual(["日本", "泰國"]);
  });

  it("adds the countries being tried out for an admin", async () => {
    signInAs({ id: "a1", email: "admin@example.com" });
    expect(await countries()).toEqual(["日本", "泰國", "韓國"]);
  });

  it("opens a new country from the setting alone", async () => {
    signInAs(null);
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP,FR");
    expect(await countries()).toEqual(["日本", "法國"]);
  });

  it("restricts nothing while no country is public", async () => {
    signInAs(null);
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "");
    expect(await destinations()).toBeNull();
  });
});
