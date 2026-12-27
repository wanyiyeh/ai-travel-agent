import { z } from "zod";
import { prisma, j } from "@/lib/db";
import type { Actor } from "@/lib/auth/actor";
import type { OwnedItinerary } from "@/lib/auth/ownership";
import { MAX_NAME_LENGTH } from "@/lib/inputLimits";
import {
  chatAllowance,
  quotaExceededResponse,
  recordUsage,
  type ChatAllowance,
} from "@/lib/quota";
import { requestFingerprint } from "@/lib/requestFingerprint";
import { internalErrorResponse, newRequestId } from "@/lib/apiError";
import { MEAL_TYPES } from "@/types/itinerary";
import {
  answerChatMessage,
  CHAT_HISTORY_MESSAGES,
  CHAT_MESSAGE_MAX_LENGTH,
  type ChatAnswer,
  type StopRef,
} from "@/lib/chat/assistant";
import type { KnowledgeSource } from "@/lib/chat/knowledge";

// Reading and sending chat messages for an itinerary the caller owns
// (PLAN-004). The route checks ownership; this keeps the conversation and
// the quota. Proposals are stored here and applied elsewhere (#371, #372).

// A whole trip's stops, meals and lodging, with room to spare.
export const CHAT_MAX_SHOWN_NAMES = 400;

const Id = z.string().min(1).max(MAX_NAME_LENGTH);

export const SendChatSchema = z.object({
  message: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
  shownNames: z
    .array(
      z.object({
        ref: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("stop"), stopId: Id }),
          z.object({
            kind: z.literal("meal"),
            dayId: Id,
            mealType: z.enum(MEAL_TYPES),
          }),
          z.object({ kind: z.literal("accommodation"), dayId: Id }),
        ]),
        name: z.string().max(MAX_NAME_LENGTH),
      }),
    )
    .max(CHAT_MAX_SHOWN_NAMES)
    .default([]),
});
export type SendChatInput = z.infer<typeof SendChatSchema>;

export interface ChatProposalView {
  id: string;
  action: string;
  params: unknown;
  status: string;
}

export interface ChatMessageView {
  id: string;
  role: "user" | "assistant";
  category: string | null;
  content: string;
  cards: {
    transport: StopRef[];
    places: StopRef[];
    /** The articles a travel-knowledge answer cites (#551). */
    sources: KnowledgeSource[];
  };
  proposals: ChatProposalView[];
  createdAt: string;
}

const NO_CARDS: ChatMessageView["cards"] = {
  transport: [],
  places: [],
  sources: [],
};

type StoredMessage = {
  id: string;
  role: string;
  category: string | null;
  content: string;
  cards: string | null;
  createdAt: Date;
  proposals: {
    id: string;
    action: string;
    params: string;
    status: string;
    createdAt: Date;
  }[];
};

function view(message: StoredMessage): ChatMessageView {
  return {
    id: message.id,
    role: message.role === "assistant" ? "assistant" : "user",
    category: message.category,
    content: message.content,
    // Over the defaults: messages from before #551 have no sources.
    cards: {
      ...NO_CARDS,
      ...(message.cards
        ? (JSON.parse(message.cards) as Partial<ChatMessageView["cards"]>)
        : {}),
    },
    proposals: [...message.proposals]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((p) => ({
        id: p.id,
        action: p.action,
        params: JSON.parse(p.params),
        status: p.status,
      })),
    createdAt: message.createdAt.toISOString(),
  };
}

/** The whole conversation, oldest first. */
export async function loadConversation(
  itineraryId: string,
): Promise<ChatMessageView[]> {
  const messages = await prisma.chatMessage.findMany({
    where: { itineraryId },
    orderBy: { createdAt: "asc" },
    include: { proposals: true },
  });
  return messages.map(view);
}

async function recentHistory(itineraryId: string) {
  const recent = await prisma.chatMessage.findMany({
    where: { itineraryId },
    orderBy: { createdAt: "desc" },
    take: CHAT_HISTORY_MESSAGES,
    select: { role: true, content: true },
  });
  return recent.reverse().map((m) => ({
    role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: m.content,
  }));
}

/** Day 1's date (YYYY-MM-DD), or "" when the trip has none. */
export function departureDateOf(config: unknown): string {
  const flightInfo = (
    config as { flightInfo?: { departureDate?: unknown } } | null
  )?.flightInfo;
  return typeof flightInfo?.departureDate === "string"
    ? flightInfo.departureDate
    : "";
}

// The off-topic lock is announced before it closes, so it never comes as a surprise.
function offTopicNote(answer: ChatAnswer, before: ChatAllowance): string {
  if (answer.category !== "off_topic" || before.offTopicLeft === null)
    return "";
  const left = before.offTopicLeft - 1;
  return left > 0
    ? `\n（今天還可以再離題 ${left} 次，之後聊天會暫停到明天。）`
    : "\n（今天的聊天已暫停，明天再來吧。）";
}

export async function chatAllowanceFor(
  actor: Actor,
  request: Request,
): Promise<ChatAllowance> {
  return chatAllowance(actor, requestFingerprint(request));
}

/** The response type of a streamed reply: one JSON object per line. */
export const CHAT_STREAM_TYPE = "application/x-ndjson";

/** One line of a streamed reply: progress, then the result or an error. */
export type ChatStreamEvent =
  | { progress: string }
  | { result: { messages: ChatMessageView[]; allowance: ChatAllowance } }
  | { error: string; requestId: string };

const ASSISTANT_UNAVAILABLE = "助理暫時無法回覆，請稍後再試。";

/**
 * Answers one message and stores it with the reply. A failed model call
 * stores nothing and charges nothing, so the owner can send it again.
 * With `stream`, the reply comes as ChatStreamEvent lines, progress first
 * (#408); a refusal before the model runs (quota) is a plain JSON response
 * either way.
 */
export async function sendChatMessage(
  request: Request,
  actor: Actor,
  itinerary: OwnedItinerary,
  input: SendChatInput,
  stream = false,
): Promise<Response> {
  const fingerprint = requestFingerprint(request);
  const before = await chatAllowance(actor, fingerprint);
  if (before.blocked) return quotaExceededResponse(before.blocked);

  const answerAndStore = async (onProgress?: (text: string) => void) => {
    const answer = await answerChatMessage(
      {
        message: input.message,
        days: itinerary.days,
        departureDate: departureDateOf(itinerary.config),
        config: itinerary.config,
        history: await recentHistory(itinerary.id),
        shownNames: input.shownNames,
        signal: request.signal,
      },
      onProgress,
    );
    return storeAnswer(actor, itinerary, input, answer, before, fingerprint);
  };

  if (!stream) {
    try {
      return Response.json(await answerAndStore());
    } catch (error) {
      return internalErrorResponse("Chat", error, ASSISTANT_UNAVAILABLE, 502);
    }
  }

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatStreamEvent) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        send({
          result: await answerAndStore((progress) => send({ progress })),
        });
      } catch (error) {
        // As internalErrorResponse: the details go to the log only.
        const requestId = newRequestId();
        console.error(`[Chat] requestId=${requestId}`, error);
        send({ error: ASSISTANT_UNAVAILABLE, requestId });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": CHAT_STREAM_TYPE, "Cache-Control": "no-store" },
  });
}

async function storeAnswer(
  actor: Actor,
  itinerary: OwnedItinerary,
  input: SendChatInput,
  answer: ChatAnswer,
  before: ChatAllowance,
  fingerprint: ReturnType<typeof requestFingerprint>,
): Promise<{ messages: ChatMessageView[]; allowance: ChatAllowance }> {
  const now = Date.now();
  const cards =
    answer.transportCards.length ||
    answer.placeCards.length ||
    answer.sources.length
      ? j({
          transport: answer.transportCards,
          places: answer.placeCards,
          sources: answer.sources,
        })
      : null;
  const [userMessage, assistantMessage] = await prisma.$transaction([
    prisma.chatMessage.create({
      data: {
        itineraryId: itinerary.id,
        role: "user",
        content: input.message,
        createdAt: new Date(now),
      },
      include: { proposals: true },
    }),
    prisma.chatMessage.create({
      data: {
        itineraryId: itinerary.id,
        role: "assistant",
        category: answer.category,
        content: answer.reply + offTopicNote(answer, before),
        cards,
        // A millisecond later, so the reply always sorts after the question.
        createdAt: new Date(now + 1),
        proposals: {
          create: answer.proposals.map((p, i) => ({
            action: p.action,
            params: j(p.params),
            createdAt: new Date(now + 1 + i),
          })),
        },
      },
      include: { proposals: true },
    }),
  ]);

  if (!actor.isAdmin && !answer.free) {
    const owner = { userId: actor.userId, isGuest: actor.kind === "guest" };
    await recordUsage("chat", owner, fingerprint, itinerary.id);
    if (answer.category === "off_topic")
      await recordUsage("chat_off_topic", owner, fingerprint, itinerary.id);
  }

  return {
    messages: [view(userMessage), view(assistantMessage)],
    allowance: await chatAllowance(actor, fingerprint),
  };
}
