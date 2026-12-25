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
  type MockInstance,
} from "vitest";

import { KYOTO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { signInAs } from "@tests/setup/mockAuth";
import { prisma, j } from "@/lib/db";
import { buildChangePlan } from "@/lib/chat/changePlan";
import { encodePlaceFile } from "@/lib/osm/placeFile";
import { clearLoadedPlaceFiles } from "@/lib/osm/placeFileStore";
import {
  OSM_NEW_CITY_LIMIT,
  OSM_PLACES_UNAVAILABLE,
} from "@/lib/osm/itinerarySources";
import * as generateRoute from "@/app/api/v1/generate-stream/route";
import * as mealRoute from "@/app/api/v1/days/[dayId]/meals/[mealType]/regenerate/route";
import * as lodgingRoute from "@/app/api/v1/days/[dayId]/accommodation/regenerate/route";
import * as suggestionsRoute from "@/app/api/v1/days/[dayId]/stop-suggestions/route";
import * as addStopRoute from "@/app/api/v1/days/[dayId]/stops/route";
import * as transportRoute from "@/app/api/v1/days/[dayId]/recalculate-transport/route";
import * as restructureRoute from "@/app/api/v1/itinerary/[id]/restructure/route";
import * as chatRoute from "@/app/api/v1/itinerary/[id]/chat/route";
import * as proposalRoute from "@/app/api/v1/itinerary/[id]/chat/proposals/[proposalId]/route";
import * as stopRoute from "@/app/api/v1/stops/[stopId]/route";
import * as restoreRoute from "@/app/api/v1/itinerary/[id]/trash/[deletedStopId]/restore/route";

// Story: an admin made a Tokyo trip from OpenStreetMap (PLAN-010) and now
// edits it: another restaurant, another hotel, more stops, a stop typed in,
// the day's legs again, a chat change, a stop back from the trash. Each edit
// searches the trip's own place file and sends nothing to Google, even
// after OSM is turned off for new trips. A city the file doesn't have can't
// be added, and with the file gone the edits say so instead of asking
// Google.

vi.mock("@/lib/exchangeRate", () => ({
  getTwdRates: async () => ({ TWD: 1, JPY: 0.21 }),
}));

const stamp = Date.now();
const owner = {
  id: `osm-edit-${stamp}`,
  email: `osm-edit-${stamp}@example.com`,
};
const flightInfo = {
  departureCity: "TPE",
  arrivalCity: "NRT",
  returnDepartureCity: "NRT",
  departureDate: "2026-11-10",
  returnDate: "2026-11-13",
};

type Item = {
  id?: string;
  placeId?: string;
  name?: string;
  originalName?: string;
};
type SavedDay = {
  id: string;
  day: number;
  stops: Item[];
  meals?: Record<string, Item>;
};

let fileDir: string;
let itineraryId: string;
let urls: string[];
let refused: MockInstance<typeof console.error>;

const isHost = (url: string, domain: string) => {
  const host = new URL(url).hostname;
  return host === domain || host.endsWith(`.${domain}`);
};

const post = (body: unknown) =>
  new Request("http://test", { method: "POST", body: JSON.stringify(body) });

function stubNetwork() {
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      urls.push(
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      );
      return new Response("{}", { status: 404 });
    }),
  );
  const error = console.error.bind(console);
  refused = vi
    .spyOn(console, "error")
    .mockImplementation((...args: unknown[]) => {
      if (!String(args[0]).startsWith("[osm]")) error(...args);
    });
}

/** Not one request to Google left the server, and none was turned away. */
function expectNoGoogle() {
  expect(urls.filter((u) => isHost(u, "googleapis.com"))).toEqual([]);
  expect(
    refused.mock.calls.filter((c) => String(c[0]).startsWith("[osm]")),
  ).toEqual([]);
}

async function days(): Promise<SavedDay[]> {
  const trip = await prisma.itinerary.findUniqueOrThrow({
    where: { id: itineraryId },
  });
  return trip.days as unknown as SavedDay[];
}

const allOsm = (items: { placeId?: string }[]) =>
  items.every((i) => /^osm:[nwr]\d+$/.test(i.placeId ?? ""));

beforeAll(async () => {
  await prisma.user.create({ data: owner });
  fileDir = mkdtempSync(join(tmpdir(), "osm-edit-"));
  writeFileSync(
    join(fileDir, "jp-2026-12-17.json.br"),
    encodePlaceFile(syntheticJapanFile()),
  );

  // The trip itself, made the way an admin makes one.
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "integration-fake-key");
  vi.stubEnv("ADMIN_EMAILS", owner.email);
  vi.stubEnv("OSM_PLACE_COUNTRIES", "JP");
  vi.stubEnv("OSM_PLACE_FILE_DIR", fileDir);
  signInAs(owner);
  stubNetwork();
  await prisma.usageEvent.deleteMany({});
  const res = await generateRoute.POST(
    new Request("http://test/api", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.160" },
      body: JSON.stringify({ flightInfo }),
    }),
  );
  const complete = (await res.text())
    .split("\n\n")
    .filter((c) => c.startsWith("data: "))
    .map((c) => JSON.parse(c.slice(6)) as { type: string; id?: string })
    .find((e) => e.type === "complete");
  if (!complete?.id) throw new Error("the OSM trip was not made");
  itineraryId = complete.id;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await prisma.usageEvent.deleteMany({});
  clearLoadedPlaceFiles();
  signInAs(owner);
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "integration-fake-key");
  vi.stubEnv("OSM_PLACE_FILE_DIR", fileDir);
  // Turned off for new trips: a saved OSM trip still edits from OSM.
  vi.stubEnv("OSM_PLACE_COUNTRIES", "");
  stubNetwork();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("editing an OpenStreetMap trip", () => {
  it("offers other restaurants from the file", async () => {
    vi.stubEnv("MOCK_AI", ""); // the pickers' real logic, which calls no model
    const [first] = await days();
    const res = await mealRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ dayId: first.id, mealType: "lunch" }),
    });
    const { candidates } = await res.json();
    expect(candidates.length).toBeGreaterThan(0);
    expect(allOsm(candidates)).toBe(true);
    expectNoGoogle();
  });

  it("offers other hotels from the file", async () => {
    vi.stubEnv("MOCK_AI", "");
    const [first] = await days();
    const res = await lodgingRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ dayId: first.id }),
    });
    const { candidates } = await res.json();
    expect(candidates.length).toBeGreaterThan(0);
    expect(allOsm(candidates)).toBe(true);
    expectNoGoogle();
  });

  it("suggests more stops from the file", async () => {
    vi.stubEnv("MOCK_AI", "");
    const [, second] = await days();
    const res = await suggestionsRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ dayId: second.id }),
    });
    const { candidates } = await res.json();
    expect(candidates.length).toBeGreaterThan(0);
    expect(allOsm(candidates)).toBe(true);
    expectNoGoogle();
  });

  it("swaps a stop for a suggestion with the new place's local name and details (#479)", async () => {
    vi.stubEnv("MOCK_AI", "");
    // The old place's hours must not stay on the new one.
    const before = await days();
    const old = before[1].stops.find((s) => s.originalName)!;
    Object.assign(old, { openingHours: "Mo-Su 09:00-17:00" });
    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: { days: j(before) },
    });
    const second = before[1];
    const res = await suggestionsRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ dayId: second.id }),
    });
    const { candidates } = await res.json();
    // A sight's fame (up to 10) isn't a rating: none reaches the picker,
    // which would show it as stars and send it back (#482).
    expect(
      candidates.every((c: { rating?: number | null }) => c.rating == null),
    ).toBe(true);
    const pick = candidates.find(
      (c: Item) => c.originalName && c.originalName !== old.originalName,
    );
    const patch = await stopRoute.PATCH(
      new Request("http://test", {
        method: "PATCH",
        // The candidate as the picker sends it (#482).
        body: JSON.stringify({ itineraryId, ...pick }),
      }),
      { params: Promise.resolve({ stopId: old.id! }) },
    );
    expect(patch.status).toBe(200);
    const swapped = (await days())[1].stops.find((s) => s.id === old.id);
    expect(swapped?.originalName).toBe(pick.originalName);
    expect(swapped).not.toHaveProperty("openingHours");
    expectNoGoogle();
  });

  it("finds a stop typed in by name in the file", async () => {
    const [first] = await days();
    const res = await addStopRoute.POST(
      post({ itineraryId, stopName: "テスト美術館3" }),
      {
        params: Promise.resolve({ dayId: first.id }),
      },
    );
    expect(res.status).toBe(200);
    const { stop } = await res.json();
    expect(stop.placeId).toMatch(/^osm:n\d+$/);
    expectNoGoogle();
  });

  it("estimates the day's legs again", async () => {
    const [first] = await days();
    const res = await transportRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ dayId: first.id }),
    });
    expect(res.status).toBe(200);
    expectNoGoogle();
  });

  it("answers in the chat", async () => {
    const res = await chatRoute.POST(post({ message: "第一天有哪些地方" }), {
      params: Promise.resolve({ id: itineraryId }),
    });
    expect(res.status).toBe(200);
    expectNoGoogle();
  });

  // PLAN-012 (ADR-0036): the mock looks day 1's first stop up with the real
  // get_place, which reads only the saved trip.
  it("answers a question about a place from the trip's own fields", async () => {
    const res = await chatRoute.POST(post({ message: "第1天第1站幾點開" }), {
      params: Promise.resolve({ id: itineraryId }),
    });
    expect(res.status).toBe(200);
    const { messages } = (await res.json()) as {
      messages: { role: string; content: string }[];
    };
    expect(messages.at(-1)?.content).toContain("照地點資料回答");
    expectNoGoogle();
  });

  it("picks a new restaurant from the file when a chat change is confirmed", async () => {
    vi.stubEnv("MOCK_AI", "");
    const current = await days();
    const built = buildChangePlan(current, [
      {
        action: "replace_meal",
        dayNumber: 1,
        mealType: "lunch",
        request: null,
      },
    ]);
    if (!built.ok) throw new Error(built.problem);
    const message = await prisma.chatMessage.create({
      data: {
        itineraryId,
        role: "assistant",
        category: "edit",
        content: "r",
        proposals: {
          create: [{ action: "change_plan", params: j(built.params) }],
        },
      },
      include: { proposals: true },
    });
    const res = await proposalRoute.POST(post({ decision: "confirm" }), {
      params: Promise.resolve({
        id: itineraryId,
        proposalId: message.proposals[0].id,
      }),
    });
    expect(res.status).toBe(200);
    const [first] = await days();
    expect(first.meals?.lunch?.placeId).toMatch(/^osm:n\d+$/);
    // The new restaurant's local name and details, not the old one's (#479).
    expect(first.meals?.lunch?.originalName).toMatch(/^テスト/);
    expectNoGoogle();
  });

  // ADR-0048: found when the plan is made, shown on the card, and exactly
  // that place goes on the trip.
  it("adds the place a chat message described, as the card showed it", async () => {
    const params = Promise.resolve({ id: itineraryId });
    const asked = await chatRoute.POST(
      post({ message: "第一天加一個室內的景點" }),
      { params },
    );
    expect(asked.status).toBe(200);
    const { messages } = (await asked.json()) as {
      messages: {
        proposals: {
          id: string;
          params: {
            steps: { params: { picked?: { placeId: string; name: string } } }[];
          };
        }[];
      }[];
    };
    const [proposal] = messages.at(-1)!.proposals;
    const picked = proposal.params.steps[0].params.picked;
    expect(picked?.placeId).toMatch(/^osm:n\d+$/);

    const res = await proposalRoute.POST(post({ decision: "confirm" }), {
      params: Promise.resolve({ id: itineraryId, proposalId: proposal.id }),
    });
    expect(res.status).toBe(200);
    const [first] = await days();
    expect(first.stops.at(-1)).toMatchObject({
      placeId: picked!.placeId,
      name: picked!.name,
    });
    expectNoGoogle();
  });

  it("brings a stop back from the trash with its name", async () => {
    const [first] = await days();
    const stop = first.stops.find((s) => s.placeId);
    const del = await stopRoute.DELETE(
      new Request("http://test", {
        method: "DELETE",
        body: JSON.stringify({ itineraryId }),
      }),
      {
        params: Promise.resolve({ stopId: stop!.id! }),
      },
    );
    expect(del.status).toBe(200);
    const trashed = await prisma.deletedStop.findFirstOrThrow({
      where: { itineraryId },
      orderBy: { deletedAt: "desc" },
    });
    const res = await restoreRoute.POST(
      new Request("http://test", { method: "POST" }),
      {
        params: Promise.resolve({ id: itineraryId, deletedStopId: trashed.id }),
      },
    );
    expect((await res.json()).stop).toMatchObject({
      placeId: stop!.placeId,
      name: stop!.name,
    });
    expectNoGoogle();
  });

  it("makes a day added to Tokyo from the file", async () => {
    const before = await days();
    const res = await restructureRoute.POST(
      post({
        cities: [
          {
            name: "東京",
            isNew: false,
            targetDays: before.length + 1,
            keepDayIds: before.map((d) => d.id),
          },
        ],
      }),
      { params: Promise.resolve({ id: itineraryId }) },
    );
    expect(res.status).toBe(200);
    const after = await days();
    expect(after).toHaveLength(before.length + 1);
    const items = after
      .flatMap((d) => [...d.stops, ...Object.values(d.meals ?? {})])
      .filter((i) => i.placeId);
    expect(allOsm(items)).toBe(true);
    expectNoGoogle();
  });

  it("can't add a city its file doesn't have", async () => {
    const res = await restructureRoute.POST(
      post({
        cities: [
          { name: "東京", isNew: false, targetDays: 3 },
          { name: "Bangkok", isNew: true, targetDays: 1 },
        ],
      }),
      { params: Promise.resolve({ id: itineraryId }) },
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(OSM_NEW_CITY_LIMIT);
    expectNoGoogle();
  });

  it("plans a new city's must-see place as an ordinary stop, and says which it couldn't (ADR-0037)", async () => {
    const before = await days();
    const kiyomizu = {
      placeId: "osm:w8900",
      name: "清水寺",
      originalName: "清水寺",
      lat: KYOTO.lat - 0.017,
      lng: KYOTO.lng + 0.017,
      types: ["tourist_attraction", "place_of_worship"],
      openingHours: "06:00-18:00",
    };
    const neverOpen = {
      ...kiyomizu,
      placeId: "osm:n8901",
      name: "閉館中の館",
      openingHours: "Mo-Su off",
    };
    const res = await restructureRoute.POST(
      post({
        cities: [
          {
            name: "東京",
            isNew: false,
            targetDays: before.length - 1,
            keepDayIds: before.slice(0, -1).map((d) => d.id),
          },
          {
            name: "京都",
            isNew: true,
            targetDays: 3,
            mustSee: [kiyomizu, neverOpen],
          },
        ],
      }),
      { params: Promise.resolve({ id: itineraryId }) },
    );
    expect(res.status).toBe(200);
    const { warnings } = (await res.json()) as { warnings: string[] };
    // Only the place closed every day is left out.
    expect(warnings.filter((w) => w.includes("沒有排進"))).toEqual([
      expect.stringContaining("「閉館中の館」沒有排進京都的行程"),
    ]);

    const after = await days();
    const day = after.find((d) =>
      d.stops.some((s) => s.placeId === kiyomizu.placeId),
    );
    expect(day).toBeDefined();
    const stop = day!.stops.find(
      (s) => s.placeId === kiyomizu.placeId,
    ) as Item & {
      duration_minutes?: number;
    };
    expect(stop.duration_minutes).toBeLessThan(480);
    expect(day!.stops.length).toBeGreaterThan(1);
    expect((day as SavedDay & { isLocked?: boolean }).isLocked).not.toBe(true);
    expect(allOsm(day!.stops)).toBe(true);
    expectNoGoogle();
  });

  it("adds a city from the chat with the sight the traveler named (ADR-0037)", async () => {
    const res = await chatRoute.POST(
      post({ message: "加京都3天，想去清水寺" }),
      { params: Promise.resolve({ id: itineraryId }) },
    );
    expect(res.status).toBe(200);
    const { messages } = (await res.json()) as {
      messages: {
        proposals: {
          id: string;
          params: { cityPreview?: { mustSee?: string[] }[] };
        }[];
      }[];
    };
    const [proposal] = messages.at(-1)!.proposals;
    expect(proposal.params.cityPreview?.[0].mustSee).toEqual(["清水寺"]);

    const confirmed = await proposalRoute.POST(post({ decision: "confirm" }), {
      params: Promise.resolve({ id: itineraryId, proposalId: proposal.id }),
    });
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).not.toHaveProperty("notes");
    const kyotoDays = (await days()).slice(0, 3);
    const stops = kyotoDays.flatMap((d) => d.stops);
    expect(stops.map((s) => s.placeId)).toContain("osm:n8950");
    expectNoGoogle();
  });

  it("takes must-see places only for a new city", async () => {
    const before = await days();
    const res = await restructureRoute.POST(
      post({
        cities: [
          {
            name: "東京",
            isNew: false,
            targetDays: before.length,
            keepDayIds: before.map((d) => d.id),
            mustSee: [
              {
                placeId: "osm:n1000",
                name: "テスト名所1",
                lat: 35.68,
                lng: 139.77,
              },
            ],
          },
        ],
      }),
      { params: Promise.resolve({ id: itineraryId }) },
    );
    expect(res.status).toBe(400);
  });

  it("says the places can't be loaded, rather than asking Google, when the file is gone", async () => {
    vi.stubEnv("OSM_PLACE_FILE_DIR", join(fileDir, "missing"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const [first] = await days();
    const res = await mealRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ dayId: first.id, mealType: "lunch" }),
    });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe(OSM_PLACES_UNAVAILABLE);
    expectNoGoogle();
  });
});
