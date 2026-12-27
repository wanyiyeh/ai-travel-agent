import { z } from "zod";
import type { StopCandidate } from "@/types/itinerary";
import { dayDate } from "@/lib/chat/context";
import {
  applyDirect,
  applyPick,
  isPickStep,
  type ChangePlanStep,
  type PickStep,
} from "@/lib/chat/changePlan";
import { firstNew } from "@/lib/chat/autoPick";
import { MEAL_LABELS } from "@/lib/mealRepeats";
import { findMealCandidates } from "@/lib/mealCandidates";
import { generateObject, LlmOutputError } from "@/lib/llm";
import { mockRequestedPlacesReply } from "@/lib/mockAi";
import { haversineKm } from "@/lib/geo";
import { resolveDayCoords } from "@/lib/itineraryGen";
import { isOsmPlaceId, osmFieldsOf } from "@/lib/placeStorage";
import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";
import { tripSourcesInRequest } from "@/lib/requestSourceContext";
import { isClosedOn } from "@/lib/osm/openingHours";
import { claudeSightScore } from "@/lib/osm/ranking";
import { isOpenMealRequest, noDataWordsIn } from "@/lib/osm/wantedMeals";
import { mapPlaceTypeToCategory } from "@/lib/scheduler/mapPlaceTypeToCategory";
import { typicalStopMinutes } from "@/lib/scheduler/assignTimeSlots";
import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";

// The places a change plan finds for what the traveler described (ADR-0048):
// 「加一個下雨也能去的景點」「晚餐想吃拉麵」. They are found when the plan is
// made, so the card shows which places it means, and confirming takes exactly
// those. Sights are chosen by Claude from the known ones around the day; meals
// are matched in code (osm/wantedMeals.ts). Only an OpenStreetMap trip: Google
// places can't reach the model (ADR-0008) or be kept on a card (ADR-0004).

/** How far from the day's stops a described sight may be. */
export const REQUESTED_SIGHT_RADIUS_KM = 15;
/** Most sights the model reads; Tokyo's center has a little over 200 known ones. */
export const REQUESTED_SIGHT_MAX = 250;
/** Sights looked through for the known ones, best ranked first. */
const SIGHT_POOL_SIZE = 3000;
/** Claude's packaging score from which a sight without a description is known enough. */
const KNOWN_SIGHT_SCORE = 5;
const MAX_PICKS = 5;
/** Most places a step offers to choose from, the picked one included (PLAN-018). */
export const PLACE_OPTIONS_MAX = 3;
const PICK_MAX_TOKENS = 4000;
const SIGHT_TYPE = "tourist_attraction";

/** One judgement per place: `fits` comes last, after the reason, and only it counts. */
export const RequestedPlacesSchema = z.object({
  picks: z.array(
    z.object({ n: z.number().int(), reason: z.string(), fits: z.boolean() }),
  ),
});

const PICK_SYSTEM = `你替旅客從編了號的景點清單，挑出符合要求的景點，只輸出 JSON。

- 只能用清單裡的編號，最多 ${MAX_PICKS} 個，最符合的排前面；一樣符合時，離行程近的排前面
- 依清單的種類、介紹，以及你對這個景點的可靠了解判斷
- 每個景點先在 reason 用一句話寫判斷，再填 fits：真的符合才填 true，勉強、不確定或不符合都填 false
- 都不符合時 picks 填 []，不要硬挑
- 要求室內或下雨天能去時，主要參觀的地方必須在室內：寺廟、神社、庭園、公園、街道都不算
- 平常不開放參觀的地方不要挑
- 要求裡有安靜、人少、便宜這類清單看不出來的條件時，略過那個條件，照其他條件挑
${UNTRUSTED_INPUT_RULE}`;

type Rec = Record<string, unknown>;
type LatLng = { lat: number; lng: number };

export interface RequestedPlacesContext {
  config: unknown;
  /** Day 1's date (YYYY-MM-DD), or "" when the trip has none. */
  departureDate: string;
  signal?: AbortSignal;
  /** Called once, before the first search. */
  onSearch?: () => void;
}

export type RequestedPlaces =
  | {
      ok: true;
      steps: ChangePlanStep[];
      /** What the place data couldn't confirm, to add to the reply. */
      notes: string[];
    }
  | { ok: false; problem: string };

/** Every place that fits a step, the one to take first. */
type Found =
  | { ok: true; matches: [Rec, ...Rec[]]; unmet: string[] }
  | { ok: false; problem: string };

const stopsOf = (day: Rec): Rec[] =>
  Array.isArray(day.stops) ? (day.stops as Rec[]) : [];

const coordsOf = (stop: Rec | undefined): LatLng | undefined =>
  typeof stop?.lat === "number" && typeof stop.lng === "number"
    ? { lat: stop.lat, lng: stop.lng }
    : undefined;

/** Where to look: the stop being replaced; on a travel day the last stop, where a new one goes; else the day's middle. */
function searchCenter(
  days: Rec[],
  day: Rec,
  stopId: string | undefined,
  config: unknown,
): LatLng | null {
  const stops = stopsOf(day);
  const replaced = coordsOf(stops.find((s) => s.id === stopId));
  if (replaced) return replaced;
  const last = day.isTransitDay
    ? stops.map(coordsOf).filter(Boolean).at(-1)
    : undefined;
  const arrival = (
    config as { flightInfo?: { arrivalCity?: string } } | null | undefined
  )?.flightInfo?.arrivalCity;
  return last ?? resolveDayCoords(days, day, arrival);
}

function stopCandidateOf(p: PlaceCandidate): StopCandidate {
  return {
    name: p.name,
    description: "靠近您行程中的景點。",
    duration_minutes: typicalStopMinutes(
      mapPlaceTypeToCategory(p.types ?? []),
      "moderate",
    ),
    placeId: p.placeId,
    lat: p.lat,
    lng: p.lng,
    address: p.address,
    rating: null,
    ...osmFieldsOf(p),
  };
}

function sightLine(p: PlaceCandidate, index: number, center: LatLng): string {
  const kinds = (p.types ?? []).filter((t) => t !== SIGHT_TYPE).join("、");
  const km = Math.round(haversineKm(center.lat, center.lng, p.lat, p.lng));
  return `${index + 1}. ${p.name}（${[kinds, `${km} 公里`].filter(Boolean).join("，")}）${p.placeDescription ?? ""}`;
}

async function findSight(
  days: Rec[],
  step: { dayId: string; stopId?: string },
  request: string,
  place: PlaceSource,
  context: RequestedPlacesContext,
  exclude: ReadonlySet<unknown>,
): Promise<Found> {
  const dayIndex = days.findIndex((d) => d.id === step.dayId);
  const day = days[dayIndex];
  const where = `第${dayIndex + 1}天`;
  const center = searchCenter(days, day, step.stopId, context.config);
  if (!center) return { ok: false, problem: `無法定位${where}的位置` };

  const pool = await place.nearby({
    coords: center,
    types: [SIGHT_TYPE],
    radiusM: REQUESTED_SIGHT_RADIUS_KM * 1000,
    maxCount: SIGHT_POOL_SIZE,
    detail: "basic",
    match: "any",
  });
  const planned = new Set(days.flatMap(stopsOf).map((s) => s.placeId));
  const date = dayDate(context.departureDate, dayIndex);
  const sights = (pool ?? [])
    .filter(
      (p) =>
        isOsmPlaceId(p.placeId) &&
        !planned.has(p.placeId) &&
        !exclude.has(p.placeId) &&
        (p.placeDescription ||
          (p.fame ?? 0) >= claudeSightScore(KNOWN_SIGHT_SCORE)) &&
        !(date && isClosedOn(p.openingHours, date)),
    )
    .slice(0, REQUESTED_SIGHT_MAX);
  const notFound: Found = {
    ok: false,
    problem: `${where}附近的知名景點裡，找不到符合「${request}」的`,
  };
  if (sights.length === 0) return notFound;

  let picks: z.infer<typeof RequestedPlacesSchema>["picks"];
  try {
    ({ picks } = await generateObject({
      system: PICK_SYSTEM,
      user: [
        `附近的景點：\n${wrapUntrusted(sights.map((p, i) => sightLine(p, i, center)).join("\n"))}`,
        `旅客的要求：\n${wrapUntrusted(request)}`,
      ].join("\n\n"),
      schema: RequestedPlacesSchema,
      maxTokens: PICK_MAX_TOKENS,
      signal: context.signal,
      mock: () => mockRequestedPlacesReply(),
    }));
  } catch (error) {
    if (error instanceof LlmOutputError)
      return { ok: false, problem: `${where}的景點沒有挑選成功` };
    throw error;
  }
  const [best, ...others] = picks
    .filter((p) => p.fits && sights[p.n - 1])
    .map((p) => stopCandidateOf(sights[p.n - 1]) as unknown as Rec);
  return best
    ? { ok: true, matches: [best, ...others], unmet: noDataWordsIn(request) }
    : notFound;
}

async function findMeal(
  days: Rec[],
  step: Extract<ChangePlanStep, { action: "replace_meal" }>["params"],
  request: string,
  place: PlaceSource,
  context: RequestedPlacesContext,
  exclude: ReadonlySet<unknown>,
): Promise<Found> {
  const where = `第${days.findIndex((d) => d.id === step.dayId) + 1}天`;
  const found = await findMealCandidates({
    days,
    dayId: step.dayId,
    mealType: step.mealType,
    wanted: request,
    config: context.config,
    placeSource: place,
  });
  if (!found.ok) return { ok: false, problem: `${where}：${found.error}` };
  const open = isOpenMealRequest(request);
  const fitting = found.candidates.filter(
    (c) =>
      !c.isCurrent &&
      !exclude.has(c.placeId) &&
      (open || c.unmetRequest !== undefined),
  ) as unknown as Rec[];
  const item = firstNew(fitting);
  if (!item)
    return {
      ok: false,
      problem: `${where}的${MEAL_LABELS[step.mealType]}附近找不到符合「${request}」的店`,
    };
  return {
    ok: true,
    matches: [item, ...fitting.filter((c) => c !== item)],
    unmet:
      (item.unmetRequest as string[] | undefined) ?? noDataWordsIn(request),
  };
}

/** A step the traveler can describe a place for. */
type DescribedStep = Exclude<PickStep, { action: "replace_accommodation" }>;

/** Finds the places for one described step, leaving out the `exclude` place IDs. */
function findPlaces(
  days: Rec[],
  step: DescribedStep,
  request: string,
  place: PlaceSource,
  context: RequestedPlacesContext,
  exclude: ReadonlySet<unknown> = new Set(),
): Promise<Found> {
  return step.action === "replace_meal"
    ? findMeal(days, step.params, request, place, context, exclude)
    : findSight(days, step.params, request, place, context, exclude);
}

function unmetNotes(words: Iterable<string>): string[] {
  const list = [...words].map((w) => `「${w}」`).join("、");
  return list ? [`地點資料沒辦法確認${list}，先照其他條件挑`] : [];
}

/**
 * Adds each found step's options: its picked place, then its other matches.
 * Shared out only once every step has its pick, so an alternative never
 * takes a place another step needs, and no two steps list the same one.
 */
function withOptions(
  steps: ChangePlanStep[],
  matchesByStep: Map<number, [Rec, ...Rec[]]>,
): ChangePlanStep[] {
  const listed = new Set(
    [...matchesByStep.values()].map(([picked]) => picked.placeId),
  );
  return steps.map((step, index) => {
    const matches = matchesByStep.get(index);
    if (!matches) return step;
    const [picked, ...others] = matches;
    const options = [picked];
    for (const other of others) {
      if (options.length >= PLACE_OPTIONS_MAX) break;
      if (listed.has(other.placeId)) continue;
      listed.add(other.placeId);
      options.push(other);
    }
    return { ...step, params: { ...step.params, options } } as typeof step;
  });
}

/**
 * The plan's steps with a place put in for each described stop or meal,
 * found against the trip as the steps before it left it, so two steps never
 * find the same place, and with the other places that fit as options
 * (PLAN-018). One that finds nothing fails the plan with its
 * reason. Steps without a description, and Google trips, are left to be
 * picked on confirm.
 */
export async function withRequestedPlaces(
  days: unknown,
  steps: ChangePlanStep[],
  context: RequestedPlacesContext,
): Promise<RequestedPlaces> {
  const place = tripSourcesInRequest()?.place;
  if (place?.name !== "osm") return { ok: true, steps, notes: [] };

  let current = (Array.isArray(days) ? days : []) as Rec[];
  const out: ChangePlanStep[] = [];
  const matchesByStep = new Map<number, [Rec, ...Rec[]]>();
  const unmet = new Set<string>();
  let searched = false;
  for (const step of steps) {
    const request =
      "request" in step.params ? step.params.request?.trim() : undefined;
    if (
      !isPickStep(step) ||
      step.action === "replace_accommodation" ||
      !request
    ) {
      out.push(step);
      current = applyDirect(current, step)?.days ?? current;
      continue;
    }
    if (!searched) context.onSearch?.();
    searched = true;
    const found = await findPlaces(current, step, request, place, context);
    if (!found.ok) return found;
    for (const word of found.unmet) unmet.add(word);
    const [item] = found.matches;
    const picked = {
      ...step,
      params: { ...step.params, picked: item },
    } as typeof step;
    matchesByStep.set(out.length, found.matches);
    out.push(picked);
    current = applyPick(current, picked, item)?.days ?? current;
  }
  return {
    ok: true,
    steps: withOptions(out, matchesByStep),
    notes: unmetNotes(unmet),
  };
}

/** Whether a step's places can be searched again: it was given options when the plan was made (PLAN-018). */
export function canSearchAgain(
  step: ChangePlanStep | undefined,
): step is DescribedStep {
  return Boolean(
    step &&
    isPickStep(step) &&
    step.action !== "replace_accommodation" &&
    step.params.options?.length,
  );
}

/**
 * The plan's steps with one step's places found again for a new request
 * (PLAN-018), against the trip as the steps before it leave it. The other
 * steps stay as they are, and none of the places they list is found.
 */
export async function withStepSearchedAgain(
  days: unknown,
  steps: ChangePlanStep[],
  index: number,
  request: string,
  context: RequestedPlacesContext,
): Promise<RequestedPlaces> {
  const step = steps[index];
  const place = tripSourcesInRequest()?.place;
  if (place?.name !== "osm" || !canSearchAgain(step))
    return { ok: false, problem: "這個步驟不能重新找地點" };

  let current = (Array.isArray(days) ? days : []) as Rec[];
  for (const before of steps.slice(0, index)) {
    const picked = "picked" in before.params ? before.params.picked : undefined;
    const applied = !isPickStep(before)
      ? applyDirect(current, before)
      : picked && applyPick(current, before, picked);
    current = applied?.days ?? current;
  }
  const listedElsewhere = new Set(
    steps.flatMap((other, i) => {
      if (i === index || !isPickStep(other)) return [];
      if (other.action === "replace_accommodation") return [];
      const { picked, options = [] } = other.params;
      return [picked, ...options].map((p) => p?.placeId).filter(Boolean);
    }),
  );
  const found = await findPlaces(
    current,
    step,
    request,
    place,
    context,
    listedElsewhere,
  );
  if (!found.ok) return found;
  const searched = {
    ...step,
    params: {
      ...step.params,
      request,
      picked: found.matches[0],
      chosen: true,
    },
  } as DescribedStep;
  const [withNewOptions] = withOptions(
    [searched],
    new Map([[0, found.matches]]),
  );
  return {
    ok: true,
    steps: steps.map((s, i) => (i === index ? withNewOptions : s)),
    notes: unmetNotes(found.unmet),
  };
}
