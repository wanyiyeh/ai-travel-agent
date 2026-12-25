import { after, NextResponse } from "next/server";
import {
  authorizeItinerary,
  authorizeItineraryRead,
} from "@/lib/auth/ownership";
import { internalErrorResponse } from "@/lib/apiError";
import {
  CHAT_STREAM_TYPE,
  chatAllowanceFor,
  loadConversation,
  SendChatSchema,
  sendChatMessage,
} from "@/lib/chat/conversation";
import { warmTripKnowledge } from "@/lib/chat/knowledge";
import { loadItinerarySources } from "@/lib/osm/itinerarySources";
import { enterTripSources } from "@/lib/requestSourceContext";

// The itinerary chat assistant (PLAN-004, ADR-0013): signed-in owners only.
// On an admin-published example anyone may read the owner's conversation, as
// a read-only demo; sending stays the owner's. Logic lives in
// src/lib/chat/conversation.ts.

function guestsSignInFirst() {
  return NextResponse.json(
    { error: "登入後才能使用聊天助理。", code: "sign_in_required" },
    { status: 403 },
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const access = await authorizeItineraryRead(id);
    if (!access.ok) return access.response;
    if (access.access === "public") {
      return NextResponse.json({
        messages: await loadConversation(id),
        allowance: null,
        readOnly: true,
      });
    }
    if (!access.actor || access.actor.kind === "guest")
      return guestsSignInFirst();
    // The chat was just opened: load what a travel question needs once this
    // response is out, so the first question doesn't meet a cold model
    // (ADR-0045). Here, not a route of its own, which Vercel could run in
    // another function's memory.
    const { config } = access.itinerary;
    after(() => warmTripKnowledge(config));
    const [messages, allowance] = await Promise.all([
      loadConversation(id),
      chatAllowanceFor(access.actor, request),
    ]);
    return NextResponse.json({ messages, allowance, readOnly: false });
  } catch (error) {
    return internalErrorResponse(
      "Chat GET",
      error,
      "Failed to load the conversation",
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const parsed = SendChatSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const access = await authorizeItinerary(id);
    if (!access.ok) return access.response;
    if (access.actor.kind === "guest") return guestsSignInFirst();
    // An OpenStreetMap trip edits from its own place files (PLAN-010, ADR-0025).
    const sources = await loadItinerarySources(access.itinerary);
    if (sources instanceof NextResponse) return sources;
    if (sources) enterTripSources(sources);
    // A panel left open can reach a new, cold instance: start loading now,
    // and let it finish even if the reply is sent first.
    after(warmTripKnowledge(access.itinerary.config));
    // The panel asks for progress lines while the reply is on its way (#408).
    const stream =
      request.headers.get("accept")?.includes(CHAT_STREAM_TYPE) ?? false;
    return await sendChatMessage(
      request,
      access.actor,
      access.itinerary,
      parsed.data,
      stream,
    );
  } catch (error) {
    return internalErrorResponse(
      "Chat POST",
      error,
      "Failed to send the message",
    );
  }
}
