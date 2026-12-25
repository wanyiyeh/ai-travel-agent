import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { budgetExhaustedResponse } from "@/lib/dailyBudget";
import { consumeDailyBudget } from "@/lib/sharedState";
import { getMockMode, mockDelay } from "@/lib/mockAi";
import { recordLlmCall } from "@/lib/usageMeter";

// Every Claude request in the app goes through this module (ADR-0012): one
// client whose fetch is the choke point for MOCK_AI, the site-wide daily
// call budget, and nothing else; usage is recorded from each response.

export const DEFAULT_LLM_MODEL = "claude-haiku-5-5";

// Haiku 5.5 thinks by default and its own default effort is "medium"; most
// calls here are short JSON lists, so they start lower and opt up.
export type LlmEffort = "low" | "medium" | "high";
export const DEFAULT_LLM_EFFORT: LlmEffort = "low";
export const DEFAULT_LLM_MAX_TOKENS = 16000;

/** The model to use: LLM_MODEL overrides the default (not ANTHROPIC_MODEL, which Claude Code itself reads). */
export function llmModel(): string {
  return process.env.LLM_MODEL || DEFAULT_LLM_MODEL;
}

export type LlmFailureReason = "refusal" | "max_tokens" | "invalid_output";

/**
 * A reply that can't be used. No server-side fallback for refusals is set
 * up (Haiku 5.5 has none, ADR-0012), so a refusal fails the call like any other error.
 */
export class LlmOutputError extends Error {
  constructor(
    readonly reason: LlmFailureReason,
    detail?: string | null,
  ) {
    super(`LLM reply unusable (${reason})${detail ? `: ${detail}` : ""}`);
    this.name = "LlmOutputError";
  }
}

export interface LlmRequest<S extends z.ZodType> {
  system: string;
  user: string;
  /** The reply's shape: sent as the structured output format, then checked again here. */
  schema: S;
  effort?: LlmEffort;
  maxTokens?: number;
  model?: string;
  signal?: AbortSignal;
  /** The reply under MOCK_AI; without one, a MOCK_AI call is refused like a real request. */
  mock?: () => unknown;
}

// A 400 with x-should-retry: false fails the request at once; the SDK would
// retry a 5xx.
function mockAiBlockedResponse(): Response {
  return new Response(
    JSON.stringify({
      type: "error",
      error: {
        type: "invalid_request_error",
        message:
          "MOCK_AI is set: a real Claude call was blocked (give it a mock reply)",
      },
    }),
    {
      status: 400,
      headers: {
        "Content-Type": "application/json",
        "x-should-retry": "false",
      },
    },
  );
}

async function guardedFetch(
  url: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  if (getMockMode()) return mockAiBlockedResponse();
  if (!(await consumeDailyBudget("claude")))
    return budgetExhaustedResponse("claude");
  return fetch(url, init);
}

let client: Anthropic | undefined;

// Built on first use, so code that only imports this module (or runs under
// MOCK_AI) needs no key.
function getClient(): Anthropic {
  if (client) return client;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey && !getMockMode())
    throw new Error("Missing ANTHROPIC_API_KEY environment variable");
  client = new Anthropic({
    apiKey: apiKey || "mock-ai-no-key",
    fetch: guardedFetch,
  });
  return client;
}

// Only the JSON schema (unsupported constraints already stripped) is sent.
// The helper's own parser is left behind: the stream helper would run it on
// a refused or cut-off reply and throw before readReply() can say why.
export function outputFormat(schema: z.ZodType): Anthropic.JSONOutputFormat {
  const { type, schema: jsonSchema } = zodOutputFormat(schema);
  return { type, schema: jsonSchema };
}

function requestParams<S extends z.ZodType>(req: LlmRequest<S>) {
  return {
    model: req.model ?? llmModel(),
    max_tokens: req.maxTokens ?? DEFAULT_LLM_MAX_TOKENS,
    system: req.system,
    messages: [{ role: "user" as const, content: req.user }],
    output_config: {
      effort: req.effort ?? DEFAULT_LLM_EFFORT,
      format: outputFormat(req.schema),
    },
  };
}

function recordUsage(usage: Anthropic.Usage | null): void {
  recordLlmCall(
    usage && {
      inputTokens:
        usage.input_tokens +
        (usage.cache_creation_input_tokens ?? 0) +
        (usage.cache_read_input_tokens ?? 0),
      outputTokens: usage.output_tokens,
    },
  );
}

function validate<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new LlmOutputError("invalid_output", result.error.message);
  return result.data;
}

function readReply<S extends z.ZodType>(
  message: Anthropic.Message,
  schema: S,
): z.infer<S> {
  recordUsage(message.usage);
  if (message.stop_reason === "refusal")
    throw new LlmOutputError("refusal", message.stop_details?.category);
  if (message.stop_reason === "max_tokens")
    throw new LlmOutputError("max_tokens");
  // Sonnet 5.6 and later can end this way; the SDK's type doesn't list it.
  if ((message.stop_reason as string) === "schema_enforcement_failed")
    throw new LlmOutputError("invalid_output", "schema enforcement failed");
  const text = message.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new LlmOutputError("invalid_output", "not JSON");
  }
  return validate(schema, json);
}

// Stands in for the request under MOCK_AI. Counted like a real call so a
// mock run still shows how many calls a real one makes (tokens stay 0).
async function mockReply<S extends z.ZodType>(
  req: LlmRequest<S>,
): Promise<z.infer<S> | undefined> {
  const mode = getMockMode();
  if (!mode || !req.mock) return undefined;
  recordUsage(null);
  if (mode === "slow") await mockDelay();
  if (mode === "error") throw new Error("Mock AI error (MOCK_AI=error)");
  return validate(req.schema, req.mock());
}

/** One request; resolves to the reply checked against `schema`. */
export async function generateObject<S extends z.ZodType>(
  req: LlmRequest<S>,
): Promise<z.infer<S>> {
  const mocked = await mockReply(req);
  if (mocked !== undefined) return mocked;
  const message = await getClient().messages.create(requestParams(req), {
    signal: req.signal,
  });
  return readReply(message, req.schema);
}

/** A read-only tool the model may call before replying; it runs on our own data only. */
export interface LlmTool<I extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  /** The input's shape: sent as a strict JSON schema, then checked again here. */
  input: I;
  /** The result text. Throw LlmToolError for input the model can correct. */
  run: (input: z.infer<I>) => string;
}

/** A tool input the model can fix (a day the trip doesn't have): returned to it as an error result. */
export class LlmToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmToolError";
  }
}

export interface LlmToolRequest<S extends z.ZodType> extends LlmRequest<S> {
  tools: LlmTool[];
  /** Rounds of tool calls allowed; the round after the last one must reply. */
  maxToolRounds: number;
  /** Under MOCK_AI: the tool calls each round makes before `mock` replies. */
  mockToolRounds?: () => { name: string; input: unknown }[][];
  /** Each round's tool calls, as they're made: for progress on screen. */
  onToolRound?: (calls: { name: string; input: unknown }[]) => void;
  /**
   * A reply `isUnfinished` flags goes back once, followed by `message` (our
   * own text), while rounds remain; the next reply is returned as it is.
   */
  retryUnfinished?: {
    isUnfinished: (reply: z.infer<S>) => boolean;
    message: string;
  };
}

function toolParam(tool: LlmTool): Anthropic.Tool {
  // The structured-output schema (unsupported constraints stripped) is the
  // shape strict tool use accepts too.
  const { schema } = outputFormat(tool.input);
  return {
    name: tool.name,
    description: tool.description,
    input_schema: schema as Anthropic.Tool.InputSchema,
    strict: true,
  };
}

function runTool(
  tools: LlmTool[],
  name: string,
  input: unknown,
): { content: string; isError: boolean } {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return { content: `沒有「${name}」這個工具`, isError: true };
  const parsed = tool.input.safeParse(input);
  if (!parsed.success)
    return {
      content: `輸入不符合格式：${parsed.error.message}`,
      isError: true,
    };
  try {
    return { content: tool.run(parsed.data), isError: false };
  } catch (error) {
    if (error instanceof LlmToolError)
      return { content: error.message, isError: true };
    throw error;
  }
}

// MOCK_AI runs the scripted tool calls through the real tools (so their
// errors still surface in tests), counting each round as a call.
async function mockToolReply<S extends z.ZodType>(
  req: LlmToolRequest<S>,
): Promise<z.infer<S> | undefined> {
  if (!getMockMode() || !req.mock) return undefined;
  for (const round of (req.mockToolRounds?.() ?? []).slice(
    0,
    req.maxToolRounds,
  )) {
    recordUsage(null);
    req.onToolRound?.(round);
    for (const call of round) runTool(req.tools, call.name, call.input);
  }
  return mockReply(req);
}

/**
 * Like generateObject, but the model may first call read-only tools, for up
 * to `maxToolRounds` rounds. Every round is a request through the same
 * client, so each one counts against the daily budget and is recorded.
 * The loop is ours rather than the SDK's beta tool runner, so the round
 * limit and MOCK_AI apply on every turn.
 */
export async function generateObjectWithTools<S extends z.ZodType>(
  req: LlmToolRequest<S>,
): Promise<z.infer<S>> {
  const mocked = await mockToolReply(req);
  if (mocked !== undefined) return mocked;
  const tools = req.tools.map(toolParam);
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: req.user },
  ];
  let retried = false;
  for (let round = 0; ; round++) {
    const lastRound = round >= req.maxToolRounds;
    const message = await getClient().messages.create(
      // Out of rounds: tool_choice none makes this one reply (forcing a call
      // isn't allowed on Haiku 5.5, and isn't wanted).
      {
        ...requestParams(req),
        messages,
        tools,
        tool_choice: { type: lastRound ? "none" : "auto" },
      },
      { signal: req.signal },
    );
    if (message.stop_reason !== "tool_use" || lastRound) {
      const reply = readReply(message, req.schema);
      const retry = req.retryUnfinished;
      if (retried || lastRound || !retry?.isUnfinished(reply)) return reply;
      // It answered before it was done (often before looking anything up):
      // one more turn, which still counts as a round.
      retried = true;
      messages.push({ role: "assistant", content: message.content });
      messages.push({ role: "user", content: retry.message });
      continue;
    }
    recordUsage(message.usage);
    // The whole turn goes back unchanged, thinking blocks included.
    messages.push({ role: "assistant", content: message.content });
    const calls = message.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );
    req.onToolRound?.(
      calls.map((block) => ({ name: block.name, input: block.input })),
    );
    const results = calls.map((block): Anthropic.ToolResultBlockParam => {
      const { content, isError } = runTool(req.tools, block.name, block.input);
      return {
        type: "tool_result",
        tool_use_id: block.id,
        content,
        ...(isError && { is_error: true }),
      };
    });
    // All of a round's results in one message, so parallel calls stay parallel.
    messages.push({ role: "user", content: results });
  }
}

/**
 * Streams one request: `onText` gets the reply's JSON text so far after each
 * piece arrives. Resolves to the reply checked against `schema`.
 */
export async function streamObject<S extends z.ZodType>(
  req: LlmRequest<S>,
  onText: (textSoFar: string) => void,
): Promise<z.infer<S>> {
  const mocked = await mockReply(req);
  if (mocked !== undefined) {
    onText(JSON.stringify(mocked));
    return mocked;
  }
  const stream = getClient().messages.stream(requestParams(req), {
    signal: req.signal,
  });
  stream.on("text", (_delta, snapshot) => onText(snapshot));
  return readReply(await stream.finalMessage(), req.schema);
}

// Message Batches (half price, results within a day): for packaging-time
// work no one waits on, such as the OSM place descriptions (ADR-0026). Each
// request has the same shape as generateObject's and goes through the same
// client, so MOCK_AI blocks it too; each reply is checked the same way.

export type LlmBatchRequest = Anthropic.Messages.BatchCreateParams.Request;

export function llmBatchRequest<S extends z.ZodType>(
  customId: string,
  req: LlmRequest<S>,
): LlmBatchRequest {
  return { custom_id: customId, params: requestParams(req) };
}

export async function createLlmBatch(
  requests: LlmBatchRequest[],
): Promise<Anthropic.Messages.MessageBatch> {
  return getClient().messages.batches.create({ requests });
}

export async function retrieveLlmBatch(
  id: string,
): Promise<Anthropic.Messages.MessageBatch> {
  return getClient().messages.batches.retrieve(id);
}

/** One batch result: the checked reply, or why there is none. */
export type LlmBatchResult<S extends z.ZodType> =
  | { customId: string; ok: true; value: z.infer<S>; usage: Anthropic.Usage }
  | { customId: string; ok: false; error: string };

/** The results of an ended batch, each reply checked against `schema`. */
export async function* llmBatchResults<S extends z.ZodType>(
  id: string,
  schema: S,
): AsyncGenerator<LlmBatchResult<S>> {
  for await (const result of await getClient().messages.batches.results(id)) {
    const customId = result.custom_id;
    if (result.result.type !== "succeeded") {
      yield { customId, ok: false, error: result.result.type };
      continue;
    }
    const message = result.result.message;
    try {
      yield {
        customId,
        ok: true,
        value: readReply(message, schema),
        usage: message.usage,
      };
    } catch (err) {
      yield { customId, ok: false, error: String(err) };
    }
  }
}
