import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { signInAs } from "@tests/setup/mockAuth";
import { prisma, j } from "@/lib/db";

const { POST, DELETE } = await import("./route");
const { GET } = await import("@/app/api/v1/itinerary/[id]/route");
const { POST: restore } =
  await import("@/app/api/v1/itinerary/[id]/trash/[deletedStopId]/restore/route");

// Story: on the trip page the traveler puts a place from 還沒排進去 on a day,
// or swaps it for one of that day's sights (PLAN-017).

const stamp = Date.now();
const owner = { id: `wp-owner-${stamp}`, email: `wp-owner-${stamp}@e.com` };
const other = { id: `wp-other-${stamp}`, email: `wp-other-${stamp}@e.com` };
const id = `wp-trip-${stamp}`;

const place = (n: number) => ({
  placeId: `osm:n${n}`,
  name: `名所${n}（中）`,
  originalName: `名所${n}`,
  lat: 35.68,
  lng: 139.76,
  address: "東京都",
  types: ["museum"],
  openingHours: "Mo-Su 09:00-17:00",
  placeDescription: `介紹${n}`,
});
const stop = (sid: string, n: number, extra = {}) => ({
  id: sid,
  name: `景點${n}`,
  description: "",
  duration_minutes: 60,
  placeId: `osm:n${n}`,
  lat: 35.7,
  lng: 139.7,
  ...extra,
});

type Saved = {
  days: { stops: Record<string, unknown>[] }[];
  config: { unplacedWanted?: { name: string }[]; preferences?: unknown };
};
const saved = async () => {
  const { days, config } = await prisma.itinerary.findUniqueOrThrow({
    where: { id },
  });
  return { days, config } as unknown as Saved;
};
const listed = async () =>
  (await saved()).config.unplacedWanted?.map((u) => u.name);
const send = (
  handler: typeof POST,
  body: unknown,
  method = "POST",
): Promise<Response> =>
  handler(new Request("http://t", { method, body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });

beforeAll(async () => {
  await prisma.user.createMany({ data: [owner, other] });
});

beforeEach(async () => {
  signInAs(owner);
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("no request may leave");
    }),
  );
  await prisma.itinerary.deleteMany({ where: { id } });
  await prisma.itinerary.create({
    data: {
      id,
      userId: owner.id,
      title: "東京",
      placeSource: "osm",
      config: j({
        preferences: { budget: "luxury" },
        unplacedWanted: [
          { name: "名所1", reason: "no_room", place: place(1) },
          { name: "名所2", reason: "closed", place: place(2) },
          { name: "沒這個寺", reason: "not_found" },
        ],
      }),
      days: j([
        { id: "d1", day: 1, stops: [stop("s1", 11), stop("s2", 12)] },
        {
          id: "d2",
          day: 2,
          stops: [
            stop("s3", 13, { fixedEvent: { type: "concert" } }),
            { ...stop("s4", 14), kind: "transit" },
          ],
        },
      ]),
    },
  });
});

describe("還沒排進去", () => {
  it("adds a place at the end of a day and takes it off the list", async () => {
    const res = await send(POST, { name: "名所1", dayId: "d1" });
    expect(res.status).toBe(200);
    const { days, config } = await saved();
    expect(days[0].stops.map((s) => s.name)).toEqual([
      "景點11",
      "景點12",
      "名所1（中）",
    ]);
    expect(days[0].stops[2]).toMatchObject({
      placeId: "osm:n1",
      originalName: "名所1",
      openingHours: "Mo-Su 09:00-17:00",
      description: "介紹1",
    });
    expect(days[0].stops[2].duration_minutes).toBeGreaterThan(0);
    expect(config.unplacedWanted?.map((u) => u.name)).toEqual([
      "名所2",
      "沒這個寺",
    ]);
    expect(config.preferences).toEqual({ budget: "luxury" });
    // A second click adds nothing.
    const again = await send(POST, { name: "名所1", dayId: "d1" });
    expect(again.status).toBe(404);
    expect((await saved()).days[0].stops).toHaveLength(3);
  });

  it("swaps it for a sight, which can be brought back from the trash", async () => {
    const res = await send(POST, {
      name: "名所1",
      dayId: "d1",
      replaceStopId: "s1",
    });
    expect(res.status).toBe(200);
    expect((await saved()).days[0].stops.map((s) => s.name)).toEqual([
      "名所1（中）",
      "景點12",
    ]);
    const trash = await prisma.deletedStop.findMany({
      where: { itineraryId: id },
    });
    expect(trash).toHaveLength(1);
    const back = await restore(new Request("http://t", { method: "POST" }), {
      params: Promise.resolve({ id, deletedStopId: trash[0].id }),
    });
    expect(back.status).toBe(200);
    expect((await saved()).days[0].stops.map((s) => s.name)).toEqual([
      "景點11",
      "名所1（中）",
      "景點12",
    ]);
  });

  it("leaves the trip as it was when the swap can't be made", async () => {
    const before = await saved();
    const tries = [
      [{ name: "名所1", dayId: "d2", replaceStopId: "s3" }, 400],
      [{ name: "名所1", dayId: "d2", replaceStopId: "s4" }, 400],
      [{ name: "名所1", dayId: "d2", replaceStopId: "s1" }, 404],
      [{ name: "名所1", dayId: "d9" }, 404],
      [{ name: "沒這個寺", dayId: "d1" }, 400],
      [{ name: "名所1" }, 400],
    ] as const;
    for (const [body, status] of tries)
      expect((await send(POST, body)).status).toBe(status);
    expect(await saved()).toEqual(before);
    expect(await prisma.deletedStop.count({ where: { itineraryId: id } })).toBe(
      0,
    );
  });

  it("takes a name off the list, and drops the list with the last one", async () => {
    for (const name of ["沒這個寺", "名所1", "名所2"])
      expect((await send(DELETE, { name }, "DELETE")).status).toBe(200);
    const { config } = await saved();
    expect(config).not.toHaveProperty("unplacedWanted");
    const gone = await send(DELETE, { name: "名所1" }, "DELETE");
    expect(gone.status).toBe(404);
  });

  it("refuses anyone but the owner, on a published trip too", async () => {
    await prisma.itinerary.update({ where: { id }, data: { isPublic: true } });
    for (const user of [other, null]) {
      signInAs(user);
      const add = await send(POST, { name: "名所1", dayId: "d1" });
      expect([401, 404]).toContain(add.status);
      const remove = await send(DELETE, { name: "名所1" }, "DELETE");
      expect([401, 404]).toContain(remove.status);
    }
    expect(await listed()).toHaveLength(3);
    expect((await saved()).days[0].stops).toHaveLength(2);
  });

  it("doesn't list a place that got on the trip some other way", async () => {
    const { days } = await saved();
    days[1].stops.push(stop("s5", 2));
    await prisma.itinerary.update({ where: { id }, data: { days: j(days) } });
    const res = await GET(new Request("http://t"), {
      params: Promise.resolve({ id }),
    });
    const { config } = await res.json();
    expect(config.unplacedWanted.map((u: { name: string }) => u.name)).toEqual([
      "名所1",
      "沒這個寺",
    ]);
  });
});
