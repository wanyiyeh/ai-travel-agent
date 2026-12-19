import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, j } from "@/lib/db";
import { getMockMode, mockDelay, mockMealCandidates } from "@/lib/mockAi";
import { findMealCandidates } from "@/lib/mealCandidates";
import { isMealType } from "@/types/itinerary";
import { internalErrorResponse } from "@/lib/apiError";
import { PICKER_REQUEST_MAX_LENGTH } from "@/lib/inputLimits";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { chargePaidEdit } from "@/lib/quota";
import { requestPlaceSource } from "@/lib/requestSources";
import { loadItinerarySources } from "@/lib/osm/itinerarySources";
import { enterTripSources } from "@/lib/requestSourceContext";

// The 換一家 picker for a meal: the candidates come from src/lib/mealCandidates.ts.

const RequestSchema = z.object({
  itineraryId: z.string().min(1),
  // The traveler's own words for what to eat, from a chat proposal (PLAN-004):
  // searched as text near the day and listed first.
  request: z.string().trim().min(1).max(PICKER_REQUEST_MAX_LENGTH).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ dayId: string; mealType: string }> },
) {
  try {
    const { dayId, mealType } = await params;
    if (!isMealType(mealType)) {
      return NextResponse.json({ error: "Invalid meal type" }, { status: 400 });
    }

    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { itineraryId, request: wanted } = parsed.data;

    const access = await authorizeItinerary(itineraryId);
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
        candidates: mockMealCandidates(wanted),
      });
    }

    const found = await findMealCandidates({
      days: itinerary.days as Record<string, unknown>[],
      dayId,
      mealType,
      config: itinerary.config,
      wanted,
      placeSource: requestPlaceSource(),
    });
    if (!found.ok)
      return NextResponse.json(
        { error: found.error },
        { status: found.status },
      );
    const { candidates } = found;

    // Keep a full history of every candidate batch shown for this meal slot,
    // even after the user picks a different one, so it can be reviewed later.
    await prisma.mealCandidateLog.create({
      data: { itineraryId, dayId, mealType, candidates: j(candidates) },
    });

    return NextResponse.json({ success: true, candidates });
  } catch (error) {
    return internalErrorResponse(
      "Meal Candidates Error",
      error,
      "Failed to fetch meal candidates",
    );
  }
}
