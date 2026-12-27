import { NextResponse } from "next/server";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { internalErrorResponse } from "@/lib/apiError";
import {
  decideProposal,
  ProposalRequestSchema,
  searchProposalStep,
} from "@/lib/chat/proposals";
import { loadItinerarySources } from "@/lib/osm/itinerarySources";
import { enterTripSources } from "@/lib/requestSourceContext";

// Confirm, cancel, or report the pick for one chat proposal (PLAN-004), or
// search one step's places again (PLAN-018).
// Logic lives in src/lib/chat/proposals.ts.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; proposalId: string }> },
) {
  try {
    const { id, proposalId } = await params;
    const parsed = ProposalRequestSchema.safeParse(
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
    if (access.actor.kind === "guest") {
      return NextResponse.json(
        { error: "登入後才能使用聊天助理。", code: "sign_in_required" },
        { status: 403 },
      );
    }
    // An OpenStreetMap trip edits from its own place files (PLAN-010, ADR-0025).
    const sources = await loadItinerarySources(access.itinerary);
    if (sources instanceof NextResponse) return sources;
    if (sources) enterTripSources(sources);
    const context = { request, actor: access.actor };
    if (parsed.data.decision === "search")
      return await searchProposalStep(
        access.itinerary,
        proposalId,
        parsed.data,
        context,
      );
    return await decideProposal(
      access.itinerary,
      proposalId,
      parsed.data.decision,
      context,
      parsed.data.choices,
    );
  } catch (error) {
    return internalErrorResponse(
      "Chat proposal",
      error,
      "Failed to update the proposal",
    );
  }
}
