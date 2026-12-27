import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { prisma, j } from "@/lib/db";
import { signInAs } from "@tests/setup/mockAuth";
import { SHINJUKU, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { estimateTravelTimeSource } from "@/lib/estimateTravelTimeSource";
import { createOsmPlaceSource } from "@/lib/osm/osmPlaceSource";
import { PICKER_REQUEST_MAX_LENGTH } from "@/lib/inputLimits";
import { buildChangePlan, type ChangePlanParams } from "@/lib/chat/changePlan";
import { QUOTAS } from "@/lib/quota";
import type { PlaceSource } from "@/lib/placeSource";

// Story: 「其他」 on a change plan's card (PLAN-018, #663). The traveler types
// another wish and the same card gets new places for that one step, for one
// chat message; finding nothing changes and charges nothing. A card the trip
// has moved past turns stale, and a search and a confirm at the same moment
// never overwrite each other. Meals are matched in code, so no model runs.

const restaurants = (cuisine: string, idStart: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `n${idStart + i}`,
    name: `${cuisine}${i + 1}`,
    zh: `${cuisine}${i + 1}`,
    lat: SHINJUKU.lat + (i + 1) / 10000,
    lng: SHINJUKU.lng,
    categories: ["restaurants" as const],
    kind: { amenity: "restaurant" },
    tags: { cuisine },
  }));
const osm = createOsmPlaceSource([
  {
    ...syntheticJapanFile(),
    places: [...restaurants("ramen", 100, 4), ...restaurants("sushi", 200, 4)],
  },
]);

/** Runs in the middle of the next search, before it finds anything. */
let duringSearch: (() => Promise<unknown>) | undefined;
/** Set to make the next search fail as a broken upstream would. */
let searchError: Error | undefined;
const place: PlaceSource = {
  ...osm,
  nearby: async (input) => {
    const run = duringSearch;
    duringSearch = undefined;
    await run?.();
    if (searchError) throw searchError;
    return osm.nearby(input);
  },
};
vi.mock("@/lib/osm/itinerarySources", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/osm/itinerarySources")>()),
  loadItinerarySources: async () => ({
    place,
    travel: estimateTravelTimeSource,
  }),
}));

const proposalRoute =
  await import("@/app/api/v1/itinerary/[id]/chat/proposals/[proposalId]/route");

const stamp = Date.now();
const owner = {
  id: `ps-owner-${stamp}`,
  email: `ps-owner-${stamp}@example.com`,
  // Past the first days' lower chat limit.
  createdAt: new Date(stamp - 30 * 24 * 60 * 60 * 1000),
};
const stranger = {
  id: `ps-stranger-${stamp}`,
  email: `ps-stranger-${stamp}@example.com`,
};
const itineraryId = `ps-trip-${stamp}`;

const startDays = () => [
  {
    id: "d1",
    day: 1,
    stops: [
      { id: "s1", name: "一", ...SHINJUKU },
      { id: "s2", name: "二", ...SHINJUKU },
    ],
    meals: {},
  },
];

const shop = (n: number) => ({ placeId: `osm:n${n}`, name: `ramen${n - 99}` });

/** Step 0 removes a stop; step 1 found ramen for lunch, step 2 for dinner. */
async function plan(): Promise<{ id: string; params: ChangePlanParams }> {
  const meal = (mealType: "lunch" | "dinner") => ({
    action: "replace_meal" as const,
    dayNumber: 1,
    mealType,
    request: "拉麵",
  });
  const built = buildChangePlan(startDays(), [
    { action: "remove_stop", dayNumber: 1, stopNumber: 2 },
    meal("lunch"),
    meal("dinner"),
  ]);
  if (!built.ok) throw new Error(built.problem);
  const [remove, lunch, dinner] = built.params.steps;
  const params = {
    ...built.params,
    steps: [
      remove,
      {
        ...lunch,
        params: { ...lunch.params, picked: shop(100), options: [shop(100)] },
      },
      {
        ...dinner,
        params: {
          ...dinner.params,
          picked: shop(101),
          options: [shop(101), shop(102)],
        },
      },
    ],
  } as ChangePlanParams;
  const message = await prisma.chatMessage.create({
    data: {
      itineraryId,
      role: "assistant",
      category: "trip",
      content: "r",
      proposals: { create: [{ action: "change_plan", params: j(params) }] },
    },
    include: { proposals: true },
  });
  return { id: message.proposals[0].id, params };
}

const send = (proposalId: string, body: unknown) =>
  proposalRoute.POST(
    new Request("http://test", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: itineraryId, proposalId }) },
  );
const search = (id: string, request: string, step = 2) =>
  send(id, { decision: "search", step, request });

const card = async (id: string) => {
  const row = await prisma.chatProposal.findUniqueOrThrow({ where: { id } });
  return {
    status: row.status,
    params: JSON.parse(row.params) as ChangePlanParams,
  };
};
const chats = () =>
  prisma.usageEvent.count({ where: { userId: owner.id, kind: "chat" } });
const optionIds = (params: ChangePlanParams, step: number) =>
  (
    params.steps[step].params as unknown as {
      options: { placeId: string }[];
    }
  ).options.map((o) => o.placeId);
const savedDinner = async () => {
  const row = await prisma.itinerary.findUniqueOrThrow({
    where: { id: itineraryId },
  });
  const [day] = row.days as unknown as {
    meals: { dinner?: { placeId: string } };
  }[];
  return day.meals.dinner?.placeId;
};

beforeAll(async () => {
  await prisma.user.createMany({ data: [owner, stranger] });
  await prisma.itinerary.create({
    data: {
      id: itineraryId,
      userId: owner.id,
      title: "東京",
      placeSource: "osm",
      config: j({}),
      days: j(startDays()),
    },
  });
});

afterAll(async () => {
  await prisma.user.deleteMany({
    where: { id: { in: [owner.id, stranger.id] } },
  });
});

beforeEach(async () => {
  duringSearch = undefined;
  searchError = undefined;
  await prisma.usageEvent.deleteMany({ where: { userId: owner.id } });
  await prisma.chatMessage.deleteMany({ where: { itineraryId } });
  await prisma.itinerary.update({
    where: { id: itineraryId },
    data: { days: j(startDays()) },
  });
  signInAs(owner);
});

describe("searching one step of a change plan again", () => {
  it("puts the new places on the same card, leaves the other steps, and counts one message", async () => {
    const { id, params } = await plan();
    const res = await search(id, " 壽司 ");
    expect(res.status).toBe(200);
    const body = await res.json();
    const after = await card(id);
    expect(body).toMatchObject({
      status: "pending",
      allowance: { remaining: QUOTAS.chat.userPerDay - 1 },
    });
    expect(body.params).toEqual(after.params);
    expect(after.status).toBe("pending");
    expect(after.params.steps.slice(0, 2)).toEqual(params.steps.slice(0, 2));
    expect(after.params.baseline).toEqual(params.baseline);
    const dinner = after.params.steps[2].params as unknown as {
      request: string;
      picked: { placeId: string };
    };
    expect(dinner.request).toBe("壽司");
    const ids = optionIds(after.params, 2);
    expect(ids).toHaveLength(3);
    expect(ids.every((p) => /^osm:n20\d$/.test(p))).toBe(true);
    expect(dinner.picked.placeId).toBe(ids[0]);
    expect(await chats()).toBe(1);

    const confirmed = await send(id, {
      decision: "confirm",
      choices: [{ step: 2, placeId: ids[1] }],
    });
    expect(confirmed.status).toBe(200);
    expect(await savedDinner()).toBe(ids[1]);
  });

  it("never lists a place another step has", async () => {
    const { id } = await plan();
    expect((await search(id, "拉麵")).status).toBe(200);
    expect(optionIds((await card(id)).params, 2)).not.toContain("osm:n100");
  });

  it("keeps the card and charges nothing when no place fits", async () => {
    const { id, params } = await plan();
    const res = await search(id, "披薩");
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({
      code: "no_match",
      error: expect.stringContaining("請在下方輸入"),
    });
    expect(await card(id)).toEqual({ status: "pending", params });
    expect(await chats()).toBe(0);
  });

  it("keeps the card and charges nothing when the search breaks", async () => {
    const { id, params } = await plan();
    searchError = new Error("internal detail");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await search(id, "壽司");
    log.mockRestore();
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("internal detail");
    expect(await card(id)).toEqual({ status: "pending", params });
    expect(await chats()).toBe(0);
  });

  it("turns the card stale when a day it touches changed", async () => {
    const { id } = await plan();
    const [day] = startDays();
    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: { days: j([{ ...day, stops: [...day.stops].reverse() }]) },
    });
    const res = await search(id, "壽司");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "proposal_stale" });
    expect((await card(id)).status).toBe("stale");
    expect(await chats()).toBe(0);
  });

  it("refuses when today's messages are used up, and the card can still be confirmed", async () => {
    const { id } = await plan();
    await prisma.usageEvent.createMany({
      data: Array.from({ length: QUOTAS.chat.userPerDay }, () => ({
        kind: "chat",
        userId: owner.id,
        isGuest: false,
        ipHash: "earlier-chats",
      })),
    });
    const res = await search(id, "壽司");
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "quota_exceeded" });
    expect((await send(id, { decision: "confirm" })).status).toBe(200);
    expect(await savedDinner()).toBe("osm:n101");
  });

  it("refuses a resolved card, a step without options, and a bad request", async () => {
    const { id } = await plan();
    expect((await search(id, "壽司", 0)).status).toBe(400);
    expect((await search(id, "壽司", 9)).status).toBe(400);
    expect((await search(id, "   ")).status).toBe(400);
    expect(
      (await search(id, "長".repeat(PICKER_REQUEST_MAX_LENGTH + 1))).status,
    ).toBe(400);
    await send(id, { decision: "cancel" });
    expect((await search(id, "壽司")).status).toBe(409);
    expect((await card(id)).status).toBe("cancelled");
    expect(await chats()).toBe(0);
  });

  it("is the owner's only", async () => {
    const { id, params } = await plan();
    signInAs(stranger);
    expect((await search(id, "壽司")).status).toBe(404);
    expect((await card(id)).params).toEqual(params);
  });
});

describe("at the same moment", () => {
  it("drops the search when the card is confirmed first", async () => {
    const { id } = await plan();
    duringSearch = async () =>
      expect((await send(id, { decision: "confirm" })).status).toBe(200);
    const res = await search(id, "壽司");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "proposal_resolved" });
    const after = await card(id);
    expect(after.status).toBe("applied");
    expect(optionIds(after.params, 2)).toEqual(["osm:n101", "osm:n102"]);
    expect(await savedDinner()).toBe("osm:n101");
    expect(await chats()).toBe(0);
  });

  it("keeps the first of two searches", async () => {
    const { id } = await plan();
    duringSearch = async () =>
      expect((await search(id, "拉麵", 1)).status).toBe(200);
    const res = await search(id, "壽司");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "proposal_changed" });
    expect(optionIds((await card(id)).params, 2)).toEqual([
      "osm:n101",
      "osm:n102",
    ]);
    expect(await chats()).toBe(1);
  });

  it("won't confirm places read before a search changed them", async () => {
    const { id, params } = await plan();
    // The search's write lands between the confirm's read and its claim.
    const { findFirst } = prisma.chatProposal;
    const spy = vi
      .spyOn(prisma.chatProposal, "findFirst")
      .mockImplementationOnce(((args: never) =>
        (async () => {
          const row = await findFirst.call(prisma.chatProposal, args);
          expect((await search(id, "壽司")).status).toBe(200);
          return row;
        })()) as never);
    const res = await send(id, { decision: "confirm" });
    spy.mockRestore();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "proposal_changed" });
    const after = await card(id);
    expect(after.status).toBe("pending");
    expect(after.params).not.toEqual(params);
    expect(await savedDinner()).toBeUndefined();
  });
});
