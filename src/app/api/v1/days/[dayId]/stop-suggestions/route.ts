import { NextResponse } from "next/server";
import { z } from "zod";
import {
  MAX_NAME_LENGTH,
  MAX_NAME_LIST_LENGTH,
  MAX_TEXT_LENGTH,
} from "@/lib/inputLimits";
import { prisma, j } from "@/lib/db";
import type { StopCandidate } from "@/types/itinerary";
import { getMockMode, mockDelay, MOCK_FIXTURES } from "@/lib/mockAi";
import { findStopCandidates } from "@/lib/stopCandidates";
import { internalErrorResponse } from "@/lib/apiError";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { chargePaidEdit } from "@/lib/quota";
import { requestPlaceSource } from "@/lib/requestSources";
import { loadItinerarySources } from "@/lib/osm/itinerarySources";
import { enterTripSources } from "@/lib/requestSourceContext";

// The stop pickers' candidates: the search lives in src/lib/stopCandidates.ts.

const RequestSchema = z.object({
  itineraryId: z.string().min(1),
  // context goes into the LLM prompt; excludeNames only filters.
  context: z.string().max(MAX_TEXT_LENGTH).optional(),
  excludeNames: z
    .array(z.string().max(MAX_NAME_LENGTH))
    .max(MAX_NAME_LIST_LENGTH)
    .optional(),
  // Only set when called from the single-stop "換一個" picker — a specific
  // stop being replaced, as opposed to the day-level bulk-add flow, which
  // has no single stop to scope a candidate history log to.
  stopId: z.string().min(1).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ dayId: string }> },
) {
  try {
    const { dayId } = await params;
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { itineraryId, context, excludeNames, stopId } = parsed.data;

    // Keep a full history of every candidate batch shown for this stop, even
    // after the user picks a different one, so it can be reviewed later —
    // only meaningful when a specific stop is being replaced (not the
    // day-level bulk-add flow, which has no stopId to scope it to).
    const logCandidates = (candidates: StopCandidate[]) =>
      stopId
        ? prisma.stopCandidateLog.create({
            data: { itineraryId, dayId, stopId, candidates: j(candidates) },
          })
        : Promise.resolve();

    // The day's own names keep a candidate it already has out (ADR-0004).
    const access = await authorizeItinerary(itineraryId, { dayIds: [dayId] });
    if (!access.ok) return access.response;
    const { itinerary } = access;
    // An OpenStreetMap trip edits from its own place files (PLAN-010, ADR-0025).
    const sources = await loadItinerarySources(itinerary);
    if (sources instanceof NextResponse) return sources;
    if (sources) enterTripSources(sources);
    // Paid edit: counts against the caller's daily quota (plan/access-control.md §2).
    const charged = await chargePaidEdit(request, access.actor, itineraryId);
    if (charged) return charged;

    const mockMode = getMockMode();
    if (mockMode === "error") {
      return NextResponse.json(
        { error: "Mock AI error (MOCK_AI=error)" },
        { status: 500 },
      );
    }
    if (mockMode === "slow" || mockMode === "fixture") {
      await mockDelay(mockMode === "slow" ? 3500 : 0);
      return NextResponse.json({
        candidates: MOCK_FIXTURES.stopCandidates,
        isFallback: false,
      });
    }

    const found = await findStopCandidates({
      days: itinerary.days as Record<string, unknown>[],
      dayId,
      stopId,
      excludeNames,
      context,
      title: itinerary.title,
      placeSource: requestPlaceSource(),
    });
    if (!found.ok)
      return NextResponse.json(
        { error: found.error },
        { status: found.status },
      );

    await logCandidates(found.candidates);
    return NextResponse.json({
      candidates: found.candidates,
      isFallback: found.isFallback,
    });
  } catch (error) {
    return internalErrorResponse(
      "Stop Suggestions Error",
      error,
      "Failed to fetch suggestions",
    );
  }
}
