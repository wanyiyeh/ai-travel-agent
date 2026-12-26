import { NextResponse } from "next/server";
import { z } from "zod";
import { internalErrorResponse } from "@/lib/apiError";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { prisma, j } from "@/lib/db";
import { MAX_NAME_LENGTH } from "@/lib/inputLimits";
import { findDayIndex } from "@/lib/itineraryDays";
import { TripPreferencesSchema } from "@/lib/schemas";
import {
  placeWanted,
  savedUnplaced,
  stillUnplaced,
  withoutUnplaced,
} from "@/lib/unplacedWanted";

// 還沒排進去 (PLAN-017): put a wanted place on a day, or take a name off the
// list. The place comes from the trip's own config, never the request, and
// nothing here calls Claude or Google.

const id = z.string().min(1).max(MAX_NAME_LENGTH);
const PlaceSchema = z.object({
  /** As it's listed. */
  name: id,
  dayId: id,
  /** The stop of that day it takes the place of; that one goes to the trash. */
  replaceStopId: id.optional(),
});
const RemoveSchema = z.object({ name: id });

const NOT_LISTED = { error: "這個地方已經不在清單裡，請重新整理" };

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: itineraryId } = await params;
    const access = await authorizeItinerary(itineraryId);
    if (!access.ok) return access.response;
    const parsed = PlaceSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const { name, dayId, replaceStopId } = parsed.data;

    const days = access.itinerary.days as Record<string, unknown>[];
    const config = (access.itinerary.config ?? {}) as Record<string, unknown>;
    const wanted = stillUnplaced(savedUnplaced(config), days).find(
      (u) => u.name === name,
    );
    if (!wanted) return NextResponse.json(NOT_LISTED, { status: 404 });
    if (!wanted.place) {
      return NextResponse.json(
        { error: "這個地方不能加進行程" },
        { status: 400 },
      );
    }
    const day = days[findDayIndex(days, dayId)];
    if (!day) {
      return NextResponse.json({ error: "Day not found" }, { status: 404 });
    }

    const preferences = TripPreferencesSchema.safeParse(config.preferences);
    const placed = placeWanted(day, wanted.place, {
      replaceStopId,
      pace: preferences.data?.pace ?? "moderate",
    });
    if (!placed.ok) {
      return placed.error === "stop_is_fixed"
        ? NextResponse.json(
            { error: "固定行程和城市間交通不能換掉" },
            { status: 400 },
          )
        : NextResponse.json({ error: "Stop not found" }, { status: 404 });
    }

    // One transaction: never on a day and still listed, nor swapped out
    // without a way back.
    const { replaced } = placed;
    await prisma.$transaction([
      prisma.itinerary.update({
        where: { id: itineraryId },
        data: { days: j(days), config: j(withoutUnplaced(config, name)) },
      }),
      ...(replaced
        ? [
            prisma.deletedStop.create({
              data: {
                itineraryId,
                dayId,
                dayNumber: day.day as number,
                originalIndex: replaced.index,
                stop: j(replaced.stop),
              },
            }),
          ]
        : []),
    ]);
    return NextResponse.json({ stop: placed.stop, dayId });
  } catch (error) {
    return internalErrorResponse(
      "Place Wanted Error",
      error,
      "Failed to add the place",
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: itineraryId } = await params;
    const access = await authorizeItinerary(itineraryId);
    if (!access.ok) return access.response;
    const parsed = RemoveSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const config = (access.itinerary.config ?? {}) as Record<string, unknown>;
    if (!savedUnplaced(config).some((u) => u.name === parsed.data.name))
      return NextResponse.json(NOT_LISTED, { status: 404 });
    await prisma.itinerary.update({
      where: { id: itineraryId },
      data: { config: j(withoutUnplaced(config, parsed.data.name)) },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return internalErrorResponse(
      "Remove Wanted Error",
      error,
      "Failed to remove the place",
    );
  }
}
