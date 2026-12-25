import { getMockMode, MOCK_FIXTURES, mockMealCandidates } from "@/lib/mockAi";
import { findMealCandidates } from "@/lib/mealCandidates";
import { findLodgingCandidates } from "@/lib/lodgingCandidates";
import { findStopCandidates } from "@/lib/stopCandidates";
import { MEAL_LABELS } from "@/lib/mealRepeats";
import type { Picker, PickResult, PickStep } from "@/lib/chat/changePlan";
import { requestPlaceSource } from "@/lib/requestSources";

// A change plan's auto-pick (ADR-0016): on confirm, each step that needs a
// pick takes the first suitable candidate of the same list the picker would
// show (src/lib/mealCandidates.ts, lodgingCandidates.ts, stopCandidates.ts).
// The traveler can still swap it in the picker afterwards. Under MOCK_AI the
// lists are the pickers' own fixtures, so dev:free never searches.

type Rec = Record<string, unknown>;

interface Trip {
  config: unknown;
  title: string;
}

const failed = (problem: string): PickResult => ({ ok: false, problem });

function dayLabel(days: Rec[], dayId: string): string {
  return `第${days.findIndex((d) => d.id === dayId) + 1}天`;
}

/** The first candidate that isn't what's there now, preferring places not planned elsewhere on the trip. */
export function firstNew(candidates: Rec[]): Rec | undefined {
  const fresh = candidates.filter((c) => !c.isCurrent);
  return fresh.find((c) => !c.plannedElsewhere) ?? fresh[0];
}

/** A stop to add or swap in: a real place (not the text fallback), not flagged as far away. */
function firstPlace(
  candidates: Rec[],
  days: Rec[],
  dayId: string,
): Rec | undefined {
  const day = days.find((d) => d.id === dayId);
  const taken = new Set(
    ((day?.stops as Rec[] | undefined) ?? [])
      .map((s) => s.placeId)
      .filter(Boolean),
  );
  return candidates.find(
    (c) =>
      typeof c.placeId === "string" && !c.suspicious && !taken.has(c.placeId),
  );
}

async function candidatesFor(
  step: PickStep,
  days: Rec[],
  trip: Trip,
): Promise<{ list: Rec[] } | { problem: string }> {
  const placeSource = requestPlaceSource();
  const mock = getMockMode();
  if (mock === "error") return { problem: "模擬的挑選失敗（MOCK_AI=error）" };
  switch (step.action) {
    case "replace_meal": {
      const wanted = step.params.request ?? undefined;
      if (mock) return { list: mockMealCandidates(wanted) as unknown as Rec[] };
      const found = await findMealCandidates({
        days,
        ...step.params,
        wanted,
        config: trip.config,
        placeSource,
      });
      return found.ok
        ? { list: found.candidates as unknown as Rec[] }
        : { problem: found.error };
    }
    case "replace_accommodation": {
      if (mock)
        return {
          list: MOCK_FIXTURES.accommodationCandidates as unknown as Rec[],
        };
      const found = await findLodgingCandidates({
        days,
        dayId: step.params.dayId,
        config: trip.config,
        placeSource,
      });
      return found.ok
        ? { list: found.candidates as unknown as Rec[] }
        : { problem: found.error };
    }
    case "replace_stop":
    case "suggest_stops": {
      if (mock)
        return { list: MOCK_FIXTURES.stopCandidates as unknown as Rec[] };
      const found = await findStopCandidates({
        days,
        dayId: step.params.dayId,
        stopId: step.action === "replace_stop" ? step.params.stopId : undefined,
        context:
          step.action === "suggest_stops"
            ? (step.params.request ?? undefined)
            : undefined,
        title: trip.title,
        placeSource,
        // Made-up names aren't picked unseen, so don't pay the model for them.
        textFallback: false,
      });
      if (!found.ok) return { problem: found.error };
      // The text fallback names places the model made up: not picked unseen.
      return {
        list: found.isFallback ? [] : (found.candidates as unknown as Rec[]),
      };
    }
  }
}

/** The Picker a confirmed change plan uses for this trip. */
export function autoPicker(trip: Trip): Picker {
  return async (step, days) => {
    // Found when the plan was made, and what its card showed (ADR-0048).
    if ("picked" in step.params && step.params.picked)
      return { ok: true, item: step.params.picked };
    const found = await candidatesFor(step, days, trip);
    const where = dayLabel(days, step.params.dayId);
    if ("problem" in found) return failed(`${where}挑選失敗：${found.problem}`);
    switch (step.action) {
      case "replace_meal": {
        const item = firstNew(found.list);
        return item
          ? { ok: true, item }
          : failed(
              `${where}的${MEAL_LABELS[step.params.mealType]}附近找不到其他餐廳`,
            );
      }
      case "replace_accommodation": {
        const item = firstNew(found.list);
        return item ? { ok: true, item } : failed(`${where}附近找不到其他住宿`);
      }
      case "replace_stop":
      case "suggest_stops": {
        const item = firstPlace(found.list, days, step.params.dayId);
        return item
          ? { ok: true, item }
          : failed(
              `${where}附近找不到可以${step.action === "replace_stop" ? "換" : "加"}的景點`,
            );
      }
    }
  };
}
