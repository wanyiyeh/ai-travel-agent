import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signInAs } from "@tests/setup/mockAuth";
import { j, prisma } from "@/lib/db";
import type { Day, Stop } from "@/types/itinerary";
import type { UnplacedWanted } from "@/lib/wantedPlaces";

const { POST, DELETE } =
  await import("@/app/api/v1/itinerary/[id]/unplaced-wanted/route");
const { GET } = await import("@/app/api/v1/itinerary/[id]/route");
const restoreRoute =
  await import("@/app/api/v1/itinerary/[id]/trash/[deletedStopId]/restore/route");

// Story: a traveler puts a wanted place the trip was planned without on a day
// themselves (PLAN-017), and it's still so after a reload.

const stamp = Date.now();
const user = (who: string) => ({
  id: `unplaced-${who}-${stamp}`,
  email: `unplaced-${who}-${stamp}@example.com`,
});
const owner = user("owner");
const other = user("other");

const stop = (id: string, over: Partial<Stop> = {}): Stop => ({
  id,
  name: id,
  description: "",
  duration_minutes: 60,
  time_of_day: "afternoon",
  placeId: `osm:n${id.length}00`,
  lat: 35.6,
  lng: 139.7,
  ...over,
});
const temple = {
  placeId: "osm:n7",
  name: "淺草寺",
  lat: 35.71,
  lng: 139.79,
  address: "",
  types: ["place_of_worship"],
  placeDescription: "東京最古老的寺院。",
};
const list: UnplacedWanted[] = [
  { name: "浅草寺", reason: "no_room", place: temple },
  { name: "存在しない寺", reason: "not_found" },
];
let id: string;

beforeAll(async () => {
  await prisma.user.createMany({ data: [owner, other] });
});
afterAll(async () => {
  await prisma.user.deleteMany({
    where: { id: { in: [owner.id, other.id] } },
  });
});

beforeEach(async () => {
  signInAs(owner);
  const days = [
    {
      id: "d1",
      day: 1,
      stops: [
        stop("a"),
        stop("show", { fixedEvent: {} as Stop["fixedEvent"] }),
      ],
    },
    { id: "d2", day: 2, stops: [stop("trip")], isLocked: true },
  ];
  const trip = await prisma.itinerary.create({
    data: {
      title: "t",
      userId: owner.id,
      placeSource: "osm",
      days: j(days),
      config: j({ currency: "JPY", unplacedWanted: list }),
    },
  });
  id = trip.id;
});

const params = () => ({ params: Promise.resolve({ id }) });
const send = (handler: typeof POST, body: unknown) =>
  handler(
    new Request("http://test", { method: "POST", body: JSON.stringify(body) }),
    params(),
  );
/** What a reload of the page gets. */
async function reload() {
  const res = await GET(new Request("http://test"), params());
  const body = await res.json();
  return {
    config: body.config as Record<string, unknown>,
    days: body.data.days as Day[],
  };
}
const add = (over: Record<string, unknown> = {}) =>
  send(POST, { name: "浅草寺", dayId: "d1", ...over });

describe("adding a wanted place that wasn't planned", () => {
  it("puts it at the end of the day and off the list", async () => {
    expect((await add()).status).toBe(200);
    const { days, config } = await reload();
    expect(days[0].stops.map((s) => s.name)).toEqual(["a", "show", "淺草寺"]);
    expect(days[0].stops[2]).toMatchObject({
      placeId: "osm:n7",
      description: "東京最古老的寺院。",
    });
    expect(config).toEqual({ currency: "JPY", unplacedWanted: [list[1]] });
    expect(await prisma.deletedStop.count({ where: { itineraryId: id } })).toBe(
      0,
    );
    // Pressed again, from a page that hasn't reloaded.
    expect((await add()).status).toBe(404);
    expect((await reload()).days[0].stops).toHaveLength(3);
  });

  it("takes a stop's place, which can be brought back from the trash", async () => {
    expect((await add({ replaceStopId: "a" })).status).toBe(200);
    const { days, config } = await reload();
    expect(days[0].stops.map((s) => s.name)).toEqual(["淺草寺", "show"]);
    expect(config.unplacedWanted).toEqual([list[1]]);
    const [trashed] = await prisma.deletedStop.findMany({
      where: { itineraryId: id },
    });
    expect(trashed).toMatchObject({ dayId: "d1", dayNumber: 1 });
    await restoreRoute.POST(new Request("http://test", { method: "POST" }), {
      params: Promise.resolve({ id, deletedStopId: trashed.id }),
    });
    expect((await reload()).days[0].stops.map((s) => s.name)).toEqual([
      "a",
      "淺草寺",
      "show",
    ]);
  });

  it.each([
    ["a name nothing was found for", { name: "存在しない寺" }, 400],
    ["a name that isn't on the list", { name: "別的" }, 404],
    ["a booked event's place", { replaceStopId: "show" }, 400],
    ["the place of a stop that's gone", { replaceStopId: "gone" }, 404],
    ["the place of a stop on another day", { replaceStopId: "trip" }, 404],
    ["a day spent whole out of town", { dayId: "d2" }, 400],
    ["a day that's gone", { dayId: "d9" }, 404],
  ])("refuses %s and changes nothing", async (_, body, status) => {
    const before = await reload();
    expect((await add(body)).status).toBe(status);
    expect(await reload()).toEqual(before);
    expect(await prisma.deletedStop.count({ where: { itineraryId: id } })).toBe(
      0,
    );
  });

  it("refuses a place that got onto the trip another way", async () => {
    const days = [{ id: "d1", day: 1, stops: [stop("x", temple)] }];
    await prisma.itinerary.update({ where: { id }, data: { days: j(days) } });
    expect((await add()).status).toBe(409);
  });
});

it("takes a name off the list, and the list with the last one", async () => {
  await send(DELETE, { name: "存在しない寺" });
  expect((await reload()).config.unplacedWanted).toEqual([list[0]]);
  await send(DELETE, { name: "浅草寺" });
  expect((await reload()).config).toEqual({ currency: "JPY" });
});

it("refuses anyone but the owner, on a published trip too", async () => {
  const before = await reload();
  await prisma.itinerary.update({ where: { id }, data: { isPublic: true } });
  for (const [who, status] of [
    [other, 404],
    [null, 401],
  ] as const) {
    signInAs(who);
    expect((await add()).status).toBe(status);
    expect((await send(DELETE, { name: "浅草寺" })).status).toBe(status);
  }
  signInAs(owner);
  expect(await reload()).toEqual(before);
});
