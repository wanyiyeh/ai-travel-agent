import { NextResponse } from "next/server";
import { prisma, j } from "@/lib/db";
import { internalErrorResponse } from "@/lib/apiError";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { chargePaidEdit } from "@/lib/quota";
import {
  RestructureRequestSchema,
  droppedBookedDay,
  restructureItinerary,
} from "@/lib/restructureItinerary";
import { retitleForDayCount } from "@/lib/tripTitle";
import {
  citiesOutsideOsmTrip,
  loadItinerarySources,
  OSM_NEW_CITY_LIMIT,
} from "@/lib/osm/itinerarySources";
import { enterTripSources } from "@/lib/requestSourceContext";

// Rebuilds the entire itinerary from a user-declared list of cities
// (src/lib/restructureItinerary.ts). Runs as a single read-modify-write so
// the result is applied atomically — see the "no shared save/recalculate
// function" note in the plan for why every other day-mutating route in this
// codebase instead serializes its calls client-side.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: itineraryId } = await params;
    const body = await request.json();
    const parsed = RestructureRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const { cities } = parsed.data;

    const access = await authorizeItinerary(itineraryId);
    if (!access.ok) return access.response;
    const { itinerary } = access;
    // An OpenStreetMap trip edits from its own place files (PLAN-010, ADR-0025).
    const sources = await loadItinerarySources(itinerary);
    if (sources instanceof NextResponse) return sources;
    if (sources) enterTripSources(sources);
    // Must-see places are OpenStreetMap places (ADR-0037); a Google trip has none.
    if (!sources && cities.some((c) => c.mustSee.length > 0))
      return NextResponse.json(
        { error: "只有 OpenStreetMap 行程可以指定必去景點" },
        { status: 400 },
      );
    // A booked day is always kept, so a request that drops one is refused — before it's charged.
    const dropped = droppedBookedDay(itinerary.days, itinerary.config, cities);
    if (dropped) return NextResponse.json({ error: dropped }, { status: 400 });
    const outside = await citiesOutsideOsmTrip(
      cities.filter((c) => c.isNew).map((c) => c.name),
    );
    if (outside.length > 0)
      return NextResponse.json({ error: OSM_NEW_CITY_LIMIT }, { status: 400 });
    // Paid edit: counts against the caller's daily quota (plan/access-control.md §2).
    const charged = await chargePaidEdit(request, access.actor, itineraryId);
    if (charged) return charged;

    const result = await restructureItinerary(
      itinerary.days,
      itinerary.config,
      cities,
      itineraryId,
    );
    const deletedDayRows = result.discarded.map(({ originalIndex, day }) => ({
      itineraryId,
      originalIndex,
      day: j(day),
    }));

    await prisma.$transaction([
      prisma.itinerary.update({
        where: { id: itineraryId },
        data: {
          days: j(result.days),
          config: j(result.config),
          title: retitleForDayCount(
            itinerary.title,
            Array.isArray(itinerary.days) ? itinerary.days.length : 0,
            result.days.length,
          ),
        },
      }),
      ...(deletedDayRows.length > 0
        ? [prisma.deletedDay.createMany({ data: deletedDayRows })]
        : []),
    ]);

    return NextResponse.json({
      success: true,
      removedDayCount: result.discarded.length,
      addedDayCount: result.addedDayCount,
      warnings: result.warnings,
    });
  } catch (error) {
    return internalErrorResponse(
      "Restructure Itinerary Error",
      error,
      "Failed to restructure itinerary",
    );
  }
}
