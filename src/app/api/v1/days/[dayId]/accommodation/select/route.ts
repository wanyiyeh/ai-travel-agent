import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, j } from "@/lib/db";
import { AccommodationSchema, OsmPlaceFieldsShape } from "@/lib/schemas";
import { getMockMode, mockDelay } from "@/lib/mockAi";
import { findDayIndex } from "@/lib/itineraryDays";
import { internalErrorResponse } from "@/lib/apiError";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { MAX_TEXT_LENGTH } from "@/lib/inputLimits";

const RequestSchema = z.object({
  itineraryId: z.string().min(1),
  accommodation: AccommodationSchema.extend({
    ...OsmPlaceFieldsShape,
    // An OpenStreetMap stay's packaged description (ADR-0026).
    description: z.string().max(MAX_TEXT_LENGTH).optional(),
  }),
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

    const { itineraryId, accommodation } = parsed.data;

    const access = await authorizeItinerary(itineraryId);
    if (!access.ok) return access.response;
    const { itinerary } = access;

    const mockMode = getMockMode();
    if (mockMode === "error") {
      return NextResponse.json(
        { error: "Mock AI error (MOCK_AI=error)" },
        { status: 500 },
      );
    }
    // No AI/Places calls happen in this route (the candidate was already
    // fetched by /regenerate) — "slow" just adds latency for spinner testing,
    // "fixture" behaves identically to the real path since there's nothing to fake.
    if (mockMode === "slow") {
      await mockDelay(1500);
    }

    const days = itinerary.days as Record<string, unknown>[];
    const dayIndex = findDayIndex(days, dayId);

    if (dayIndex === -1) {
      return NextResponse.json({ error: "Day not found" }, { status: 404 });
    }

    // No cache write here: the query would be Google's own name for the place,
    // and a business name may not be stored, even as a key (ADR-0004).

    days[dayIndex] = { ...days[dayIndex], accommodation };

    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: { days: j(days) },
    });

    return NextResponse.json({ success: true, accommodation });
  } catch (error) {
    return internalErrorResponse(
      "Accommodation Select Error",
      error,
      "Failed to select accommodation",
    );
  }
}
