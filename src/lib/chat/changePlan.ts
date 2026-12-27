import { skipMeal, unskipMeal } from "@/lib/skippedMeals";
import { proposalProblem } from "@/lib/chat/proposalRules";
import type { ChatProposalDraft, StopRef } from "@/lib/chat/assistant";
import type { EditAction } from "@/lib/chat/schemas";
import type { MealType } from "@/types/itinerary";
import {
  planRestructure,
  type CityPreview,
  type ProposedCity,
} from "@/lib/chat/restructureProposal";
import { osmFieldsOf } from "@/lib/placeStorage";

// A change plan (ADR-0016): the edits of one reply as an ordered list,
// applied in memory one after another and offered only when every step is
// valid. Each step's positions are read against the trip as the steps
// before it left it, so "remove stop 2, then move the old stop 3 up" points
// where the owner meant. A step that needs a pick (another stop, more
// stops, another restaurant or hotel) is picked on confirm by the Picker the
// caller passes in (src/lib/chat/autoPick.ts), so nothing here searches
// Google or touches the database.
//
// A plan can also change the route (#407): its cities, as a restructure
// proposal has them. Its day steps may only edit days the rebuild carries
// over as they are, and they keep today's day numbers; on confirm they are
// applied first, then the route is rebuilt from the result, and everything
// is written at once (src/lib/chat/proposals.ts).

type Rec = Record<string, unknown>;
type Days = Rec[];

const records = (value: unknown): Rec[] =>
  Array.isArray(value)
    ? value.filter((v): v is Rec => Boolean(v) && typeof v === "object")
    : [];

/** A step that applies without a pick. */
export type DirectStep =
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

/**
 * A step picked on confirm, from the same candidates the picker shows
 * (ADR-0016). On an OpenStreetMap trip, one with a request already has its
 * place as `picked`, found when the plan was made (ADR-0048), and up to
 * PLACE_OPTIONS_MAX places to choose from as `options`, `picked` first
 * (PLAN-018). Plans stored before that have no `options`. `chosen` once the
 * traveler took another option or searched again: the place is their own
 * choice, so it isn't marked autoPicked.
 */
export type PickStep =
  | {
      action: "replace_stop";
      params: {
        dayId: string;
        stopId: string;
        at?: string;
        request?: string;
        picked?: Rec;
        options?: Rec[];
        chosen?: true;
      };
    }
  | {
      action: "suggest_stops";
      params: {
        dayId: string;
        request: string | null;
        picked?: Rec;
        options?: Rec[];
        chosen?: true;
      };
    }
  | {
      action: "replace_meal";
      params: {
        dayId: string;
        mealType: MealType;
        request: string | null;
        picked?: Rec;
        options?: Rec[];
        chosen?: true;
      };
    }
  | { action: "replace_accommodation"; params: { dayId: string } };

export type ChangePlanStep = DirectStep | PickStep;

const PICK_ACTIONS: readonly string[] = [
  "replace_stop",
  "suggest_stops",
  "replace_meal",
  "replace_accommodation",
];

export function isPickStep(step: ChangePlanStep): step is PickStep {
  return PICK_ACTIONS.includes(step.action);
}

/** What the picker chose for a step: the candidate as the picker lists it. */
export type PickResult =
  { ok: true; item: Rec } | { ok: false; problem: string };

/** Finds and chooses a candidate for a step, against the trip as the steps before it left it. */
export type Picker = (step: PickStep, days: Days) => Promise<PickResult>;

export interface ChangePlanParams {
  steps: ChangePlanStep[];
  /**
   * What each touched day looked like when proposed; a different day makes
   * the plan stale. Every day when the plan changes the route.
   */
  baseline: Record<string, string>;
  /** The route after the change, when the plan changes it. */
  cities?: ProposedCity[];
  /** What the route change does to each city, for the preview. */
  cityPreview?: CityPreview[];
}

/** The option the traveler chose for one step: its place in `steps` (0-based) and the place ID. */
export interface PlaceChoice {
  step: number;
  placeId: string;
}

/**
 * The plan with each chosen option as its step's `picked`; steps without a
 * choice keep theirs. Null when a choice isn't one of its step's stored
 * options, or a step is chosen for twice: only places the card listed count.
 */
export function withChoices(
  params: ChangePlanParams,
  choices: PlaceChoice[],
): ChangePlanParams | null {
  const steps = [...params.steps];
  const chosen = new Set<number>();
  for (const { step: index, placeId } of choices) {
    const step = steps[index];
    if (!step || chosen.has(index) || !("options" in step.params)) return null;
    const picked = step.params.options?.find((o) => o.placeId === placeId);
    if (!picked) return null;
    chosen.add(index);
    // Confirming the first option as it came is still our pick.
    const changed = placeId !== step.params.options?.[0]?.placeId;
    steps[index] = {
      ...step,
      params: { ...step.params, picked, ...(changed && { chosen: true }) },
    } as ChangePlanStep;
  }
  return { ...params, steps };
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
      const request = a.action === "replace_stop" ? a.request.trim() : "";
      return (
        stop && {
          action: a.action,
          params: {
            ...stop,
            at: `第${a.dayNumber}天第${a.stopNumber}站`,
            ...(request ? { request } : {}),
          },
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
      return {
        action: "suggest_stops",
        params: { dayId, request: a.request.trim() || null },
      };
    case "replace_meal":
      return {
        action: "replace_meal",
        params: {
          dayId,
          mealType: a.mealType,
          request: a.request.trim() || null,
        },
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

// Candidate fields that describe the list, not the place.
const LIST_ONLY_FIELDS = [
  "isCurrent",
  "plannedElsewhere",
  "unmetRequest",
  "suspicious",
  "suspiciousReason",
];

function placeFields(item: Rec): Rec {
  const fields = { ...item };
  for (const key of LIST_ONLY_FIELDS) delete fields[key];
  return fields;
}

/**
 * Writes a picked candidate the way the picker's own save does (PATCH
 * /stops/[stopId], POST /days/[dayId]/stops, the meal and lodging select
 * routes), marked autoPicked so the page can say it may be swapped, unless
 * the traveler chose it on the card.
 */
export function applyPick(
  days: Days,
  step: PickStep,
  item: Rec,
): Applied | null {
  const next = structuredClone(days);
  const dayIndex = next.findIndex((d) => d.id === step.params.dayId);
  const day = next[dayIndex];
  if (!day) return null;
  const mark =
    "chosen" in step.params && step.params.chosen ? {} : { autoPicked: true };
  switch (step.action) {
    case "replace_stop": {
      const stops = day.stops as Rec[];
      const index = stops.findIndex((s) => s.id === step.params.stopId);
      if (index < 0) return null;
      const swapped: Rec = {
        ...stops[index],
        name: item.name,
        description: item.description,
        duration_minutes: item.duration_minutes,
        placeId: item.placeId,
        lat: item.lat,
        lng: item.lng,
        address: item.address,
        rating: item.rating ?? null,
        photoName: item.photoName ?? null,
        ...osmFieldsOf(item),
      };
      // The old place's mark goes with it.
      delete swapped.autoPicked;
      Object.assign(swapped, mark);
      // The picker clears a hand-entered cost and the old place's flags.
      delete swapped.estimated_cost;
      delete swapped.suspicious;
      delete swapped.suspiciousReason;
      stops[index] = swapped;
      return { days: next, recalculateDayId: step.params.dayId };
    }
    case "suggest_stops": {
      const stops = (day.stops as Rec[] | undefined) ?? [];
      stops.push({
        id: crypto.randomUUID(),
        name: item.name,
        description: item.description,
        duration_minutes: item.duration_minutes,
        orderIndex: stops.length,
        placeId: item.placeId,
        lat: item.lat,
        lng: item.lng,
        address: item.address,
        rating: item.rating ?? null,
        ...osmFieldsOf(item),
        ...mark,
      });
      day.stops = stops;
      return { days: next, recalculateDayId: step.params.dayId };
    }
    case "replace_meal": {
      const meals = {
        ...(day.meals as Rec | undefined),
        [step.params.mealType]: { ...placeFields(item), ...mark },
      };
      // Picking a place for a meal the traveler had deleted brings it back (ADR-0010).
      next[dayIndex] = unskipMeal({ ...day, meals }, step.params.mealType);
      return { days: next };
    }
    case "replace_accommodation":
      next[dayIndex] = {
        ...day,
        accommodation: { ...placeFields(item), ...mark },
      };
      return { days: next };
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

/** Why a stored plan no longer fits the trip: a day it touches is gone or has changed. */
export function baselineProblem(
  days: unknown,
  baseline: ChangePlanParams["baseline"],
): string | null {
  const now = records(days);
  for (const [dayId, shape] of Object.entries(baseline)) {
    const day = now.find((d) => d.id === dayId);
    if (!day) return "這一天已經不在行程裡";
    if (dayShape(day) !== shape) return "行程在提案之後改過了";
  }
  return null;
}

function baselineOf(
  days: Days,
  steps: ChangePlanStep[],
  wholeTrip = false,
): Record<string, string> {
  const baseline: Record<string, string> = {};
  // A rebuilt route reads every day.
  if (wholeTrip)
    for (const day of days) baseline[String(day.id)] = dayShape(day);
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
  | {
      ok: true;
      params: ChangePlanParams;
      days: Days;
      /** Why the planned route differs from the model's, to add to its reply (#544). */
      routeNote?: string;
    }
  | { ok: false; problem: string };

/**
 * Resolves and applies the model's actions in order. Every step is checked
 * against the trip the steps before it left; the first one that doesn't fit
 * fails the whole plan with its reason. Steps that need a pick are only
 * checked here: what they pick is found on confirm.
 */
export function buildChangePlan(
  days: unknown,
  actions: EditAction[],
  route?: { cities: ProposedCity[]; config: unknown },
): BuiltPlan {
  const original = records(days);
  const restructure = route
    ? planRestructure(original, route.config, route.cities)
    : undefined;
  if (restructure && !restructure.ok)
    return { ok: false, problem: `城市的修改：${restructure.problem}` };
  const keptAsIs = restructure?.ok && new Set(restructure.keptAsIsDayIds);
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
    if (step.action === "restructure" || step.action === "change_plan")
      return {
        ok: false,
        problem: `${stepLabel(index, action)}對不上目前的行程`,
      };
    if (keptAsIs && !keptAsIs.has(step.params.dayId))
      return {
        ok: false,
        problem: `${stepLabel(index, action)}那一天會因為城市的修改重新產生或移除，請等城市改好後再調整`,
      };
    steps.push(step);
    current = applyDirect(current, step)?.days ?? current;
  }
  return {
    ok: true,
    params: {
      steps,
      baseline: baselineOf(original, steps, Boolean(route)),
      ...(route && restructure?.ok
        ? { cities: restructure.cities, cityPreview: restructure.preview }
        : {}),
    },
    days: current,
    ...(restructure?.ok && restructure.note
      ? { routeNote: restructure.note }
      : {}),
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
  | { ok: false; problem: string; stale: boolean };

/** How many steps of a plan pick a candidate on confirm, each a paid edit. */
export function pickCount(params: ChangePlanParams): number {
  return params.steps.filter(isPickStep).length;
}

/** A plan's paid edits: each pick, and the route change (one, as in the wizard). */
export function paidEditCount(params: ChangePlanParams): number {
  return pickCount(params) + (params.cities?.length ? 1 : 0);
}

/**
 * Applies a stored plan to the trip as it is now, picking where a step
 * needs it. Stale when a touched day changed since; failed (not stale)
 * when a pick finds nothing.
 */
export async function applyChangePlan(
  days: unknown,
  params: ChangePlanParams,
  pick: Picker,
): Promise<AppliedPlan> {
  let current: Days = records(days);
  const stale = (problem: string) => ({
    ok: false as const,
    problem,
    stale: true,
  });
  const changed = baselineProblem(current, params.baseline);
  if (changed) return stale(changed);
  const trashed: NonNullable<Applied["trashed"]>[] = [];
  const recalculate = new Set<string>();
  let then: Applied["then"];
  for (const step of params.steps) {
    const problem = proposalProblem(current, step);
    if (problem) return stale(problem);
    let applied: Applied | null;
    if (isPickStep(step)) {
      const picked = await pick(step, current);
      if (!picked.ok)
        return { ok: false, problem: picked.problem, stale: false };
      applied = applyPick(current, step, picked.item);
    } else {
      applied = applyDirect(current, step);
    }
    if (!applied) return stale("這個修改對不上目前的行程");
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

/**
 * The trip as it is at write time, with the plan's touched days put in:
 * picking takes a few seconds, and the other days may have moved on
 * meanwhile (enrichment, another tab). Null when a touched day changed.
 */
export function mergePlanDays(
  fresh: unknown,
  planned: Days,
  params: ChangePlanParams,
): Days | null {
  const freshDays = records(fresh);
  for (const [dayId, shape] of Object.entries(params.baseline)) {
    const day = freshDays.find((d) => d.id === dayId);
    if (!day || dayShape(day) !== shape) return null;
  }
  const touched = new Set(Object.keys(params.baseline));
  return freshDays.map((d) =>
    touched.has(d.id as string) ? (planned.find((p) => p.id === d.id) ?? d) : d,
  );
}
