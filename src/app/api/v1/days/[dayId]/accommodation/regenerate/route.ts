import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, j } from "@/lib/db";
import { getMockMode, mockDelay, MOCK_FIXTURES } from "@/lib/mockAi";
import { findLodgingCandidates } from "@/lib/lodgingCandidates";
import { internalErrorResponse } from "@/lib/apiError";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { chargePaidEdit } from "@/lib/quota";
import { requestPlaceSource } from "@/lib/requestSources";
import { loadItinerarySources } from "@/lib/osm/itinerarySources";
import { enterTripSources } from "@/lib/requestSourceContext";

// The 換一家 picker for a day's lodging: the candidates come from src/lib/lodgingCandidates.ts.

const RequestSchema = z.object({
  itineraryId: z.string().min(1),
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

    const { itineraryId } = parsed.data;

    // The current lodging's name keeps it out of the new list (ADR-0004).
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
        success: true,
        candidates: MOCK_FIXTURES.accommodationCandidates,
      });
    }

    const found = await findLodgingCandidates({
      days: itinerary.days as Record<string, unknown>[],
      dayId,
      config: itinerary.config,
      placeSource: requestPlaceSource(),
    });
    if (!found.ok)
      return NextResponse.json(
        { error: found.error },
        { status: found.status },
      );
    const { candidates } = found;

    // Keep a full history of every candidate batch shown for this day, even
    // after the user picks a different one, so it can be reviewed later.
    await prisma.accommodationCandidateLog.create({
      data: { itineraryId, dayId, candidates: j(candidates) },
    });

    // The picker says the list holds only stays that take dogs.
    return NextResponse.json({
      success: true,
      candidates,
      ...(found.petFriendlyOnly ? { petFriendlyOnly: true } : {}),
    });
  } catch (error) {
    return internalErrorResponse(
      "Accommodation Candidates Error",
      error,
      "Failed to fetch accommodation candidates",
    );
  }
}
