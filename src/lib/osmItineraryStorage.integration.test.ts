import { PrismaClient } from "@prisma/client";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { prisma, j } from "@/lib/db";
import { signInAs } from "@tests/setup/mockAuth";
import { purgeExpiredCoords } from "@/lib/coordsPurge";
import { COORDS_MAX_AGE_MS } from "@/lib/placeStorage";
import * as stopEnrichRoute from "@/app/api/v1/stops/[stopId]/enrich/route";
import * as accommodationEnrichRoute from "@/app/api/v1/days/[dayId]/accommodation/enrich/route";
import * as enrichAllRoute from "@/app/api/v1/itinerary/[id]/enrich-all-stops/route";

// Story: a Tokyo trip made from OpenStreetMap (PLAN-010, ADR-0024) keeps
// its places' names and coordinates wherever they're written: the trip,
// the trash and the candidate history. A month later the purge of Google
// coordinates leaves them, and the routes that look places up on Google
// don't send a request for this trip.

const plain = new PrismaClient();
const stamp = Date.now();
const owner = {
  id: `osm-owner-${stamp}`,
  email: `osm-owner-${stamp}@example.com`,
};
const itineraryId = `osm-trip-${stamp}`;
const dayId = `osm-day-${stamp}`;
const DAY = 24 * 60 * 60 * 1000;

const sensoji = {
  id: "s1",
  name: "淺草寺",
  originalName: "浅草寺",
  placeId: "osm:w123",
  lat: 35.7148,
  lng: 139.7967,
};
// A stop the traveler typed in: no place yet, the kind enrich would look up.
const typed = { id: "s2", name: "朋友家" };
const hotel = {
  name: "新宿格拉斯麗飯店",
  originalName: "ホテルグレイスリー新宿",
  area: "新宿",
  placeId: "osm:n456",
  lat: 35.6946,
  lng: 139.7017,
};

const post = (body: unknown) =>
  new Request("http://test", { method: "POST", body: JSON.stringify(body) });

async function rawJson(sql: Promise<{ value: string }[]>) {
  const rows = await sql;
  return JSON.parse(rows[0].value);
}

beforeAll(async () => {
  await prisma.user.create({ data: owner });
  await prisma.itinerary.create({
    data: {
      id: itineraryId,
      userId: owner.id,
      title: "東京",
      placeSource: "osm",
      config: j({}),
      days: j([
        {
          id: dayId,
          day: 1,
          stops: [sensoji, typed],
          meals: {},
          accommodation: { ...hotel, address: "x" },
        },
      ]),
    },
  });
});

const fetchSpy = vi.fn();
beforeEach(() => {
  signInAs(owner); // signed out after each test (tests/setup/mockAuth.ts)
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "integration-fake-key");
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await plain.$disconnect();
});

describe("an OpenStreetMap trip", () => {
  it("is stored with its source, and a trip made without one is Google's", async () => {
    expect(
      (await prisma.itinerary.findUnique({ where: { id: itineraryId } }))
        ?.placeSource,
    ).toBe("osm");
    const other = await prisma.itinerary.create({
      data: { userId: owner.id, title: "t", days: j([]), config: j({}) },
    });
    expect(other.placeSource).toBe("google");
  });

  it("keeps its places' names and coordinates in the trip, the trash and the candidate history", async () => {
    const [day] = await rawJson(
      plain.$queryRaw`SELECT days AS value FROM "Itinerary" WHERE id = ${itineraryId}`,
    );
    expect(day.stops[0]).toEqual(sensoji);
    expect(day.accommodation).toEqual(hotel);

    const trashed = await prisma.deletedStop.create({
      data: {
        itineraryId,
        dayId,
        dayNumber: 1,
        originalIndex: 0,
        stop: j(sensoji),
      },
    });
    expect(
      await rawJson(
        plain.$queryRaw`SELECT stop AS value FROM "DeletedStop" WHERE id = ${trashed.id}`,
      ),
    ).toEqual(sensoji);

    const log = await prisma.stopCandidateLog.create({
      data: {
        itineraryId,
        dayId,
        stopId: "s1",
        candidates: j([{ ...sensoji, isCurrent: true }]),
      },
    });
    const [candidate] = await rawJson(
      plain.$queryRaw`SELECT candidates AS value FROM "StopCandidateLog" WHERE id = ${log.id}`,
    );
    expect(candidate).toEqual({ ...sensoji, isCurrent: true });
  });

  it("still has its coordinates after the 30-day purge", async () => {
    await purgeExpiredCoords(
      plain,
      new Date(Date.now() + COORDS_MAX_AGE_MS + DAY),
    );
    const [day] = await rawJson(
      plain.$queryRaw`SELECT days AS value FROM "Itinerary" WHERE id = ${itineraryId}`,
    );
    expect(day.stops[0]).toMatchObject({ lat: sensoji.lat, lng: sensoji.lng });
    expect(day.accommodation).toMatchObject({ lat: hotel.lat, lng: hotel.lng });
  });

  it("isn't looked up on Google by the enrich routes", async () => {
    const stopRes = await stopEnrichRoute.POST(post({ itineraryId }), {
      params: Promise.resolve({ stopId: "s2" }),
    });
    expect(stopRes.status).toBe(409);

    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: {
        days: j([
          {
            id: dayId,
            day: 1,
            stops: [sensoji, typed],
            meals: {},
            accommodation: { area: "新宿" },
          },
        ]),
      },
    });
    const hotelRes = await accommodationEnrichRoute.POST(
      post({ itineraryId }),
      { params: Promise.resolve({ dayId }) },
    );
    expect(hotelRes.status).toBe(409);

    const allRes = await enrichAllRoute.POST(
      new Request("http://test", { method: "POST" }),
      {
        params: Promise.resolve({ id: itineraryId }),
      },
    );
    expect(await allRes.json()).toMatchObject({
      success: true,
      enriched: 0,
      cached: 0,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
