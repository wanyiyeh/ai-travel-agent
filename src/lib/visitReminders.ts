import type { PlaceSource } from "@/lib/placeSource";

// PLAN-020 (#685, ADR-0065): what to check before setting out. A place the
// traveler asked for is planned even when nothing says visitors get there, so
// its stop says to check; so does one by a volcano. Only a source that knows
// (PlaceSource.accessOf) gives any, so a Google trip has none.

export const ACCESS_REMINDER = "出發前請確認開放狀況與交通方式。";
export const VOLCANO_REMINDER = "位在火山附近，出發前請確認火山警戒狀況。";

type Stop = Record<string, unknown>;

/**
 * The stops with reminders after their descriptions: on the places the
 * traveler asked for (`askedIds`) and on those of a day trip (`tripIds`),
 * which the product only picks with evidence that visitors get there.
 */
export function withVisitReminders(
  stops: Stop[],
  placeSource: PlaceSource | null | undefined,
  askedIds: ReadonlySet<string>,
  tripIds: ReadonlySet<string>,
): Stop[] {
  return stops.map((stop) => {
    const { placeId } = stop;
    if (typeof placeId !== "string") return stop;
    const asked = askedIds.has(placeId);
    if (!asked && !tripIds.has(placeId)) return stop;
    const access = placeSource?.accessOf?.(placeId);
    const reminders = [
      ...(asked && access?.highRisk ? [ACCESS_REMINDER] : []),
      ...(access?.nearVolcano ? [VOLCANO_REMINDER] : []),
    ].join("");
    if (!reminders) return stop;
    const own = typeof stop.description === "string" ? stop.description : "";
    const gap = !own || /[。！？.!?]$/.test(own) ? "" : "。";
    return { ...stop, description: own + gap + reminders };
  });
}
