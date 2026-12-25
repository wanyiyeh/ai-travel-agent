import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Under MOCK_AI (dev:free) the real llm.ts answers with mockAi.ts's chat
// replies, checked against the same schemas: every class must get through.
vi.mock("@/lib/db", () => ({ prisma: {}, j: (v: unknown) => v }));

const { answerChatMessage, CHAT_PROGRESS } =
  await import("@/lib/chat/assistant");
type Answer = Awaited<ReturnType<typeof answerChatMessage>>;

// A direct edit comes as one change plan (PLAN-007); its steps are the old cards.
const steps = (answer: Answer) =>
  answer.proposals.flatMap((p): { action: string; params: unknown }[] =>
    p.action === "change_plan" ? p.params.steps : [p],
  );

const days = [
  {
    id: "d1",
    waypointCity: "東京",
    stops: [{ id: "s1", duration_minutes: 60 }],
    meals: { lunch: { placeId: "m1" } },
    skippedMeals: ["snack"],
  },
  { id: "d2", waypointCity: "京都", stops: [] },
];

beforeAll(() => vi.stubEnv("MOCK_AI", "1"));
afterAll(() => vi.unstubAllEnvs());

describe("chat assistant under MOCK_AI", () => {
  it.each([
    ["第一天做什麼", "trip"],
    ["刪掉第一站", "trip"],
    ["京都多待一天", "trip"],
    ["幾點開", "trip"],
    ["要給小費嗎", "travel_knowledge"],
    ["幫我寫程式", "off_topic"],
  ])("%s → %s", async (message, category) => {
    const answer = await answerChatMessage({
      message,
      days,
      departureDate: "2026-12-01",
      history: [],
      shownNames: [],
    });
    expect(answer.category).toBe(category);
    expect(answer.reply).not.toBe("");
  });

  it("proposes a change the trip has", async () => {
    const answer = await answerChatMessage({
      message: "刪掉第一站",
      days,
      departureDate: "",
      history: [],
      shownNames: [],
    });
    expect(steps(answer)).toEqual([
      {
        action: "remove_stop",
        params: { dayId: "d1", stopId: "s1", at: "第1天第1站" },
      },
    ]);
  });

  // dev:free reads the words roughly, so every kind of card can be tried.
  it.each([
    [
      "午餐想吃拉麵",
      {
        action: "replace_meal",
        params: { dayId: "d1", mealType: "lunch", request: "拉麵" },
      },
    ],
    [
      "想吃拉麵",
      {
        action: "replace_meal",
        params: { dayId: "d1", mealType: "dinner", request: "拉麵" },
      },
    ],
    [
      "刪掉午餐",
      { action: "remove_meal", params: { dayId: "d1", mealType: "lunch" } },
    ],
    [
      "加回點心",
      { action: "restore_meal", params: { dayId: "d1", mealType: "snack" } },
    ],
    [
      "換掉第一站",
      {
        action: "replace_stop",
        params: { dayId: "d1", stopId: "s1", at: "第1天第1站" },
      },
    ],
    [
      "第一天加一個景點",
      { action: "suggest_stops", params: { dayId: "d1", request: null } },
    ],
    [
      "第一天加一個室內的景點",
      { action: "suggest_stops", params: { dayId: "d1", request: "室內" } },
    ],
  ])("%s", async (message, proposal) => {
    const answer = await answerChatMessage({
      message,
      days,
      departureDate: "",
      history: [],
      shownNames: [],
    });
    expect(steps(answer)).toEqual([proposal]);
  });

  // Moving to another day isn't a chat change in v1 (PLAN-004): point at the button.
  it.each(["把第一站移到第三天", "第一站移到別天"])(
    "%s → explains, proposes nothing",
    async (message) => {
      const answer = await answerChatMessage({
        message,
        days,
        departureDate: "",
        history: [],
        shownNames: [],
      });
      expect(answer.proposals).toEqual([]);
      expect(answer.reply).toContain("移到別天");
    },
  );

  it("asks instead of guessing when it can't tell what to change", async () => {
    const answer = await answerChatMessage({
      message: "幫我加回剛剛的",
      days,
      departureDate: "",
      history: [],
      shownNames: [],
    });
    expect(answer.category).toBe("trip");
    expect(answer.proposals).toEqual([]);
    expect(answer.reply).toContain("可以說得更具體");
  });

  // #408: what the owner sees while waiting, in order.
  it("reports its progress: reading, each lookup, then the plan", async () => {
    const seen: string[] = [];
    await answerChatMessage(
      {
        message: "刪掉第一站",
        days,
        departureDate: "",
        history: [],
        shownNames: [],
      },
      (text) => seen.push(text),
    );
    expect(seen).toEqual([
      CHAT_PROGRESS.reading,
      `${CHAT_PROGRESS.day(1)} ${CHAT_PROGRESS.comparing}`,
      CHAT_PROGRESS.planning,
    ]);
  });

  it("reports nothing for a fixed reply", async () => {
    const seen: string[] = [];
    await answerChatMessage(
      {
        message: "幫我寫程式",
        days,
        departureDate: "",
        history: [],
        shownNames: [],
      },
      (text) => seen.push(text),
    );
    expect(seen).toEqual([]);
  });
});
