import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { signInAs } from "@tests/setup/mockAuth";
import { prisma } from "@/lib/db";
import { mockGoogleResponse } from "@/lib/mockPlaces";
import { encodePlaceFile, type PackagedPlace } from "@/lib/osm/placeFile";
import { clearLoadedPlaceFiles } from "@/lib/osm/placeFileStore";
import type { TripPreferences } from "@/lib/schemas";
import { ACCESS_REMINDER } from "@/lib/visitReminders";

const { POST } = await import("@/app/api/v1/generate-stream/route");

// Story: a Tokyo stay long enough for a day out goes to a lake visitors get
// to, and never to one that is closed, unproven or a mountain top, unless the
// traveler asks for it (PLAN-020, ADR-0065).

type Stop = { placeId?: string; name: string; description?: string };

const stamp = Date.now();
const admin = {
  id: `suburb-admin-${stamp}`,
  email: `suburb-admin-${stamp}@example.com`,
};
let fileDir: string;
let googleUrls: string[];

/** Out of town to the north, the best known first. */
const outOfTown = (
  i: number,
  name: string,
  overrides: Partial<PackagedPlace>,
): PackagedPlace => ({
  id: `n${9100 + i}`,
  name,
  lat: TOKYO.lat + (25 + i) / 111.2,
  lng: TOKYO.lng,
  categories: ["lakes"],
  kind: { water: "lake" },
  sitelinks: 50 - i,
  ...overrides,
});

const isGoogle = (url: string) => {
  const host = new URL(url).hostname;
  return host === "googleapis.com" || host.endsWith(".googleapis.com");
};

/** The stops of a saved trip, 2026-11-10 to 11-15 in 東京. */
async function stopsOf(preferences: TripPreferences): Promise<Stop[]> {
  const res = await POST(
    new Request("http://test/api", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.185" },
      body: JSON.stringify({
        flightInfo: {
          departureCity: "TPE",
          arrivalCity: "NRT",
          returnDepartureCity: "NRT",
          departureDate: "2026-11-10",
          returnDate: "2026-11-15",
        },
        preferences,
      }),
    }),
  );
  const events = (await res.text())
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice("data: ".length)));
  expect(events.find((e) => e.type === "error")).toBeUndefined();
  const { id } = events.find((e) => e.type === "complete");
  const saved = await prisma.itinerary.findUniqueOrThrow({ where: { id } });
  return (saved.days as unknown as { stops: Stop[] }[]).flatMap((d) => d.stops);
}

beforeAll(async () => {
  await prisma.user.create({ data: admin });
  fileDir = mkdtempSync(join(tmpdir(), "osm-suburb-"));
  const file = syntheticJapanFile();
  file.places.push(
    outOfTown(0, "冬季休業湖", { access: "yes", closedMonths: [11, 12] }),
    outOfTown(1, "不明湖", { access: "unsure" }),
    outOfTown(2, "行けない湖", { access: "no" }),
    outOfTown(3, "未確認湖", {}),
    outOfTown(4, "岸のない湖", { id: "r9104", access: "yes" }),
    outOfTown(5, "火口山", {
      categories: ["peaks"],
      kind: { natural: "volcano" },
      access: "yes",
    }),
    outOfTown(6, "行ける湖", { access: "yes", closedMonths: [1, 2] }),
  );
  writeFileSync(join(fileDir, "jp-2026-12-17.json.br"), encodePlaceFile(file));
});

beforeEach(async () => {
  await prisma.usageEvent.deleteMany({});
  clearLoadedPlaceFiles();
  signInAs(admin);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "integration-fake-key");
  vi.stubEnv("ADMIN_EMAILS", admin.email);
  vi.stubEnv("OSM_PLACE_COUNTRIES", "JP");
  vi.stubEnv("OSM_PLACE_FILE_DIR", fileDir);
  googleUrls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!isGoogle(url)) return new Response("{}", { status: 404 });
      googleUrls.push(url);
      return mockGoogleResponse(url, init);
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("goes out to the one lake with evidence and open that month", async () => {
  const stops = await stopsOf({ interests: ["land"] });
  const out = stops.filter((s) => /^osm:[nr]91\d\d$/.test(s.placeId ?? ""));
  expect(out.map((s) => s.name)).toEqual(["行ける湖"]);
  expect(out[0].description).toContain("一日遊");
  expect(out[0].description).not.toContain(ACCESS_REMINDER);
  expect(googleUrls).toEqual([]);
});

it("plans an unproven lake and a mountain top the traveler asks for, saying to check", async () => {
  const wantedPlaces = ["不明湖", "火口山"];
  const stops = await stopsOf({ wantedPlaces });
  for (const name of wantedPlaces) {
    const found = stops.filter((s) => s.name === name);
    expect(found).toHaveLength(1);
    expect(found[0].description).toContain(ACCESS_REMINDER);
  }
  expect(googleUrls).toEqual([]);
});
