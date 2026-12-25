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
import { setTestCookie, signInAs } from "@tests/setup/mockAuth";
import { GUEST_COOKIE, signGuestId } from "@/lib/auth/guest";
import { QUOTAS } from "@/lib/quota";
import {
  CHAT_PROGRESS,
  KNOWLEDGE_WARMING_REPLY,
  OFF_TOPIC_REPLY,
} from "@/lib/chat/assistant";
import { CHAT_STREAM_TYPE } from "@/lib/chat/conversation";
import * as knowledge from "@/lib/chat/knowledge";
import * as chatRoute from "@/app/api/v1/itinerary/[id]/chat/route";

vi.mock("@/lib/chat/knowledge", { spy: true });

// Story: an owner asks the chat assistant about their trip (MOCK_AI, so the
// replies are mockAi.ts's). The conversation and its proposals are kept,
// each message counts against the chat quota, off-topic messages lock the
// chat for the day, and a failed reply stores and charges nothing.

const stamp = Date.now();
const owner = {
  id: `chat-owner-${stamp}`,
  email: `chat-owner-${stamp}@example.com`,
};
const stranger = {
  id: `chat-stranger-${stamp}`,
  email: `chat-stranger-${stamp}@example.com`,
};
const itineraryId = `chat-trip-${stamp}`;

const ctx = { params: Promise.resolve({ id: itineraryId }) };
const send = (body: unknown) =>
  chatRoute.POST(
    new Request("http://test", { method: "POST", body: JSON.stringify(body) }),
    ctx,
  );
// The chat panel asks for progress lines (NDJSON) and reads them as they come.
async function sendStreamed(body: unknown) {
  const res = await chatRoute.POST(
    new Request("http://test", {
      method: "POST",
      headers: { accept: CHAT_STREAM_TYPE },
      body: JSON.stringify(body),
    }),
    ctx,
  );
  const lines = (await res.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { res, lines };
}
const load = () => chatRoute.GET(new Request("http://test"), ctx);

async function resetChat() {
  await prisma.chatMessage.deleteMany({ where: { itineraryId } });
  await prisma.usageEvent.deleteMany({ where: { userId: owner.id } });
}

beforeAll(async () => {
  // An old account, so the regular daily limit applies.
  await prisma.user.createMany({
    data: [
      { ...owner, createdAt: new Date(stamp - 30 * 86_400_000) },
      stranger,
    ],
  });
  await prisma.itinerary.create({
    data: {
      id: itineraryId,
      userId: owner.id,
      title: "東京",
      config: j({ flightInfo: { departureDate: "2026-12-01" } }),
      days: j([
        {
          id: "d1",
          day: 1,
          waypointCity: "東京",
          stops: [{ id: "s1", name: "自己的景點", duration_minutes: 60 }],
        },
      ]),
    },
  });
});

afterAll(async () => {
  await prisma.usageEvent.deleteMany({
    where: { userId: { in: [owner.id, stranger.id] } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: [owner.id, stranger.id] } },
  });
});

beforeEach(async () => {
  await resetChat();
  signInAs(owner);
});

describe("a travel-knowledge question", () => {
  const usage = () =>
    prisma.usageEvent.count({ where: { userId: owner.id, kind: "chat" } });

  it("keeps the articles the answer cites and counts the message", async () => {
    vi.mocked(knowledge.findTripKnowledge).mockResolvedValueOnce({
      status: "ok",
      passages: [
        {
          chunk: {
            id: "Japan#0",
            article: "Japan",
            section: ["Buy"],
            text: "Tipping is not customary.",
          },
          version: "2026-12-25",
        },
      ],
    });
    const { lines } = await sendStreamed({ message: "日本要給小費嗎" });
    expect(lines[0]).toEqual({ progress: CHAT_PROGRESS.knowledge });
    const { messages } = await (await load()).json();
    expect(messages[1]).toMatchObject({
      category: "travel_knowledge",
      cards: {
        transport: [],
        places: [],
        sources: [
          { article: "Japan", sections: ["Buy"], version: "2026-12-25" },
        ],
      },
    });
    expect(await usage()).toBe(1);
  });

  it("doesn't count a message sent while the knowledge is loading", async () => {
    vi.mocked(knowledge.findTripKnowledge).mockResolvedValueOnce({
      status: "warming",
    });
    const body = await (await send({ message: "日本要給小費嗎" })).json();
    expect(body.messages[1].content).toBe(KNOWLEDGE_WARMING_REPLY);
    expect(await usage()).toBe(0);
  });

  it("starts loading when the owner opens the chat", async () => {
    vi.mocked(knowledge.warmTripKnowledge).mockClear();
    await load();
    expect(knowledge.warmTripKnowledge).toHaveBeenCalledTimes(1);
  });
});

describe("chat route", () => {
  it("answers, keeps the conversation and its proposals, and counts the message", async () => {
    const res = await send({ message: "刪掉第一站" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(body.messages[1]).toMatchObject({
      category: "trip",
      // A direct edit comes as one change plan (PLAN-007).
      proposals: [
        {
          action: "change_plan",
          params: {
            steps: [
              { action: "remove_stop", params: { dayId: "d1", stopId: "s1" } },
            ],
          },
          status: "pending",
        },
      ],
    });
    expect(body.allowance).toMatchObject({
      remaining: QUOTAS.chat.userPerDay - 1,
      blocked: null,
    });

    const reloaded = await (await load()).json();
    expect(reloaded.messages).toEqual(body.messages);
    expect(
      await prisma.usageEvent.count({
        where: { userId: owner.id, kind: "chat" },
      }),
    ).toBe(1);
  });

  it("keeps transport and detail cards across a reload", async () => {
    await send({ message: "幾點開" });
    const { messages } = await (await load()).json();
    expect(messages[1].cards).toEqual({
      transport: [],
      places: [{ dayId: "d1", stopId: "s1" }],
      sources: [],
    });
  });

  it("warns about, then locks after, too many off-topic messages", async () => {
    const replies: string[] = [];
    for (let i = 0; i < QUOTAS.chat.offTopicPerDay; i++) {
      const body = await (await send({ message: "幫我寫程式" })).json();
      replies.push(body.messages[1].content);
    }
    expect(replies[0]).toContain(OFF_TOPIC_REPLY);
    expect(replies[0]).toContain(
      `還可以再離題 ${QUOTAS.chat.offTopicPerDay - 1} 次`,
    );
    expect(replies.at(-1)).toContain("今天的聊天已暫停");

    const locked = await send({ message: "第一天做什麼" });
    expect(locked.status).toBe(429);
    expect(await locked.json()).toMatchObject({
      code: "quota_exceeded",
      reason: "chat_off_topic_lock",
    });
    expect((await (await load()).json()).allowance.blocked).toMatchObject({
      reason: "chat_off_topic_lock",
    });
  });

  it("stops at the daily limit", async () => {
    await prisma.usageEvent.createMany({
      data: Array.from({ length: QUOTAS.chat.userPerDay }, () => ({
        kind: "chat",
        userId: owner.id,
        ipHash: "elsewhere",
      })),
    });
    const res = await send({ message: "第一天做什麼" });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ reason: "chat_daily_limit" });
  });

  it("stores and charges nothing when the reply fails", async () => {
    vi.stubEnv("MOCK_AI", "error");
    try {
      expect((await send({ message: "第一天做什麼" })).status).toBe(502);
    } finally {
      vi.stubEnv("MOCK_AI", "1");
    }
    expect(await prisma.chatMessage.count({ where: { itineraryId } })).toBe(0);
    expect(await prisma.usageEvent.count({ where: { userId: owner.id } })).toBe(
      0,
    );
  });

  it("streams progress, then the stored answer, when asked to", async () => {
    const { res, lines } = await sendStreamed({ message: "刪掉第一站" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain(CHAT_STREAM_TYPE);
    const progress = lines
      .filter((l) => "progress" in l)
      .map((l) => l.progress);
    expect(progress[0]).toBe(CHAT_PROGRESS.reading);
    expect(progress.at(-1)).toBe(CHAT_PROGRESS.planning);
    const last = lines.at(-1);
    expect(last.result.messages.map((m: { role: string }) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(last.result.allowance).toMatchObject({
      remaining: QUOTAS.chat.userPerDay - 1,
    });
    expect((await (await load()).json()).messages).toEqual(
      last.result.messages,
    );
  });

  it("streams an error line and stores and charges nothing when the reply fails", async () => {
    vi.stubEnv("MOCK_AI", "error");
    let lines: { error?: string; requestId?: string; result?: unknown }[];
    try {
      ({ lines } = await sendStreamed({ message: "第一天做什麼" }));
    } finally {
      vi.stubEnv("MOCK_AI", "1");
    }
    expect(lines.some((l) => "result" in l)).toBe(false);
    expect(lines.at(-1)).toMatchObject({
      error: expect.any(String),
      requestId: expect.any(String),
    });
    expect(await prisma.chatMessage.count({ where: { itineraryId } })).toBe(0);
    expect(await prisma.usageEvent.count({ where: { userId: owner.id } })).toBe(
      0,
    );
  });

  it("rejects empty and overlong messages", async () => {
    expect((await send({ message: "   " })).status).toBe(400);
    expect((await send({ message: "字".repeat(501) })).status).toBe(400);
  });

  it("is the owner's only", async () => {
    signInAs(stranger);
    expect((await send({ message: "第一天做什麼" })).status).toBe(404);
    expect((await load()).status).toBe(404);
    signInAs(null);
    expect((await load()).status).toBe(401);
  });
});

describe("chat route on a public example", () => {
  afterAll(async () => {
    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: { isPublic: false },
    });
  });

  it("shows the owner's conversation read-only to anyone, and takes no messages", async () => {
    await send({ message: "刪掉第一站" });
    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: { isPublic: true },
    });

    for (const viewer of [stranger, null]) {
      signInAs(viewer);
      const res = await load();
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ readOnly: true, allowance: null });
      expect(body.messages.map((m: { role: string }) => m.role)).toEqual([
        "user",
        "assistant",
      ]);
    }

    signInAs(stranger);
    expect((await send({ message: "第一天做什麼" })).status).toBe(404);
    expect(await prisma.chatMessage.count({ where: { itineraryId } })).toBe(2);

    signInAs(owner);
    expect(await (await load()).json()).toMatchObject({ readOnly: false });
  });
});

describe("chat route for guests", () => {
  const guestTripId = `chat-guest-trip-${stamp}`;
  const guestCtx = { params: Promise.resolve({ id: guestTripId }) };

  it("asks a guest to sign in, even on their own trip", async () => {
    const guest = await prisma.user.create({ data: { isGuest: true } });
    await prisma.itinerary.create({
      data: {
        id: guestTripId,
        userId: guest.id,
        title: "t",
        config: j({}),
        days: j([]),
        expiresAt: new Date(stamp + 86_400_000),
      },
    });
    signInAs(null);
    setTestCookie(GUEST_COOKIE, signGuestId(guest.id));
    try {
      const post = await chatRoute.POST(
        new Request("http://test", {
          method: "POST",
          body: JSON.stringify({ message: "嗨" }),
        }),
        guestCtx,
      );
      expect(post.status).toBe(403);
      expect(
        (await chatRoute.GET(new Request("http://test"), guestCtx)).status,
      ).toBe(403);
      expect(
        await prisma.chatMessage.count({ where: { itineraryId: guestTripId } }),
      ).toBe(0);
    } finally {
      await prisma.user.delete({ where: { id: guest.id } });
    }
  });
});
