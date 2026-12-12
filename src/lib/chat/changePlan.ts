import { skipMeal, unskipMeal } from "@/lib/skippedMeals";
import { proposalProblem } from "@/lib/chat/proposalRules";
import type { ChatProposalDraft, StopRef } from "@/lib/chat/assistant";
import type { EditAction } from "@/lib/chat/schemas";
import type { MealType } from "@/types/itinerary";

// A change plan (ADR-0016): the edits of one reply as an ordered list,
// applied in memory one after another and offered only when every step is
// valid. Each step's positions are read against the trip as the steps
// before it left it, so "remove stop 2, then move the old stop 3 up" points
// where the owner meant. Pure: nothing here touches the database.

type Rec = Record<string, unknown>;
type Days = Rec[];

const records = (value: unknown): Rec[] =>
  Array.isArray(value)
    ? value.filter((v): v is Rec => Boolean(v) && typeof v === "object")
    : [];

/** A step that applies without a pick; the picks come with #414. */
export type ChangePlanStep =
  | {
      action: "remove_stop";
      params: { dayId: string; stopId: string; at?: string };
    }
  | {
      action: "move_stop";
      params: { dayId: string; stopId: string; toIndex: number; at?: string };
    }
  | {
      action: "remove_meal" | "restore_meal";
      params: { dayId: string; mealType: MealType };
    };

export const DIRECT_ACTIONS = [
  "remove_stop",
  "move_stop",
  "remove_meal",
  "restore_meal",
] as const;

export interface ChangePlanParams {
  steps: ChangePlanStep[];
  /** What each touched day looked like when proposed; a different day makes the plan stale. */
  baseline: Record<string, string>;
}

export function isDirectAction(action: EditAction): boolean {
  return (DIRECT_ACTIONS as readonly string[]).includes(action.action);
}

function dayAt(days: unknown, dayNumber: number): Rec | undefined {
  const day = records(days)[dayNumber - 1];
  return typeof day?.id === "string" ? day : undefined;
}

/** Day N, stop K (1-based) as IDs, or undefined when the trip has no such stop. */
export function stopAt(
  days: unknown,
  dayNumber: number,
  stopNumber: number,
): StopRef | undefined {
  const day = dayAt(days, dayNumber);
  const stop = day && records(day.stops)[stopNumber - 1];
  return day && typeof stop?.id === "string"
    ? { dayId: day.id as string, stopId: stop.id }
    : undefined;
}

// Position → IDs. A position the trip doesn't have is dropped, not guessed.
export function resolveAction(
  days: unknown,
  a: EditAction,
): ChatProposalDraft | undefined {
  const day = dayAt(days, a.dayNumber);
  if (!day) return undefined;
  const dayId = day.id as string;
  switch (a.action) {
    // `at` keeps where the stop was when proposed (our own positions, not a
    // Google name), so an applied card still reads right once the stop is gone.
    case "remove_stop":
    case "replace_stop": {
      const stop = stopAt(days, a.dayNumber, a.stopNumber);
      return (
        stop && {
          action: a.action,
          params: { ...stop, at: `第${a.dayNumber}天第${a.stopNumber}站` },
        }
      );
    }
    case "move_stop": {
      const stop = stopAt(days, a.dayNumber, a.stopNumber);
      const count = records(day.stops).length;
      if (!stop || a.toPosition > count) return undefined;
      return {
        action: "move_stop",
        params: {
          ...stop,
          toIndex: a.toPosition - 1,
          at: `第${a.dayNumber}天第${a.stopNumber}站`,
        },
      };
    }
    case "suggest_stops":
      return { action: "suggest_stops", params: { dayId, request: a.request } };
    case "replace_meal":
      return {
        action: "replace_meal",
        params: { dayId, mealType: a.mealType, request: a.request },
      };
    case "remove_meal":
    case "restore_meal":
      return { action: a.action, params: { dayId, mealType: a.mealType } };
    case "replace_accommodation":
      return { action: "replace_accommodation", params: { dayId } };
  }
}

export interface Applied {
  days: Days;
  /** A removed stop, for the trash (as DELETE /stops/[stopId] keeps it). */
  trashed?: {
    dayId: string;
    dayNumber: number;
    originalIndex: number;
    stop: Rec;
  };
  /** A day whose transport lines the screen should recalculate, as after a drag. */
  recalculateDayId?: string;
  /** A picker to open once the change shows, e.g. for a meal slot restored empty. */
  then?: { picker: "meal"; dayId: string; mealType: MealType; request: null };
}

/** Applies a one-step change to a copy of the days; null for a change that needs a pick. */
export function applyDirect(
  days: Days,
  proposal: ChatProposalDraft,
): Applied | null {
  if (proposal.action === "restructure" || proposal.action === "change_plan")
    return null;
  const next = structuredClone(days);
  const dayIndex = next.findIndex((d) => d.id === proposal.params.dayId);
  const day = next[dayIndex];
  if (!day) return null;
  switch (proposal.action) {
    case "remove_stop": {
      const stops = day.stops as Rec[];
      const index = stops.findIndex((s) => s.id === proposal.params.stopId);
      const [stop] = stops.splice(index, 1);
      const dayNumber = typeof day.day === "number" ? day.day : dayIndex + 1;
      return {
        days: next,
        trashed: {
          dayId: proposal.params.dayId,
          dayNumber,
          originalIndex: index,
          stop,
        },
        recalculateDayId: proposal.params.dayId,
      };
    }
    case "move_stop": {
      const stops = day.stops as Rec[];
      const [stop] = stops.splice(
        stops.findIndex((s) => s.id === proposal.params.stopId),
        1,
      );
      stops.splice(proposal.params.toIndex, 0, stop);
      day.stops = stops.map((s, i) => ({ ...s, orderIndex: i }));
      return { days: next, recalculateDayId: proposal.params.dayId };
    }
    case "remove_meal":
      next[dayIndex] = skipMeal(day, proposal.params.mealType);
      return { days: next };
    case "restore_meal":
      next[dayIndex] = unskipMeal(day, proposal.params.mealType);
      return {
        days: next,
        then: { picker: "meal", ...proposal.params, request: null },
      };
    default:
      return null;
  }
}

// What a step's validity depends on: the stops and their order, the meals
// there and skipped, and the lock. Transport lines, coordinates and
// enrichment are rewritten in the background and don't count.
function dayShape(day: Rec): string {
  const meals =
    day.meals && typeof day.meals === "object" ? (day.meals as Rec) : {};
  return JSON.stringify({
    stops: records(day.stops).map((s) => [s.id, Boolean(s.fixedEvent)]),
    meals: Object.keys(meals)
      .sort()
      .map((m) => [m, Boolean((meals[m] as Rec | null)?.fixedEvent)]),
    skipped: Array.isArray(day.skippedMeals)
      ? [...day.skippedMeals].sort()
      : [],
    locked: day.isLocked === true,
  });
}

function baselineOf(
  days: Days,
  steps: ChangePlanStep[],
): Record<string, string> {
  const baseline: Record<string, string> = {};
  for (const step of steps) {
    const day = days.find((d) => d.id === step.params.dayId);
    if (day && !(step.params.dayId in baseline))
      baseline[step.params.dayId] = dayShape(day);
  }
  return baseline;
}

/** How a step reads in a problem: 「第2項（刪除第1天第3站）」. */
function stepLabel(index: number, a: EditAction): string {
  const where =
    "stopNumber" in a
      ? `第${a.dayNumber}天第${a.stopNumber}站`
      : `第${a.dayNumber}天`;
  return `第${index + 1}項（${where}）`;
}

export type BuiltPlan =
  | { ok: true; params: ChangePlanParams; days: Days }
  | { ok: false; problem: string };

/**
 * Resolves and applies the model's direct actions in order. Every step is
 * checked against the trip the steps before it left; the first one that
 * doesn't fit fails the whole plan with its reason.
 */
export function buildChangePlan(
  days: unknown,
  actions: EditAction[],
): BuiltPlan {
  const original = records(days);
  let current: Days = original;
  const steps: ChangePlanStep[] = [];
  for (const [index, action] of actions.entries()) {
    const step = resolveAction(current, action);
    if (!step)
      return {
        ok: false,
        problem: `${stepLabel(index, action)}對不上目前的行程`,
      };
    const problem = proposalProblem(current, step);
    if (problem)
      return { ok: false, problem: `${stepLabel(index, action)}${problem}` };
    const applied = applyDirect(current, step);
    if (!applied)
      return {
        ok: false,
        problem: `${stepLabel(index, action)}需要挑選，不能放進修改計畫`,
      };
    steps.push(step as ChangePlanStep);
    current = applied.days;
  }
  return {
    ok: true,
    params: { steps, baseline: baselineOf(original, steps) },
    days: current,
  };
}

export type AppliedPlan =
  | {
      ok: true;
      days: Days;
      trashed: NonNullable<Applied["trashed"]>[];
      recalculateDayIds: string[];
      then?: Applied["then"];
    }
  | { ok: false; problem: string };

/** Applies a stored plan to the trip as it is now; fails when a touched day changed since. */
export function applyChangePlan(
  days: unknown,
  params: ChangePlanParams,
): AppliedPlan {
  let current: Days = records(days);
  for (const [dayId, shape] of Object.entries(params.baseline)) {
    const day = current.find((d) => d.id === dayId);
    if (!day) return { ok: false, problem: "這一天已經不在行程裡" };
    if (dayShape(day) !== shape)
      return { ok: false, problem: "行程在提案之後改過了" };
  }
  const trashed: NonNullable<Applied["trashed"]>[] = [];
  const recalculate = new Set<string>();
  let then: Applied["then"];
  for (const step of params.steps) {
    const problem = proposalProblem(current, step);
    if (problem) return { ok: false, problem };
    const applied = applyDirect(current, step);
    if (!applied) return { ok: false, problem: "這個修改需要挑選" };
    current = applied.days;
    if (applied.trashed) trashed.push(applied.trashed);
    if (applied.recalculateDayId) recalculate.add(applied.recalculateDayId);
    then ??= applied.then;
  }
  return {
    ok: true,
    days: current,
    trashed,
    recalculateDayIds: [...recalculate],
    then,
  };
}
