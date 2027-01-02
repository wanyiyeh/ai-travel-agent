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

import {
  syntheticJapanFile,
  syntheticTaiwanFile,
} from "@tests/fixtures/osmPlaceFile";
import { signInAs } from "@tests/setup/mockAuth";
import { prisma } from "@/lib/db";
import { mockGoogleResponse } from "@/lib/mockPlaces";
import { encodePlaceFile } from "@/lib/osm/placeFile";
import { clearLoadedPlaceFiles } from "@/lib/osm/placeFileStore";
import type { TripPreferences } from "@/lib/schemas";
import * as generateRoute from "@/app/api/v1/generate-stream/route";
import * as mealRoute from "@/app/api/v1/days/[dayId]/meals/[mealType]/regenerate/route";
import * as lodgingRoute from "@/app/api/v1/days/[dayId]/accommodation/regenerate/route";
import * as suggestionsRoute from "@/app/api/v1/days/[dayId]/stop-suggestions/route";
import * as addStopRoute from "@/app/api/v1/days/[dayId]/stops/route";
import * as transportRoute from "@/app/api/v1/days/[dayId]/recalculate-transport/route";
import * as restructureRoute from "@/app/api/v1/itinerary/[id]/restructure/route";
import * as chatRoute from "@/app/api/v1/itinerary/[id]/chat/route";

// Story: a domestic trip from Taipei to Tainan once Taiwan is turned on
// (PLAN-021, #786). Made, edited, given another city and talked about, it
// sends nothing to Google. With a pet, with Taiwan off or with the file
// unreadable it is Google's as before, and a trip saved from Google is
// still edited from Google.

const stamp = Date.now();
const owner = {
  id: `osm-domestic-${stamp}`,
  email: `osm-domestic-${stamp}@example.com`,
};
const domesticFlight = {
  tripType: "domestic",
  departureCity: "TW-TPE",
  arrivalCity: "TW-TNN",
  returnDepartureCity: "TW-TNN",
  departureDate: "2026-11-10",
  returnDate: "2026-11-13",
  homeDepartureTime: "08:00",
  homeArrivalTime: "20:00",
};
const tokyoFlight = {
  departureCity: "TPE",
  arrivalCity: "NRT",
  returnDepartureCity: "NRT",
  departureDate: "2026-11-10",
  returnDate: "2026-11-13",
};

type Item = { id?: string; placeId?: string; name?: string };
type SavedDay = {
  id: string;
  city?: string;
  stops: Item[];
  meals?: Record<string, Item | null>;
  accommodation?: Item;
};

let fileDir: string;
let urls: string[];
let refused: MockInstance<typeof console.error>;
let ipSuffix = 0;

const isGoogle = (url: string) => {
  const host = new URL(url).hostname;
  return host === "googleapis.com" || host.endsWith(".googleapis.com");
};

const post = (body: unknown) =>
  new Request("http://test", { method: "POST", body: JSON.stringify(body) });

/** Not one request to Google left the server, and none was turned away. */
function expectNoGoogle() {
  expect(urls.filter(isGoogle)).toEqual([]);
  expect(
    refused.mock.calls.filter((c) => String(c[0]).startsWith("[osm]")),
  ).toEqual([]);
}

async function makeTrip(
  flightInfo: Record<string, string>,
  preferences?: TripPreferences,
) {
  const res = await generateRoute.POST(
    new Request("http://test/api", {
      method: "POST",
      headers: { "x-forwarded-for": `198.51.100.${++ipSuffix}` },
      body: JSON.stringify({ flightInfo, preferences }),
    }),
  );
  const text = await res.text();
  const events = text
    .split("\n\n")
    .filter((c) => c.startsWith("data: "))
    .map((c) => JSON.parse(c.slice(6)) as { type: string; id?: string });
  expect(events.find((e) => e.type === "error")).toBeUndefined();
  const complete = events.find((e) => e.type === "complete");
  expect(complete?.id).toBeTruthy();
  return prisma.itinerary.findUniqueOrThrow({ where: { id: complete!.id! } });
}

async function daysOf(id: string): Promise<SavedDay[]> {
  const trip = await prisma.itinerary.findUniqueOrThrow({ where: { id } });
  return trip.days as unknown as SavedDay[];
}

const placeIdsOf = (days: SavedDay[]) =>
  days
    .flatMap((d) => [
      ...d.stops,
      ...Object.values(d.meals ?? {}),
      d.accommodation,
    ])
    .flatMap((i) => (i?.placeId ? [i.placeId] : []));

function expectFromFile(placeIds: string[]) {
  expect(placeIds.length).toBeGreaterThan(0);
  expect(placeIds.filter((id) => !/^osm:[nwr]\d+$/.test(id))).toEqual([]);
}

const candidateIds = async (res: Response) =>
  ((await res.json()) as { candidates: { placeId: string }[] }).candidates.map(
    (c) => c.placeId,
  );

beforeAll(async () => {
  await prisma.user.create({ data: owner });
  fileDir = mkdtempSync(join(tmpdir(), "osm-domestic-"));
  for (const file of [syntheticTaiwanFile(), syntheticJapanFile()])
    writeFileSync(
      join(fileDir, `${file.country}-${file.version}.json.br`),
      encodePlaceFile(file),
    );
});

beforeEach(async () => {
  await prisma.usageEvent.deleteMany({});
  clearLoadedPlaceFiles();
  signInAs(owner);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "integration-fake-key");
  vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP,TW");
  vi.stubEnv("OSM_PLACE_COUNTRIES", "");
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
      return isGoogle(url)
        ? mockGoogleResponse(url, init)
        : new Response("{}", { status: 404 });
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

describe("a domestic trip with Taiwan turned on", () => {
  it("is made, edited and given another city without one Google request", async () => {
    const trip = await makeTrip(domesticFlight);
    expect(trip.placeSource).toBe("osm");
    const made = await daysOf(trip.id);
    expectFromFile(placeIdsOf(made));
    expectNoGoogle();

    const itineraryId = trip.id;
    const dayId = made[1].id;
    vi.stubEnv("MOCK_AI", ""); // the pickers' real logic, which calls no model
    expectFromFile(
      await candidateIds(
        await mealRoute.POST(post({ itineraryId }), {
          params: Promise.resolve({ dayId, mealType: "lunch" }),
        }),
      ),
    );
    expectFromFile(
      await candidateIds(
        await lodgingRoute.POST(post({ itineraryId }), {
          params: Promise.resolve({ dayId }),
        }),
      ),
    );
    expectFromFile(
      await candidateIds(
        await suggestionsRoute.POST(post({ itineraryId }), {
          params: Promise.resolve({ dayId }),
        }),
      ),
    );
    vi.stubEnv("MOCK_AI", "1");
    const added = await addStopRoute.POST(
      post({ itineraryId, stopName: "台南測試博物館3" }),
      { params: Promise.resolve({ dayId }) },
    );
    expect(added.status).toBe(200);
    expectFromFile([(await added.json()).stop.placeId]);
    const legs = await transportRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ dayId }),
    });
    expect(legs.status).toBe(200);
    expectNoGoogle();

    const before = await daysOf(trip.id);
    const res = await restructureRoute.POST(
      post({
        cities: [
          {
            name: "台南",
            isNew: false,
            targetDays: before.length,
            keepDayIds: before.map((d) => d.id),
          },
          { name: "高雄", isNew: true, targetDays: 2 },
        ],
      }),
      { params: Promise.resolve({ id: trip.id }) },
    );
    expect(res.status).toBe(200);
    const after = await daysOf(trip.id);
    expect(after).toHaveLength(before.length + 2);
    expectFromFile(placeIdsOf(after));
    // The added days are Kaohsiung's (ids from 20000).
    expect(placeIdsOf(after).some((id) => /^osm:n2\d{4}$/.test(id))).toBe(true);
    expectNoGoogle();
  });

  it("sends nothing to Google for the domestic interests and a drive either", async () => {
    const trip = await makeTrip(domesticFlight, {
      transport: "drive",
      interests: ["night_market", "old_street", "hot_spring", "camping"],
    });
    expect(trip.placeSource).toBe("osm");
    expectFromFile(placeIdsOf(await daysOf(trip.id)));
    expectNoGoogle();
  });

  // Taiwan has no travel articles yet: the chat answers without them.
  it.each(["第一天有哪些地方", "台灣要給小費嗎"])(
    "answers 「%s」 in the chat",
    async (message) => {
      const trip = await makeTrip(domesticFlight);
      const res = await chatRoute.POST(post({ message }), {
        params: Promise.resolve({ id: trip.id }),
      });
      expect(res.status).toBe(200);
      const { messages } = (await res.json()) as {
        messages: { role: string; content: string }[];
      };
      expect(messages.at(-1)).toMatchObject({ role: "assistant" });
      expect(messages.at(-1)!.content).toBeTruthy();
      expectNoGoogle();
    },
  );
});

describe("trips that stay with Google", () => {
  it("makes a domestic trip with a pet from Google, and one abroad from the file", async () => {
    const pets: TripPreferences = { companions: ["pets"] };
    expect((await makeTrip(tokyoFlight, pets)).placeSource).toBe("osm");
    expectNoGoogle();
    expect((await makeTrip(domesticFlight, pets)).placeSource).toBe("google");
    expect(urls.some(isGoogle)).toBe(true);
  });

  it("makes a domestic trip from Google while no country is public", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "");
    expect((await makeTrip(domesticFlight)).placeSource).toBe("google");
    expect(urls.some(isGoogle)).toBe(true);
  });

  it("makes a domestic trip from Google while only other countries are open", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP");
    expect((await makeTrip(domesticFlight)).placeSource).toBe("google");
  });

  it("makes a domestic trip from Google when Taiwan's file can't be read", async () => {
    vi.stubEnv("OSM_PLACE_FILE_DIR", join(fileDir, "missing"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await makeTrip(domesticFlight)).placeSource).toBe("google");
    expect(urls.some(isGoogle)).toBe(true);
  });

  it("edits a domestic trip saved from Google with Google, after Taiwan is on", async () => {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "");
    const trip = await makeTrip(domesticFlight);
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", "JP,TW");
    vi.stubEnv("MOCK_AI", "");
    urls = [];
    const [first] = await daysOf(trip.id);
    const ids = await candidateIds(
      await mealRoute.POST(post({ itineraryId: trip.id }), {
        params: Promise.resolve({ dayId: first.id, mealType: "lunch" }),
      }),
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.some((id) => id.startsWith("osm:"))).toBe(false);
    expect(urls.some(isGoogle)).toBe(true);
  });
});
