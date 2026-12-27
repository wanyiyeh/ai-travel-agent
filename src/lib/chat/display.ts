import { MEAL_LABELS } from "@/lib/mealRepeats";
import { MEAL_TYPES, type Day, type MealType } from "@/types/itinerary";
import type { ShownName } from "@/lib/chat/context";
import { dateOfTripDay } from "@/lib/fixedEvents";
import { isClosedOn } from "@/lib/osm/openingHours";

// How the chat panel words what the assistant points at. The model only says
// 「第N天第K站」 (ADR-0013); the names come from what the page already shows
// (withPlaceNames), so nothing here fetches anything.

export interface StopRef {
  dayId: string;
  stopId: string;
}

/** A proposal as the panel gets it: an action and our own references. */
export interface ProposalLike {
  action: string;
  params: unknown;
}

function dayIndexOf(days: Day[], dayId: string): number {
  return days.findIndex((d) => d.id === dayId);
}

function locate(
  days: Day[],
  ref: StopRef,
): { dayNumber: number; stopNumber: number; name?: string } | null {
  const d = dayIndexOf(days, ref.dayId);
  if (d < 0) return null;
  const s = days[d].stops.findIndex((stop) => stop.id === ref.stopId);
  if (s < 0) return null;
  return {
    dayNumber: d + 1,
    stopNumber: s + 1,
    name: days[d].stops[s].name || undefined,
  };
}

/**
 * 「第2天第3站「淺草寺」」, or without the name when the page hasn't loaded it.
 * A stop no longer on the trip (removed, maybe by this very card) is called
 * by where it was when proposed, when the card kept that.
 */
export function stopLabel(days: Day[], ref: StopRef & { at?: string }): string {
  const at = locate(days, ref);
  if (!at) return ref.at ?? "已經不在行程裡的景點";
  return `第${at.dayNumber}天第${at.stopNumber}站${at.name ? `「${at.name}」` : ""}`;
}

/** Adds the place's name after each 「第N天第K站」 the reply mentions. */
export function withStopNames(text: string, days: Day[]): string {
  return text.replace(/第(\d+)天第(\d+)站/g, (whole, d: string, s: string) => {
    const name = days[Number(d) - 1]?.stops[Number(s) - 1]?.name;
    return name ? `${whole}（${name}）` : whole;
  });
}

/** The names on the owner's screen, sent with each message so a typed name can be matched (#369). */
export function shownNamesOf(days: Day[]): ShownName[] {
  const names: ShownName[] = [];
  for (const day of days) {
    if (!day.id) continue;
    for (const stop of day.stops) {
      if (stop.id && stop.name)
        names.push({ ref: { kind: "stop", stopId: stop.id }, name: stop.name });
    }
    for (const mealType of MEAL_TYPES) {
      const meal = day.meals?.[mealType];
      if (meal?.name)
        names.push({
          ref: { kind: "meal", dayId: day.id, mealType },
          name: meal.name,
        });
    }
    if (day.accommodation?.name)
      names.push({
        ref: { kind: "accommodation", dayId: day.id },
        name: day.accommodation.name,
      });
  }
  return names;
}

function mealLabel(days: Day[], dayId: string, mealType: MealType): string {
  const d = dayIndexOf(days, dayId);
  const name = days[d]?.meals?.[mealType]?.name;
  return `第${d + 1}天的${MEAL_LABELS[mealType]}${name ? `「${name}」` : ""}`;
}

function dayLabel(days: Day[], dayId: string): string {
  return `第${dayIndexOf(days, dayId) + 1}天`;
}

type Params = Record<string, unknown> & {
  dayId: string;
  stopId: string;
  at?: string;
  mealType: MealType;
  request: string | null;
  /** The place already found for the request (ADR-0048). */
  picked?: { name?: string; description?: string };
};

/** One line saying what confirming the card will do. */
export function describeProposal(proposal: ProposalLike, days: Day[]): string {
  const p = (proposal.params ?? {}) as Params;
  const wanted = p.request ? `，找「${p.request}」` : "";
  switch (proposal.action) {
    case "remove_stop":
      return `刪除${stopLabel(days, p)}`;
    case "move_stop":
      return `把${stopLabel(days, p)}移到第 ${Number(p.toIndex) + 1} 站`;
    case "replace_stop":
      return `換掉${stopLabel(days, p)}（從候選清單挑）`;
    case "suggest_stops":
      return `為${dayLabel(days, p.dayId)}加景點（從建議清單挑）`;
    case "replace_meal":
      return `換掉${mealLabel(days, p.dayId, p.mealType)}${wanted}（從候選清單挑）`;
    case "remove_meal":
      return `刪除${mealLabel(days, p.dayId, p.mealType)}`;
    case "restore_meal":
      return `加回${dayLabel(days, p.dayId)}的${MEAL_LABELS[p.mealType]}`;
    case "replace_accommodation":
      return `換掉${dayLabel(days, p.dayId)}的住宿（從候選清單挑）`;
    case "change_plan": {
      const steps = (p.steps ?? []) as ProposalLike[];
      const count = steps.length + (Array.isArray(p.cities) ? 1 : 0);
      return `修改計畫（${count} 項，一次套用）`;
    }
    case "restructure": {
      const cities = (p.cities ?? []) as {
        name: string;
        days: number;
        isNew: boolean;
      }[];
      return `調整城市：${cities.map((c) => `${c.name} ${c.days} 天${c.isNew ? "（新）" : ""}`).join(" → ")}`;
    }
    default:
      return "修改行程";
  }
}

const wanted = (p: { request: string | null }) =>
  p.request ? `，找「${p.request}」` : "";

/** 「國立科學博物館」（介紹）, for a place found before confirming. */
const pickedLabel = (picked: NonNullable<Params["picked"]>) =>
  `「${picked.name}」${picked.description ? `（${picked.description}）` : ""}`;

/** What a plan's route change does, as the cities a preview row lists and a note. */
export function describePlanCities(
  preview: {
    name: string;
    isNew: boolean;
    daysBefore: number;
    daysAfter: number;
    removedDayNumbers: number[];
    newDays: number;
    removed?: true;
    mustSee?: string[];
  }[],
): { before: string; after: string; note: string } {
  const route = (cities: string[]) => cities.join(" → ");
  const before = route(
    preview.filter((c) => !c.isNew).map((c) => `${c.name} ${c.daysBefore} 天`),
  );
  const after = route(
    preview
      .filter((c) => !c.removed)
      .map((c) => `${c.name}${c.isNew ? "（新）" : ""} ${c.daysAfter} 天`),
  );
  const removed = preview.flatMap((c) => c.removedDayNumbers);
  const fresh = preview.reduce((sum, c) => sum + c.newDays, 0);
  const note = [
    fresh > 0 ? `會重新產生 ${fresh} 天` : "不會產生新的天",
    ...(removed.length > 0
      ? [`第 ${removed.join("、")} 天的內容會進垃圾桶`]
      : []),
    // The places found for the traveler's names (ADR-0037), to check before confirming.
    ...preview
      .filter((c) => c.mustSee?.length)
      .map((c) => `${c.name}必去：${c.mustSee!.join("、")}`),
  ].join("；");
  return { before: `城市：${before}`, after, note };
}

/** One row of a change plan's preview: what's there now, and what confirming makes of it. */
export function describePlanStep(
  step: ProposalLike,
  days: Day[],
): { before: string; after: string } {
  const p = (step.params ?? {}) as Params;
  switch (step.action) {
    case "remove_stop":
      return { before: stopLabel(days, p), after: "刪除（進垃圾桶）" };
    case "move_stop":
      return {
        before: stopLabel(days, p),
        after: `移到這一天的第 ${Number(p.toIndex) + 1} 個`,
      };
    case "remove_meal":
      return {
        before: mealLabel(days, p.dayId, p.mealType),
        after: "不排這一餐",
      };
    case "restore_meal":
      return {
        before: `${dayLabel(days, p.dayId)}的${MEAL_LABELS[p.mealType]}（已刪除）`,
        after: "加回，之後挑餐廳",
      };
    // Picked on confirm (ADR-0016): the preview says what, not which place,
    // unless it was found for a request already (ADR-0048).
    case "replace_stop":
      return {
        before: stopLabel(days, p),
        after: p.picked
          ? `換成${pickedLabel(p.picked)}`
          : `換成附近的其他景點${wanted(p)}（確認後挑選）`,
      };
    case "suggest_stops":
      return {
        before: dayLabel(days, p.dayId),
        after: p.picked
          ? `加${pickedLabel(p.picked)}`
          : `加一個附近的景點${wanted(p)}（確認後挑選）`,
      };
    case "replace_meal":
      return {
        before: mealLabel(days, p.dayId, p.mealType),
        after: p.picked
          ? `換成${pickedLabel(p.picked)}`
          : `換一家${wanted(p)}（確認後挑選）`,
      };
    case "replace_accommodation":
      return {
        before: `${dayLabel(days, p.dayId)}的住宿`,
        after: "換一家（確認後挑選）",
      };
    default:
      return { before: describeProposal(step, days), after: "" };
  }
}

/** A place a plan step can take, as the card lists it. */
export interface PlanOption {
  placeId: string;
  name: string;
  facts: { text: string; warn?: boolean }[];
}

/** A step the traveler chooses a place for, on the card (PLAN-018). */
export interface PlanChoice {
  before: string;
  /** What happens with the chosen place: 換成 or 加. */
  verb: string;
  kind: "meal" | "sight";
  options: PlanOption[];
}

type StoredOption = {
  placeId?: string;
  name?: string;
  description?: string;
  openingHours?: string;
  plannedElsewhere?: string;
};

/**
 * The places stored for a step with what our place data says of them, or
 * null for a step with nothing to choose. `departureDate` is day 1's date;
 * leave it out when the plan moves days, and no opening is claimed. Hours
 * we can't read say nothing: unknown is not open.
 */
export function planStepChoice(
  step: ProposalLike,
  days: Day[],
  departureDate?: string,
): PlanChoice | null {
  const p = (step.params ?? {}) as Params & { options?: StoredOption[] };
  const stored = (p.options ?? []).filter((o) => o.placeId);
  if (stored.length === 0) return null;
  const dayIndex = dayIndexOf(days, p.dayId);
  const date =
    dayIndex >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(departureDate ?? "")
      ? dateOfTripDay(departureDate!, dayIndex + 1)
      : null;
  const options = stored.map((o) => {
    const closed = date ? isClosedOn(o.openingHours, date) : undefined;
    return {
      placeId: o.placeId!,
      name: o.name ?? "",
      facts: [
        ...(o.description ? [{ text: o.description }] : []),
        ...(closed === undefined
          ? []
          : [
              closed
                ? { text: "那天公休", warn: true }
                : { text: "那天有營業" },
            ]),
        ...(o.plannedElsewhere
          ? [{ text: `已排在${o.plannedElsewhere}`, warn: true }]
          : []),
      ],
    };
  });
  return {
    before: describePlanStep(step, days).before,
    verb: step.action === "suggest_stops" ? "加" : "換成",
    kind: step.action === "replace_meal" ? "meal" : "sight",
    options,
  };
}

/** The plan with the chosen places as each step's `picked`, to preview what confirming writes. */
export function withPickedPlaces<T extends ProposalLike>(
  proposal: T,
  choices: { step: number; placeId: string }[],
): T {
  const params = proposal.params as { steps?: ProposalLike[] } | null;
  if (!params?.steps) return proposal;
  const steps = params.steps.map((step, i) => {
    const choice = choices.find((c) => c.step === i);
    const p = step.params as { options?: StoredOption[] };
    const picked = p.options?.find((o) => o.placeId === choice?.placeId);
    return choice && picked ? { ...step, params: { ...p, picked } } : step;
  });
  return { ...proposal, params: { ...params, steps } };
}

/** A transport card: from which stop to which, and the stored line (a Routes time, never the model's). */
export function transportCard(
  days: Day[],
  ref: StopRef,
): { title: string; text: string } | null {
  const at = locate(days, ref);
  if (!at || at.stopNumber < 2) return null;
  const day = days[at.dayNumber - 1];
  const from = day.stops[at.stopNumber - 2];
  const fromLabel = `第${at.stopNumber - 1}站${from.name ? `「${from.name}」` : ""}`;
  const toLabel = `第${at.stopNumber}站${at.name ? `「${at.name}」` : ""}`;
  return {
    title: `第${at.dayNumber}天：${fromLabel} → ${toLabel}`,
    text:
      day.stops[at.stopNumber - 1].transport_from_prev ?? "交通方式還沒算好",
  };
}

/** The stop a reference points to, for its 「照片與詳情」 (or an OSM trip's 詳情). */
export function stopOf(
  days: Day[],
  ref: StopRef,
): Day["stops"][number] | undefined {
  const at = locate(days, ref);
  return at ? days[at.dayNumber - 1].stops[at.stopNumber - 1] : undefined;
}

/** The place ID behind a stop, for its 「照片與詳情」. */
export function placeIdOf(days: Day[], ref: StopRef): string | undefined {
  return stopOf(days, ref)?.placeId;
}

/**
 * ↑ and ↓ in the chat box step through what the owner sent, newest first,
 * as in a terminal. `at` is the index in `sent` now in the box, or null for
 * the owner's own draft; stepping down past the newest goes back to an
 * empty box. Null when there's nowhere to go.
 */
export function stepSentHistory(
  sent: string[],
  at: number | null,
  direction: "up" | "down",
): { at: number | null; text: string } | null {
  if (direction === "up") {
    if (sent.length === 0) return null;
    const next = at === null ? sent.length - 1 : Math.max(at - 1, 0);
    return { at: next, text: sent[next] };
  }
  if (at === null) return null;
  const next = at + 1;
  return next >= sent.length
    ? { at: null, text: "" }
    : { at: next, text: sent[next] };
}

/** The keyCode browsers give a key that an open input method is handling. */
const IME_PROCESS_KEY = 229;
/**
 * How long after a composition ends a keydown still belongs to it: some
 * input methods (Microsoft 注音 in Chrome among them) end the composition
 * first and only then send the Enter that committed it, as a plain Enter.
 */
export const AFTER_COMPOSITION_MS = 100;

/**
 * Whether a key in the chat box belongs to an input method (picking a 注音
 * character, say) rather than to the box: while composing (by the event's
 * own flag, keyCode 229 or the box's compositionstart/end), or just after
 * a composition ended.
 */
export function isInputMethodKey(
  key: { isComposing: boolean; keyCode: number },
  box: { composing: boolean; msSinceCompositionEnd: number },
): boolean {
  return (
    box.composing ||
    key.isComposing ||
    key.keyCode === IME_PROCESS_KEY ||
    box.msSinceCompositionEnd < AFTER_COMPOSITION_MS
  );
}

/** 注音 symbols and tone marks: ㄅ–ㄯ, the extended block, and ˊ ˇ ˋ ˙. */
const ZHUYIN = /[㄀-ㄯㆠ-ㆿˊˇˋ˙]/;

/**
 * Whether a message still holds 注音 that was never turned into characters.
 * The chat won't send it: some input methods hand the box an Enter that
 * no keyboard event marks as theirs, so the text itself is the safe check.
 */
export function hasZhuyin(text: string): boolean {
  return ZHUYIN.test(text);
}
