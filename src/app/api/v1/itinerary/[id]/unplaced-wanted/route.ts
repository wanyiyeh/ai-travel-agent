import { NextResponse } from "next/server";
import { z } from "zod";
import { internalErrorResponse } from "@/lib/apiError";
import { authorizeItinerary } from "@/lib/auth/ownership";
import { j, prisma } from "@/lib/db";
import { MAX_NAME_LENGTH } from "@/lib/inputLimits";
import { TripPreferencesSchema } from "@/lib/schemas";
import {
  isReplaceableStop,
  stillUnplaced,
  takesWantedPlace,
  wantedStopOf,
} from "@/lib/unplacedWanted";
import type { UnplacedWanted } from "@/lib/wantedPlaces";
import type { Day } from "@/types/itinerary";

// 還沒排進去 (PLAN-017): POST puts a wanted place the trip was saved without
// on a day, DELETE takes a name off the list. The place is the one stored
// with the trip, so nothing is looked up and no quota is charged.

const AddSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  dayId: z.string().min(1).max(MAX_NAME_LENGTH),
  /** The stop to make way for it, which goes to the trash. */
  replaceStopId: z.string().min(1).max(MAX_NAME_LENGTH).optional(),
});

const RemoveSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
});

type Params = { params: Promise<{ id: string }> };

const refuse = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** The trip's config and its list, and the config with a name off the list. */
function listOf(stored: unknown) {
  const config = (stored ?? {}) as Record<string, unknown>;
  const list = (config.unplacedWanted ?? []) as UnplacedWanted[];
  const without = (name: string) => {
    const left = list.filter((item) => item.name !== name);
    return { ...config, unplacedWanted: left.length ? left : undefined };
  };
  return { config, list, without };
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const parsed = AddSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return refuse("Invalid request", 400);
    const { name, dayId, replaceStopId } = parsed.data;

    const access = await authorizeItinerary(id);
    if (!access.ok) return access.response;
    const { config, list, without } = listOf(access.itinerary.config);
    const days = access.itinerary.days as unknown as Day[];

    const item = list.find((u) => u.name === name);
    if (!item) return refuse("這個地方已經不在清單裡", 404);
    if (!item.place) return refuse("這個地方不能加入行程", 400);
    if (!stillUnplaced([item], days).length)
      return refuse("這個地方已經在行程裡", 409);
    const day = days.find((d) => d.id === dayId);
    if (!day) return refuse("這一天已經不在行程裡", 404);
    if (!takesWantedPlace(day)) return refuse("這一天不能加景點", 400);

    const preferences = TripPreferencesSchema.safeParse(
      config.preferences,
    ).data;
    const stop = wantedStopOf(item.place, preferences?.pace ?? "moderate");
    const index = replaceStopId
      ? day.stops.findIndex((s) => s.id === replaceStopId)
      : day.stops.length;
    if (index < 0) return refuse("要換掉的景點已經不在這一天", 404);
    const replaced = replaceStopId ? day.stops[index] : undefined;
    if (replaced && !isReplaceableStop(replaced, day))
      return refuse("這個行程不能換掉", 400);
    day.stops.splice(index, replaced ? 1 : 0, {
      ...stop,
      // The same part of the day, until its transport is worked out again.
      ...(replaced?.time_of_day ? { time_of_day: replaced.time_of_day } : {}),
    });

    await prisma.$transaction([
      prisma.itinerary.update({
        where: { id },
        data: { days: j(days), config: j(without(name)) },
      }),
      ...(replaced
        ? [
            prisma.deletedStop.create({
              data: {
                itineraryId: id,
                dayId,
                dayNumber: day.day,
                originalIndex: index,
                stop: j(replaced),
              },
            }),
          ]
        : []),
    ]);
    return NextResponse.json({ success: true, stopId: stop.id });
  } catch (error) {
    return internalErrorResponse(
      "Unplaced Wanted Add Error",
      error,
      "Failed to add the place",
    );
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const parsed = RemoveSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) return refuse("Invalid request", 400);

    const access = await authorizeItinerary(id);
    if (!access.ok) return access.response;
    const { without } = listOf(access.itinerary.config);
    await prisma.itinerary.update({
      where: { id },
      data: { config: j(without(parsed.data.name)) },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return internalErrorResponse(
      "Unplaced Wanted Remove Error",
      error,
      "Failed to remove the name",
    );
  }
}
