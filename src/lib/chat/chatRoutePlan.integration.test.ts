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
import { buildChangePlan } from "@/lib/chat/changePlan";

// Story: a change plan that changes the route (#407). On confirm its day
// steps are applied first, the route is rebuilt from what they left, and the
// rebuilt trip, its config and everything trashed are written at once; a
// rebuild that fails, or a trip that moved on, writes nothing. The rebuild
// itself (Claude and Google) is stubbed: restructureItinerary has its own
// route tests.

const restructureMock = vi.fn();
vi.mock("@/lib/restructureItinerary", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/restructureItinerary")>()),
  restructureItinerary: (...args: unknown[]) => restructureMock(...args),
}));

const proposalRoute =
  await import("@/app/api/v1/itinerary/[id]/chat/proposals/[proposalId]/route");

const stamp = Date.now();
const owner = {
  id: `rp-owner-${stamp}`,
  email: `rp-owner-${stamp}@example.com`,
};
const itineraryId = `rp-trip-${stamp}`;

type Day = { id: string; stops: { id: string }[] } & Record<string, unknown>;

// 東京 c1 + c2 to 京都; 京都 c3 and the last day c4.
const startDays = (): Day[] => [
  {
    id: "c1",
    day: 1,
    waypointCity: "東京",
    stops: [{ id: "t1" }, { id: "t2" }],
  },
  {
    id: "c2",
    day: 2,
    waypointCity: "東京",
    isTransitDay: true,
    transitTo: "京都",
    stops: [],
  },
  { id: "c3", day: 3, waypointCity: "京都", stops: [{ id: "k1" }] },
  { id: "c4", day: 4, waypointCity: "京都", stops: [] },
];

// 京都 one day longer, and stop 1 of day 1 gone.
const mixedPlan = () => {
  const built = buildChangePlan(
    startDays(),
    [{ action: "remove_stop", dayNumber: 1, stopNumber: 1 }],
    {
      cities: [
        { name: "東京", days: 2, isNew: false, firstDay: 1 },
        { name: "京都", days: 3, isNew: false, firstDay: 3 },
      ],
      config: {},
    },
  );
  if (!built.ok) throw new Error(built.problem);
  return built.params;
};

async function proposal(params: unknown) {
  const message = await prisma.chatMessage.create({
    data: {
      itineraryId,
      role: "assistant",
      category: "restructure",
      content: "r",
      proposals: { create: [{ action: "change_plan", params: j(params) }] },
    },
    include: { proposals: true },
  });
  return message.proposals[0].id;
}

const confirm = (proposalId: string) =>
  proposalRoute.POST(
    new Request("http://test", {
      method: "POST",
      body: JSON.stringify({ decision: "confirm" }),
    }),
    { params: Promise.resolve({ id: itineraryId, proposalId }) },
  );

const statusOf = async (id: string) =>
  (await prisma.chatProposal.findUniqueOrThrow({ where: { id } })).status;
const trip = async () => {
  const row = await prisma.itinerary.findUniqueOrThrow({
    where: { id: itineraryId },
  });
  return {
    days: row.days as unknown as Day[],
    config: row.config as unknown as Record<string, unknown>,
  };
};
const paidEdits = () =>
  prisma.usageEvent.count({ where: { userId: owner.id, kind: "paid_edit" } });

beforeAll(async () => {
  await prisma.user.create({ data: owner });
  await prisma.itinerary.create({
    data: {
      id: itineraryId,
      userId: owner.id,
      title: "東京京都 4 天",
      config: j({}),
      days: j(startDays()),
    },
  });
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: owner.id } });
});

beforeEach(async () => {
  restructureMock.mockReset();
  await prisma.usageEvent.deleteMany({ where: { userId: owner.id } });
  await prisma.chatMessage.deleteMany({ where: { itineraryId } });
  await prisma.deletedStop.deleteMany({ where: { itineraryId } });
  await prisma.deletedDay.deleteMany({ where: { itineraryId } });
  await prisma.itinerary.update({
    where: { id: itineraryId },
    data: { days: j(startDays()), config: j({}), title: "東京京都 4 天" },
  });
  signInAs(owner);
});

describe("a change plan with a route change", () => {
  it("rebuilds the route from what the day steps left and writes it all at once", async () => {
    restructureMock.mockImplementation(async (days: Day[]) => ({
      days: [
        ...days.filter((d) => d.id !== "c3"),
        { id: "new", day: 5, waypointCity: "京都", stops: [] },
      ],
      config: { totalDays: 4 },
      discarded: [{ originalIndex: 2, day: days.find((d) => d.id === "c3") }],
      addedDayCount: 1,
      warnings: [],
    }));
    const id = await proposal(mixedPlan());
    const res = await confirm(id);
    expect(res.status).toBe(200);

    // The rebuild got the trip with the day step applied, and the wizard's request.
    const [daysIn, , cities] = restructureMock.mock.calls[0] as [
      Day[],
      unknown,
      { name: string; keepDayIds: string[] }[],
    ];
    expect(daysIn[0].stops.map((s) => s.id)).toEqual(["t2"]);
    expect(cities.map((c) => [c.name, c.keepDayIds])).toEqual([
      ["東京", ["c1", "c2"]],
      ["京都", ["c3", "c4"]],
    ]);

    const after = await trip();
    expect(after.days.map((d) => d.id)).toEqual(["c1", "c2", "c4", "new"]);
    expect(after.config).toEqual({ totalDays: 4 });
    expect(await prisma.deletedStop.count({ where: { itineraryId } })).toBe(1);
    expect(await prisma.deletedDay.count({ where: { itineraryId } })).toBe(1);
    expect(await statusOf(id)).toBe("applied");
    expect(await paidEdits()).toBe(1); // the route change; removing a stop is free
  });

  // #378: the title's day count follows the trip's.
  it("rewrites the day count in the title when the route changes it", async () => {
    restructureMock.mockImplementation(async (days: Day[]) => ({
      days: [...days, { id: "new", day: 5, waypointCity: "京都", stops: [] }],
      config: {},
      discarded: [],
      addedDayCount: 1,
      warnings: [],
    }));
    const res = await confirm(await proposal(mixedPlan()));
    expect(res.status).toBe(200);
    const { title } = await prisma.itinerary.findUniqueOrThrow({
      where: { id: itineraryId },
      select: { title: true },
    });
    expect(title).toBe("東京京都 5 天");
  });

  it("marks the plan failed and writes nothing when the rebuild fails", async () => {
    restructureMock.mockRejectedValue(new Error("generation failed"));
    const id = await proposal(mixedPlan());
    const res = await confirm(id);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      status: "failed",
      code: "proposal_failed",
    });
    expect(await statusOf(id)).toBe("failed");
    expect((await trip()).days).toEqual(startDays());
    expect(await prisma.deletedStop.count({ where: { itineraryId } })).toBe(0);
    expect(await prisma.deletedDay.count({ where: { itineraryId } })).toBe(0);
  });

  it("turns stale without rebuilding when any day changed since the proposal", async () => {
    const id = await proposal(mixedPlan());
    // A day no step touches: the rebuild reads every day.
    const moved = startDays().map((d) =>
      d.id === "c3" ? { ...d, stops: [] } : d,
    );
    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: { days: j(moved) },
    });
    const res = await confirm(id);
    expect(res.status).toBe(409);
    expect(await statusOf(id)).toBe("stale");
    expect(restructureMock).not.toHaveBeenCalled();
    expect((await trip()).days).toEqual(moved);
  });
});
