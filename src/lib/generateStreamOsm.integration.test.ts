import { mkdirSync, mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";

import { syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { signInAs } from "@tests/setup/mockAuth";
import { prisma } from "@/lib/db";
import { haversineKm } from "@/lib/geo";
import { mockGoogleResponse } from "@/lib/mockPlaces";
import { encodePlaceFile } from "@/lib/osm/placeFile";
import { clearLoadedPlaceFiles } from "@/lib/osm/placeFileStore";
import { clearLoadedDescriptions } from "@/lib/osm/descriptionStore";
import {
  DESCRIPTION_FILE_FORMAT,
  descriptionDirName,
  descriptionTileFileName,
  descriptionTileOf,
  encodeDescriptionFile,
} from "@/lib/osm/placeDescriptions";

const { POST } = await import("@/app/api/v1/generate-stream/route");

// Story: an admin plans a Tokyo trip with OpenStreetMap turned on for Japan
// (PLAN-010). The trip is made from the Japan place file: its places carry
// OSM IDs and their own names, its legs are estimated, and not one request
// goes to Google, not even one the guard in googleFetch turns away. With
// the file missing the same trip is made from Google, as before.

type StreamEvent = { type: string; [key: string]: unknown };

async function readEvents(res: Response): Promise<StreamEvent[]> {
  const text = await res.text();
  return text
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice("data: ".length)) as StreamEvent);
}

const isHost = (url: string, domain: string) => {
  const host = new URL(url).hostname;
  return host === domain || host.endsWith(`.${domain}`);
};

const stamp = Date.now();
const admin = {
  id: `osm-admin-${stamp}`,
  email: `osm-admin-${stamp}@example.com`,
};
const member = {
  id: `osm-member-${stamp}`,
  email: `osm-member-${stamp}@example.com`,
};
const flightInfo = {
  departureCity: "TPE",
  arrivalCity: "NRT",
  returnDepartureCity: "NRT",
  departureDate: "2026-11-10",
  returnDate: "2026-11-13",
};
let fileDir: string;
let descriptionDir: string;
let urls: string[];
let refused: MockInstance<typeof console.error>;

function generate(ip: string, flight: Partial<typeof flightInfo> = {}) {
  return POST(
    new Request("http://test/api", {
      method: "POST",
      headers: { "x-forwarded-for": ip },
      body: JSON.stringify({ flightInfo: { ...flightInfo, ...flight } }),
    }),
  );
}

/** The saved trip's place source, after the stream completes. */
async function placeSourceOf(res: Response): Promise<string | undefined> {
  const events = await readEvents(res);
  const complete = events.find((e) => e.type === "complete") as
    { id: string } | undefined;
  expect(events.find((e) => e.type === "error")).toBeUndefined();
  expect(complete).toBeDefined();
  return (await prisma.itinerary.findUnique({ where: { id: complete!.id } }))
    ?.placeSource;
}

type Item = {
  description?: string;
  placeId?: string;
  name?: string;
  originalName?: string;
  openingHours?: string;
  cuisine?: string;
  lat?: number;
  lng?: number;
};
type SavedDay = {
  stops: Item[];
  meals?: Record<string, Item | null>;
  accommodation?: Item;
};

beforeAll(async () => {
  await prisma.user.createMany({ data: [admin, member] });
  fileDir = mkdtempSync(join(tmpdir(), "osm-gen-"));
  const file = syntheticJapanFile();
  writeFileSync(join(fileDir, "jp-2026-12-17.json.br"), encodePlaceFile(file));
  // A packaged description for every place (ADR-0026), one tile file each.
  descriptionDir = join(fileDir, "descriptions");
  const tileDir = join(
    descriptionDir,
    descriptionDirName(file.country, file.version),
  );
  mkdirSync(tileDir, { recursive: true });
  const tiles = new Map<
    string,
    Record<string, { text: string; hash: string }>
  >();
  for (const p of file.places) {
    const tile = descriptionTileOf(p.lat, p.lng);
    tiles.set(tile, {
      ...tiles.get(tile),
      [p.id]: { text: `介紹 ${p.id}`, hash: "h" },
    });
  }
  for (const [tile, entries] of tiles)
    writeFileSync(
      join(tileDir, descriptionTileFileName(tile)),
      encodeDescriptionFile({
        format: DESCRIPTION_FILE_FORMAT,
        country: file.country,
        tile,
        entries,
      }),
    );
});

beforeEach(async () => {
  await prisma.usageEvent.deleteMany({});
  clearLoadedPlaceFiles();
  clearLoadedDescriptions();
  signInAs(admin);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "integration-fake-key");
  vi.stubEnv("ADMIN_EMAILS", admin.email);
  vi.stubEnv("OSM_PLACE_COUNTRIES", "JP");
  vi.stubEnv("OSM_PLACE_FILE_DIR", fileDir);
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      urls.push(url);
      if (isHost(url, "googleapis.com")) return mockGoogleResponse(url, init);
      return new Response("{}", { status: 404 });
    }),
  );
  const error = console.error.bind(console);
  refused = vi
    .spyOn(console, "error")
    .mockImplementation((...args: unknown[]) => {
      if (!String(args[0]).startsWith("[osm]")) error(...args);
    });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("generate-stream with OpenStreetMap turned on", () => {
  it("makes a Tokyo trip from the place file without one Google request", async () => {
    const events = await readEvents(await generate("198.51.100.150"));
    const complete = events.find((e) => e.type === "complete") as
      { id: string } | undefined;
    expect(events.find((e) => e.type === "error")).toBeUndefined();
    expect(complete).toBeDefined();

    expect(urls.filter((u) => isHost(u, "googleapis.com"))).toEqual([]);
    expect(
      refused.mock.calls.filter((c) => String(c[0]).startsWith("[osm]")),
    ).toEqual([]);

    const saved = await prisma.itinerary.findUnique({
      where: { id: complete!.id },
    });
    expect(saved?.placeSource).toBe("osm");
    const days = saved!.days as unknown as SavedDay[];
    const items = days
      .flatMap((d) => [
        ...d.stops,
        ...Object.values(d.meals ?? {}),
        d.accommodation,
      ])
      .filter((i): i is Item => !!i?.placeId);
    expect(items.length).toBeGreaterThan(0);
    // No meal left empty: every day has its lunch and dinner from the file.
    for (const day of days)
      expect(Object.keys(day.meals ?? {})).toEqual(
        expect.arrayContaining(["lunch", "dinner"]),
      );
    for (const item of items) {
      expect(item.placeId).toMatch(/^osm:[nwr]\d+$/);
      // Kept, unlike a Google place's (ADR-0024).
      expect(item.name).toBeTruthy();
      expect(item.lat).toBeTypeOf("number");
      // The local name, for the details card and the Google Maps link (#479).
      expect(item.originalName).toBeTruthy();
    }
    // Lunch is by the day's sights, a different place each day (ADR-0051).
    const lunches = days.map((d) => d.meals!.lunch!);
    expect(new Set(lunches.map((l) => l.placeId)).size).toBe(days.length);
    for (const day of days) {
      const lunch = day.meals!.lunch!;
      const km = day.stops
        .filter((s) => s.lat !== undefined)
        .map((s) => haversineKm(s.lat!, s.lng!, lunch.lat!, lunch.lng!));
      if (km.length > 0) expect(Math.min(...km)).toBeLessThanOrEqual(1.5);
    }
    // The details card's fields come along with a restaurant (#479).
    expect(days[0].meals?.lunch).toMatchObject({
      cuisine: "ramen",
      openingHours: "11:00-22:00",
    });
  });

  it("puts each place's packaged description under it (ADR-0026)", async () => {
    vi.stubEnv("OSM_DESCRIPTION_DIR", descriptionDir);
    const events = await readEvents(await generate("198.51.100.152"));
    const complete = events.find((e) => e.type === "complete") as
      { id: string } | undefined;
    expect(complete).toBeDefined();
    const saved = await prisma.itinerary.findUnique({
      where: { id: complete!.id },
    });
    const days = saved!.days as unknown as SavedDay[];
    const items = days
      .flatMap((d) => [
        ...d.stops,
        ...Object.values(d.meals ?? {}),
        d.accommodation,
      ])
      .filter((i): i is Item => !!i?.placeId);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items)
      expect(item.description).toBe(
        `介紹 ${item.placeId!.slice("osm:".length)}`,
      );
    expect(urls.filter((u) => isHost(u, "googleapis.com"))).toEqual([]);
  });

  // PLAN-011: day 1, 2026-11-10, is a Tuesday (ADR-0033).
  it("keeps sights off their day off and lunch off places not open yet", async () => {
    const file = syntheticJapanFile();
    const hoursDir = mkdtempSync(join(tmpdir(), "osm-hours-"));
    const TUESDAY_OFF = "We-Mo 09:00-17:00; Tu off";
    const EVENINGS = "17:00-23:00";
    let sights = 0;
    let restaurants = 0;
    file.places = file.places.map((p) => {
      if (p.categories.includes("sights") && sights++ % 2 === 0)
        return { ...p, tags: { ...p.tags, opening_hours: TUESDAY_OFF } };
      if (p.categories.includes("restaurants") && restaurants++ % 2 === 0)
        return { ...p, tags: { ...p.tags, opening_hours: EVENINGS } };
      return p;
    });
    writeFileSync(
      join(hoursDir, "jp-2026-12-17.json.br"),
      encodePlaceFile(file),
    );
    vi.stubEnv("OSM_PLACE_FILE_DIR", hoursDir);

    const events = await readEvents(await generate("198.51.100.153"));
    const complete = events.find((e) => e.type === "complete") as
      { id: string } | undefined;
    expect(events.find((e) => e.type === "error")).toBeUndefined();
    const saved = await prisma.itinerary.findUnique({
      where: { id: complete!.id },
    });
    const days = saved!.days as unknown as SavedDay[];

    const day1Stops = days[0].stops.filter((s) => s.placeId);
    expect(day1Stops.length).toBeGreaterThan(0);
    expect(day1Stops.map((s) => s.openingHours)).not.toContain(TUESDAY_OFF);
    // They go on the other days instead.
    expect(
      days.slice(1).flatMap((d) => d.stops.map((s) => s.openingHours)),
    ).toContain(TUESDAY_OFF);
    for (const day of days)
      expect(day.meals?.lunch?.openingHours).not.toBe(EVENINGS);
    expect(days.flatMap((d) => [d.meals?.dinner?.openingHours])).toContain(
      EVENINGS,
    );
  });

  it("makes the trip from Google when the place file can't be read", async () => {
    vi.stubEnv("OSM_PLACE_FILE_DIR", join(fileDir, "missing"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const events = await readEvents(await generate("198.51.100.151"));
    const complete = events.find((e) => e.type === "complete") as
      { id: string } | undefined;
    expect(complete).toBeDefined();
    expect(
      (await prisma.itinerary.findUnique({ where: { id: complete!.id } }))
        ?.placeSource,
    ).toBe("google");
    expect(urls.some((u) => isHost(u, "googleapis.com"))).toBe(true);
  });
});

// ADR-0040: OSM_PUBLIC_COUNTRIES turns a country on for everyone, guests
// included; OSM_PLACE_COUNTRIES stays admin-only.
describe("generate-stream with OpenStreetMap public for a country", () => {
  it("makes a member's and a guest's Tokyo trip from the place file", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP");
    vi.stubEnv("OSM_PLACE_COUNTRIES", "");

    signInAs(member);
    expect(await placeSourceOf(await generate("198.51.100.160"))).toBe("osm");
    signInAs(null);
    expect(await placeSourceOf(await generate("198.51.100.161"))).toBe("osm");

    expect(urls.filter((u) => isHost(u, "googleapis.com"))).toEqual([]);
  });

  it("keeps a member on Google when Japan is only on for admins", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "");
    signInAs(member);
    expect(await placeSourceOf(await generate("198.51.100.162"))).toBe(
      "google",
    );
  });

  it("refuses a trip that flies home from Bangkok, without using a quota", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP");
    signInAs(member);
    const usageBefore = await prisma.usageEvent.count();
    // Twice from one address: the first refusal let go of its place.
    for (let i = 0; i < 2; i++) {
      const res = await generate("198.51.100.163", {
        returnDepartureCity: "BKK",
      });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: "country_not_open" });
    }
    expect(await prisma.usageEvent.count()).toBe(usageBefore);
    expect(urls).toEqual([]);
  });

  it("refuses a visitor's trip that arrives in Bangkok, without making a guest", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP");
    signInAs(null);
    const before = [await prisma.user.count(), await prisma.usageEvent.count()];
    const res = await generate("198.51.100.164", { arrivalCity: "BKK" });
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect([
      await prisma.user.count(),
      await prisma.usageEvent.count(),
    ]).toEqual(before);
    expect(urls).toEqual([]);
  });
});
