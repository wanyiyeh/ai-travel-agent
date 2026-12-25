import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { currentTally, runMetered } from "@/lib/usageMeter";

const consumeDailyBudget = vi.fn<(service: string) => Promise<boolean>>();
vi.mock("@/lib/sharedState", () => ({
  consumeDailyBudget: (service: string) => consumeDailyBudget(service),
}));

const {
  DEFAULT_LLM_MODEL,
  LlmOutputError,
  LlmToolError,
  generateObject,
  generateObjectWithTools,
  streamObject,
} = await import("@/lib/llm");
type LlmTool = import("@/lib/llm").LlmTool;

const Reply = z.object({ cities: z.array(z.string()) });
const request = {
  system: "You list cities.",
  user: "Three cities in Japan",
  schema: Reply,
};

const fetchMock = vi.fn();

function message(text: string, overrides: Record<string, unknown> = {}) {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: DEFAULT_LLM_MODEL,
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: 120,
      output_tokens: 30,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 5,
    },
    ...overrides,
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function sseResponse(pieces: string[], stopReason = "end_turn"): Response {
  const events: [string, unknown][] = [
    [
      "message_start",
      {
        type: "message_start",
        message: {
          ...message(""),
          content: [],
          stop_reason: null,
          usage: { input_tokens: 50, output_tokens: 1 },
        },
      },
    ],
    [
      "content_block_start",
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text", text: "" },
      },
    ],
    ...pieces.map((text): [string, unknown] => [
      "content_block_delta",
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text },
      },
    ]),
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
    [
      "message_delta",
      {
        type: "message_delta",
        delta: { stop_reason: stopReason, stop_sequence: null },
        usage: { output_tokens: 20 },
      },
    ],
    ["message_stop", { type: "message_stop" }],
  ];
  const body = events
    .map(
      ([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
    )
    .join("");
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

function sentBody(call = 0): Record<string, unknown> {
  return JSON.parse(fetchMock.mock.calls[call][1].body);
}

beforeEach(() => {
  fetchMock.mockReset();
  consumeDailyBudget.mockReset();
  consumeDailyBudget.mockResolvedValue(true);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("generateObject", () => {
  it("returns the reply checked against the schema", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(message('{"cities":["Tokyo","Kyoto","Osaka"]}')),
    );
    await expect(generateObject(request)).resolves.toEqual({
      cities: ["Tokyo", "Kyoto", "Osaka"],
    });
  });

  it("sends Haiku 5.5 with structured output and effort, and no sampling parameters", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(message('{"cities":[]}')));
    await generateObject({ ...request, effort: "medium" });
    const body = sentBody();
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body.system).toBe("You list cities.");
    expect(body.messages).toEqual([
      { role: "user", content: "Three cities in Japan" },
    ]);
    expect(body.output_config).toMatchObject({
      effort: "medium",
      format: { type: "json_schema" },
    });
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("top_p");
    expect(body).not.toHaveProperty("thinking");
  });

  it("uses LLM_MODEL when set", async () => {
    vi.stubEnv("LLM_MODEL", "claude-sonnet-5-5");
    fetchMock.mockResolvedValueOnce(jsonResponse(message('{"cities":[]}')));
    await generateObject(request);
    expect(sentBody().model).toBe("claude-sonnet-5-5");
  });

  it.each([
    [
      "refusal",
      {
        stop_reason: "refusal",
        stop_details: {
          type: "refusal",
          category: "general_harms",
          explanation: null,
        },
      },
    ],
    ["max_tokens", { stop_reason: "max_tokens" }],
    // Even when the text happens to parse, it must be discarded.
    ["invalid_output", { stop_reason: "schema_enforcement_failed" }],
  ])("fails on a %s stop", async (reason, overrides) => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(message('{"cities":["To', overrides)),
    );
    await expect(generateObject(request)).rejects.toMatchObject({
      name: "LlmOutputError",
      reason,
    });
  });

  it("fails when the reply doesn't match the schema", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(message('{"cities":"Tokyo"}')),
    );
    const error = await generateObject(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmOutputError);
    expect(error).toMatchObject({ reason: "invalid_output" });
  });

  it("records the call's tokens in the metered tally", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(message('{"cities":[]}')));
    const tally = await runMetered("test", async () => {
      await generateObject(request);
      return currentTally();
    });
    expect(tally?.llm).toEqual({
      calls: 1,
      inputTokens: 125,
      outputTokens: 30,
    });
  });

  it("makes no request once the daily budget is spent", async () => {
    consumeDailyBudget.mockResolvedValue(false);
    await expect(generateObject(request)).rejects.toThrow();
    expect(consumeDailyBudget).toHaveBeenCalledWith("claude");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("MOCK_AI", () => {
  it("returns the mock reply without a request", async () => {
    vi.stubEnv("MOCK_AI", "1");
    await expect(
      generateObject({ ...request, mock: () => ({ cities: ["Mock"] }) }),
    ).resolves.toEqual({ cities: ["Mock"] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a call that has no mock reply", async () => {
    vi.stubEnv("MOCK_AI", "1");
    await expect(generateObject(request)).rejects.toThrow(/MOCK_AI/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("checks the mock reply against the schema too", async () => {
    vi.stubEnv("MOCK_AI", "1");
    await expect(
      generateObject({ ...request, mock: () => ({ cities: "Mock" }) }),
    ).rejects.toMatchObject({ reason: "invalid_output" });
  });

  it("throws under MOCK_AI=error", async () => {
    vi.stubEnv("MOCK_AI", "error");
    await expect(
      generateObject({ ...request, mock: () => ({ cities: [] }) }),
    ).rejects.toThrow(/MOCK_AI=error/);
  });
});

describe("generateObjectWithTools", () => {
  const DayInput = z.object({ day: z.number().int() });
  const runDay = vi.fn((input: { day: number }) => {
    if (input.day > 2) throw new LlmToolError("沒有這一天");
    return `day ${input.day}`;
  });
  const tools = [
    { name: "get_day", description: "One day", input: DayInput, run: runDay },
  ] as LlmTool[];
  const toolRequest = { ...request, tools, maxToolRounds: 2 };

  const toolUse = (id: string, name: string, input: unknown) => ({
    type: "tool_use",
    id,
    name,
    input,
  });
  const thinking = { type: "thinking", thinking: "", signature: "sig" };
  const toolTurn = (...calls: unknown[]) =>
    message("", { content: [thinking, ...calls], stop_reason: "tool_use" });

  beforeEach(() => {
    runDay.mockClear();
  });

  it("runs the tools, returns every result in one message, then checks the reply", async () => {
    const turn = toolTurn(
      toolUse("t1", "get_day", { day: 1 }),
      toolUse("t2", "get_day", { day: 9 }),
      toolUse("t3", "nope", {}),
    );
    fetchMock
      .mockResolvedValueOnce(jsonResponse(turn))
      .mockResolvedValueOnce(jsonResponse(message('{"cities":["Tokyo"]}')));
    await expect(generateObjectWithTools(toolRequest)).resolves.toEqual({
      cities: ["Tokyo"],
    });

    const first = sentBody(0);
    expect(first.tools).toEqual([
      expect.objectContaining({ name: "get_day", strict: true }),
    ]);
    expect(first.tool_choice).toEqual({ type: "auto" });
    expect(first.output_config).toMatchObject({
      format: { type: "json_schema" },
    });

    const messages = sentBody(1).messages as {
      role: string;
      content: unknown;
    }[];
    expect(messages).toHaveLength(3);
    // The assistant turn goes back whole, thinking block included.
    expect(messages[1]).toEqual({ role: "assistant", content: turn.content });
    expect(messages[2]).toEqual({
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "t1", content: "day 1" },
        {
          type: "tool_result",
          tool_use_id: "t2",
          content: "沒有這一天",
          is_error: true,
        },
        expect.objectContaining({
          type: "tool_result",
          tool_use_id: "t3",
          is_error: true,
        }),
      ],
    });
  });

  it("stops offering tools once the rounds run out", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(toolTurn(toolUse("t1", "get_day", { day: 1 }))),
      )
      .mockResolvedValueOnce(
        jsonResponse(toolTurn(toolUse("t2", "get_day", { day: 2 }))),
      )
      .mockResolvedValueOnce(jsonResponse(message('{"cities":[]}')));
    await generateObjectWithTools(toolRequest);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sentBody(1).tool_choice).toEqual({ type: "auto" });
    expect(sentBody(2).tool_choice).toEqual({ type: "none" });
  });

  it("tells onToolRound each round's calls as they're made", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          toolTurn(
            toolUse("t1", "get_day", { day: 1 }),
            toolUse("t2", "get_day", { day: 2 }),
          ),
        ),
      )
      .mockResolvedValueOnce(jsonResponse(message('{"cities":[]}')));
    const rounds: unknown[] = [];
    await generateObjectWithTools({
      ...toolRequest,
      onToolRound: (calls) => rounds.push(calls),
    });
    expect(rounds).toEqual([
      [
        { name: "get_day", input: { day: 1 } },
        { name: "get_day", input: { day: 2 } },
      ],
    ]);
  });

  describe("an unfinished reply", () => {
    const empty = message('{"cities":[]}');
    const retry = {
      isUnfinished: (reply: { cities: string[] }) => reply.cities.length === 0,
      message: "還沒回答，先查再回答",
    };

    it("goes back once with our message, and the next reply is returned", async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse(empty))
        .mockResolvedValueOnce(jsonResponse(message('{"cities":["Tokyo"]}')));
      await expect(
        generateObjectWithTools({ ...toolRequest, retryUnfinished: retry }),
      ).resolves.toEqual({ cities: ["Tokyo"] });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sentBody(1).messages).toEqual([
        { role: "user", content: request.user },
        { role: "assistant", content: empty.content },
        { role: "user", content: retry.message },
      ]);
      expect(sentBody(1).tool_choice).toEqual({ type: "auto" });
    });

    it("is returned as it is the second time", async () => {
      fetchMock.mockImplementation(async () => jsonResponse(empty));
      await expect(
        generateObjectWithTools({ ...toolRequest, retryUnfinished: retry }),
      ).resolves.toEqual({ cities: [] });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("is returned when no rounds are left", async () => {
      fetchMock.mockImplementation(async () => jsonResponse(empty));
      await generateObjectWithTools({
        ...toolRequest,
        maxToolRounds: 0,
        retryUnfinished: retry,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("fails rather than loop when the last round still calls a tool", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(toolTurn(toolUse("t1", "get_day", { day: 1 }))),
    );
    await expect(
      generateObjectWithTools({ ...toolRequest, maxToolRounds: 0 }),
    ).rejects.toMatchObject({ reason: "invalid_output" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("counts every round against the budget and in the tally", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(toolTurn(toolUse("t1", "get_day", { day: 1 }))),
      )
      .mockResolvedValueOnce(jsonResponse(message('{"cities":[]}')));
    const tally = await runMetered("test", async () => {
      await generateObjectWithTools(toolRequest);
      return currentTally();
    });
    expect(consumeDailyBudget).toHaveBeenCalledTimes(2);
    expect(tally?.llm).toEqual({
      calls: 2,
      inputTokens: 250,
      outputTokens: 60,
    });
  });

  it("stops mid-loop once the daily budget is spent", async () => {
    consumeDailyBudget.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    fetchMock.mockResolvedValueOnce(
      jsonResponse(toolTurn(toolUse("t1", "get_day", { day: 1 }))),
    );
    await expect(generateObjectWithTools(toolRequest)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails on a refusal after a tool round", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(toolTurn(toolUse("t1", "get_day", { day: 1 }))),
      )
      .mockResolvedValueOnce(
        jsonResponse(message("", { stop_reason: "refusal" })),
      );
    await expect(generateObjectWithTools(toolRequest)).rejects.toMatchObject({
      reason: "refusal",
    });
  });

  it("under MOCK_AI runs the scripted calls through the tools and counts each round", async () => {
    vi.stubEnv("MOCK_AI", "1");
    const rounds: number[] = [];
    const tally = await runMetered("test", async () => {
      const reply = await generateObjectWithTools({
        ...toolRequest,
        mockToolRounds: () => [
          [{ name: "get_day", input: { day: 1 } }],
          [{ name: "get_day", input: { day: 2 } }],
          [{ name: "get_day", input: { day: 1 } }],
        ],
        mock: () => ({ cities: ["Mock"] }),
        onToolRound: (calls) => rounds.push(calls.length),
      });
      expect(reply).toEqual({ cities: ["Mock"] });
      return currentTally();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(runDay).toHaveBeenCalledTimes(2); // capped at maxToolRounds
    expect(rounds).toEqual([1, 1]);
    expect(tally?.llm.calls).toBe(3);
  });
});

describe("streamObject", () => {
  it("passes the text so far to onText and returns the checked reply", async () => {
    fetchMock.mockResolvedValueOnce(sseResponse(['{"cities":', '["Tokyo"]}']));
    const seen: string[] = [];
    await expect(
      streamObject(request, (text) => seen.push(text)),
    ).resolves.toEqual({ cities: ["Tokyo"] });
    expect(seen).toEqual(['{"cities":', '{"cities":["Tokyo"]}']);
    expect(sentBody().stream).toBe(true);
  });

  it("fails on a refusal mid-stream", async () => {
    fetchMock.mockResolvedValueOnce(sseResponse(['{"cit'], "refusal"));
    await expect(streamObject(request, () => {})).rejects.toMatchObject({
      reason: "refusal",
    });
  });

  it("sends the mock reply as a single piece of text", async () => {
    vi.stubEnv("MOCK_AI", "1");
    const seen: string[] = [];
    await streamObject(
      { ...request, mock: () => ({ cities: ["Mock"] }) },
      (text) => seen.push(text),
    );
    expect(seen).toEqual(['{"cities":["Mock"]}']);
  });
});

describe("missing key", () => {
  it("fails with a clear error on the first real call", async () => {
    vi.resetModules();
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const fresh = await import("@/lib/llm");
    await expect(fresh.generateObject(request)).rejects.toThrow(
      "Missing ANTHROPIC_API_KEY",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
