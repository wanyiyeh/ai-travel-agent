import { mkdtempSync, writeFileSync } from "fs";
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
} from "vitest";

import { KYOTO, TOKYO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { signInAs } from "@tests/setup/mockAuth";
import { prisma } from "@/lib/db";
import { mockGoogleResponse } from "@/lib/mockPlaces";
import { encodePlaceFile } from "@/lib/osm/placeFile";
import { clearLoadedPlaceFiles } from "@/lib/osm/placeFileStore";
import type { TripPreferences } from "@/lib/schemas";

// How the rule engine fails, in the tests of what happens then.
const engine = vi.hoisted(() => ({
  outcome: "works" as "works" | "gives up" | "throws",
}));
vi.mock("@/lib/assembleItineraryDays", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/lib/assembleItineraryDays")>();
  return {
    ...real,
    assembleItineraryDays: async (
      ...args: Parameters<typeof real.assembleItineraryDays>
    ) => {
      if (engine.outcome === "throws") throw new Error("engine down");
      return engine.outcome === "gives up"
        ? null
        : real.assembleItineraryDays(...args);
    },
  };
});

const { POST } = await import("@/app/api/v1/generate-stream/route");
const { GET: getItinerary } = await import("@/app/api/v1/itinerary/[id]/route");
const stopsRoute = await import("@/app/api/v1/days/[dayId]/stops/route");
const suggestionsRoute =
  await import("@/app/api/v1/days/[dayId]/stop-suggestions/route");
const mealRoute =
  await import("@/app/api/v1/days/[dayId]/meals/[mealType]/regenerate/route");
const mealSelectRoute =
  await import("@/app/api/v1/days/[dayId]/meals/[mealType]/select/route");

// Story: a traveler names the places they want to go to (PLAN-017, ADR-0056).
// Each is on the trip or listed with the reason it isn't; when the trip can't
// be planned around them there is an error, not a trip without them.

type StreamEvent = { type: string; [key: string]: unknown };
type SavedDay = {
  id: string;
  isTransitDay?: boolean;
  stops: {
    placeId?: string;
    name: string;
    kind?: string;
    fixedEvent?: unknown;
  }[];
  meals?: Record<string, { name: string } | undefined>;
  accommodation?: { name: string } | null;
};
type Unplaced = { name: string; reason: string; place?: { placeId: string } };

const stamp = Date.now();
const admin = {
  id: `wanted-admin-${stamp}`,
  email: `wanted-admin-${stamp}@example.com`,
};
let fileDir: string;
let googleUrls: string[];

const isGoogle = (url: string) => {
  const host = new URL(url).hostname;
  return host === "googleapis.com" || host.endsWith(".googleapis.com");
};

/** Five days in 東京, 2026-11-10 to 11-15, or flying home from `returnFrom`. */
async function generate(
  preferences: TripPreferences,
  returnFrom = "NRT",
): Promise<StreamEvent[]> {
  const res = await POST(
    new Request("http://test/api", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.170" },
      body: JSON.stringify({
        flightInfo: {
          departureCity: "TPE",
          arrivalCity: "NRT",
          returnDepartureCity: returnFrom,
          departureDate: "2026-11-10",
          returnDate: "2026-11-15",
        },
        preferences,
      }),
    }),
  );
  return (await res.text())
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice("data: ".length)) as StreamEvent);
}

async function savedTrip(preferences: TripPreferences, returnFrom?: string) {
  const events = await generate(preferences, returnFrom);
  expect(events.find((e) => e.type === "error")).toBeUndefined();
  const complete = events.find((e) => e.type === "complete")!;
  const saved = await prisma.itinerary.findUniqueOrThrow({
    where: { id: complete.id as string },
  });
  const days = saved.days as unknown as SavedDay[];
  return {
    id: saved.id,
    days,
    warnings: (complete.warnings as { code: string }[]).map((w) => w.code),
    names: days.map((d) => d.stops.map((s) => s.name)),
    unplaced: (saved.config as { unplacedWanted?: Unplaced[] }).unplacedWanted,
    config: saved.config as Record<string, unknown>,
    data: complete.data as Record<string, unknown>,
  };
}

const zh = (name: string) => `${name}（中）`;

beforeAll(async () => {
  await prisma.user.create({ data: admin });
  fileDir = mkdtempSync(join(tmpdir(), "osm-wanted-"));
  const file = syntheticJapanFile();
  file.places.push({
    id: "n9001",
    name: "近郊名所",
    lat: TOKYO.lat + 25 / 111.2,
    lng: TOKYO.lng,
    categories: ["sights"],
    kind: { tourism: "attraction" },
  });
  // 大阪, for flying home from another city: 京都's places, moved there.
  const osaka = { lat: 34.6937, lng: 135.5023 };
  file.cities.push({
    id: "r9",
    place: "city",
    name: "大阪市",
    zh: "大阪市",
    ...osaka,
  });
  file.places.push(
    ...file.places
      .filter((p) => p.name.startsWith("京都テスト"))
      .map((p) => ({
        ...p,
        id: `n1${p.id.slice(1)}`,
        name: p.name.replace("京都", "大阪"),
        zh: p.zh?.replace("京都", "大阪"),
        lat: p.lat - KYOTO.lat + osaka.lat,
        lng: p.lng - KYOTO.lng + osaka.lng,
      })),
  );
  writeFileSync(join(fileDir, "jp-2026-12-17.json.br"), encodePlaceFile(file));
});

beforeEach(async () => {
  engine.outcome = "works";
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

describe("generate-stream with wanted places", () => {
  it("puts five open sights on a five-day Tokyo trip, all of them", async () => {
    const wantedPlaces = [
      "テスト名所3",
      "テスト名所22",
      "テスト美術館4",
      "テスト公園7",
      "近郊名所",
    ];
    const { names, unplaced, config, data } = await savedTrip({ wantedPlaces });
    for (const name of wantedPlaces)
      expect(
        names.flat().filter((n) => n === zh(name) || n === name),
      ).toHaveLength(1);
    expect(unplaced).toBeUndefined();
    expect(config.preferences).toMatchObject({ wantedPlaces });
    expect(data).not.toHaveProperty("wanted");
    expect(googleUrls).toEqual([]);
  });

  it("lists each name that isn't on the trip, with the reason and the place", async () => {
    const sights = Array.from({ length: 25 }, (_, i) => `テスト名所${i + 1}`);
    const { names, unplaced = [] } = await savedTrip({
      wantedPlaces: [
        "存在しない寺",
        "テストラーメン1",
        "清水寺",
        "テスト名所1",
        ...sights,
      ],
    });
    expect(unplaced).toEqual(
      expect.arrayContaining([
        { name: "存在しない寺", reason: "not_found" },
        {
          name: "テストラーメン1",
          reason: "not_a_sight",
          matched: zh("テストラーメン1"),
        },
        { name: "清水寺", reason: "off_route" },
      ]),
    );
    const noRoom = unplaced.filter((u) => u.reason === "no_room");
    expect(noRoom.length).toBeGreaterThan(0);
    for (const u of noRoom) expect(u.place?.placeId).toMatch(/^osm:n\d+$/);
    // Every one is in exactly one of the two.
    for (const name of sights) {
      const planned = names.flat().filter((n) => n === zh(name)).length;
      const listed = unplaced.filter((u) => u.name === name).length;
      expect(planned + listed).toBe(1);
    }
    expect(googleUrls).toEqual([]);
  });

  it("shows the names to the owner, not to someone reading the published trip", async () => {
    const { id } = await savedTrip({
      wantedPlaces: ["存在しない寺"],
      budget: "luxury",
    });
    const read = async () => {
      const res = await getItinerary(new Request("http://test"), {
        params: Promise.resolve({ id }),
      });
      return JSON.stringify((await res.json()).config);
    };
    expect(await read()).toContain("存在しない寺");
    await prisma.itinerary.update({ where: { id }, data: { isPublic: true } });
    signInAs(null);
    const shown = await read();
    expect(shown).not.toContain("存在しない寺");
    expect(shown).toContain("luxury");
  });

  it("adds nothing to a trip that names none", async () => {
    const { config } = await savedTrip({});
    expect(config).not.toHaveProperty("unplacedWanted");
  });
});

describe("generate-stream with the gaps left empty (留白)", () => {
  const post = (body: unknown) =>
    new Request("http://test", { method: "POST", body: JSON.stringify(body) });

  it("has only the wanted places, booked events, rides and lodging, in every city", async () => {
    const wantedPlaces = ["テスト名所3", "大阪テスト名所2", "近郊名所"];
    const { days, unplaced, warnings } = await savedTrip(
      {
        wantedPlaces,
        leaveGaps: true,
        fixedEvents: [
          {
            type: "concert",
            date: "2026-11-10",
            startTime: "19:00",
            venueName: "テスト名所9",
          },
        ],
      },
      "KIX",
    );
    expect(unplaced).toBeUndefined();
    const stops = days.flatMap((d) => d.stops);
    const chosen = stops.filter((s) => s.kind !== "transit" && !s.fixedEvent);
    expect(chosen.map((s) => s.name).sort()).toEqual(
      [zh("テスト名所3"), zh("大阪テスト名所2"), "近郊名所"].sort(),
    );
    expect(stops.filter((s) => s.fixedEvent)).toHaveLength(1);
    // The ride between the cities is there, alone on its day.
    const transit = days.filter((d) => d.isTransitDay);
    expect(transit).toHaveLength(1);
    expect(transit[0].stops.map((s) => s.kind)).toEqual(["transit"]);
    for (const day of days) expect(day.meals).toEqual({});
    for (const day of days.slice(0, -1))
      expect(day.accommodation?.name).toBeTruthy();
    expect(warnings).not.toContain("DAY_TOO_FEW_STOPS");
    expect(warnings).not.toContain("DAY_MISSING_MEALS");
    expect(googleUrls).toEqual([]);
  });

  it("saves a trip with nothing in it, which opens and takes a stop and a meal", async () => {
    const { id, days } = await savedTrip({ leaveGaps: true });
    expect(days).toHaveLength(5);
    expect(days.flatMap((d) => d.stops)).toEqual([]);
    const day = days[1];

    const opened = await getItinerary(new Request("http://test"), {
      params: Promise.resolve({ id }),
    });
    expect(opened.status).toBe(200);
    expect((await opened.json()).data.days).toHaveLength(5);

    const added = await stopsRoute.POST(
      post({
        itineraryId: id,
        stops: [
          {
            name: "テスト名所1",
            description: "",
            duration_minutes: 60,
            placeId: "osm:n1000",
            lat: TOKYO.lat,
            lng: TOKYO.lng,
          },
        ],
      }),
      { params: Promise.resolve({ dayId: day.id }) },
    );
    expect(added.status).toBe(200);

    // On a day still without stops, too: the pickers' real logic, which
    // calls no model.
    vi.stubEnv("MOCK_AI", "");
    const suggested = await suggestionsRoute.POST(post({ itineraryId: id }), {
      params: Promise.resolve({ dayId: days[2].id }),
    });
    expect((await suggested.json()).candidates[0].placeId).toMatch(/^osm:/);
    const params = Promise.resolve({ dayId: days[2].id, mealType: "lunch" });
    const offered = await mealRoute.POST(post({ itineraryId: id }), { params });
    expect(offered.status).toBe(200);
    const [meal] = (await offered.json()).candidates;
    expect(meal.placeId).toMatch(/^osm:/);
    const picked = await mealSelectRoute.POST(post({ itineraryId: id, meal }), {
      params,
    });
    expect(picked.status).toBe(200);

    const saved = await prisma.itinerary.findUniqueOrThrow({ where: { id } });
    const after = saved.days as unknown as SavedDay[];
    expect(after[1].stops.map((s) => s.name)).toEqual(["テスト名所1"]);
    expect(after[2].meals?.lunch?.name).toBe(meal.name);
    expect(googleUrls).toEqual([]);
  });
});

describe("generate-stream when a trip the traveler chose can't be planned", () => {
  const chosen: [string, TripPreferences][] = [
    ["wanted places", { wantedPlaces: ["テスト名所1"] }],
    ["the gaps left empty", { leaveGaps: true }],
  ];

  async function expectOnlyAnError(preferences: TripPreferences) {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const before = await prisma.itinerary.count();
    const events = await generate(preferences);
    expect(events.at(-1)).toMatchObject({
      type: "error",
      code: "chosen_trip_failed",
    });
    // The old flow's own events.
    expect(events.map((e) => e.type)).not.toContain("retry");
    expect(events.map((e) => e.type)).not.toContain("chunk");
    expect(await prisma.itinerary.count()).toBe(before);
    expect(googleUrls).toEqual([]);
  }

  it.each(chosen)(
    "asks for another try with %s when the place file can't be read",
    async (_, preferences) => {
      vi.stubEnv("OSM_PLACE_FILE_DIR", join(fileDir, "missing"));
      await expectOnlyAnError(preferences);
    },
  );

  it.each(chosen)(
    "asks for another try with %s when the engine gives up or throws",
    async (_, preferences) => {
      engine.outcome = "gives up";
      await expectOnlyAnError(preferences);
      engine.outcome = "throws";
      await expectOnlyAnError(preferences);
    },
  );

  it("still turns to the old flow for a trip without either", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    engine.outcome = "throws";
    const events = await generate({});
    // It has no mock reply, so MOCK_AI stops it at its own Claude call.
    expect(events.at(-1)).toMatchObject({ type: "error" });
    expect(events.at(-1)).not.toHaveProperty("code", "chosen_trip_failed");
    expect(events.at(-1)).toHaveProperty("requestId");
  });
});
