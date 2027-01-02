import {
  selectAndOrderStops,
  type StopCandidate,
} from "@/lib/scheduler/selectAndOrderStops";
import {
  assignTimeSlots,
  type FixedBlock,
  type Pace,
  type ScheduledStop,
} from "@/lib/scheduler/assignTimeSlots";
import { haversineKm } from "@/lib/geo";
import {
  keepOutdoorBeforeSunset,
  keepOutdoorOffMidday,
  MIDDAY_SUN,
} from "@/lib/indoorOutdoor";
import { MAX_STOPS_PER_DAY } from "@/lib/scheduler/stopCapacity";

export type BuildDaySkeletonOptions = {
  /** How many candidates to pick for this day. */
  count: number;
  pace?: Pace;
  /** Starting point for nearest-neighbor ordering, e.g. the day's accommodation. */
  origin?: { lat: number; lng: number };
  /** Lodging location for distance scoring — see selectAndOrderStops scoreCandidate. */
  anchor?: { lat: number; lng: number };
  /** Multiplier applied to a candidate's score by its `type` — see selectAndOrderStops. */
  interestWeights?: Record<string, number>;
  /** Minutes since midnight the day's first stop can start at. Default 08:00. */
  dayStartMinute?: number;
  /** Minutes since midnight the day's last stop should finish by — see assignTimeSlots. */
  dayEndMinute?: number;
  /** Candidate `type` values treated as meal stops for time-slot snapping. */
  mealTypes?: string[];
  /** For an indoor-first traveler: these stops are moved out of the midday sun (indoorOutdoor.ts). */
  isOutdoor?: (candidate: StopCandidate) => boolean;
  /** Committed time (固定行程) no stop may overlap — see assignTimeSlots. */
  fixedBlocks?: FixedBlock[];
  /** Local sunset (dayConditions.ts): `isOutdoorInDark` stops go first and must end by it. */
  sunsetMinute?: number;
  isOutdoorInDark?: (candidate: StopCandidate) => boolean;
  /**
   * Whether a stop's place is closed at a minute of the day (an OSM place's
   * opening_hours, ADR-0033); omit, or say false, when that isn't known. A
   * stop whose time slot isn't wholly inside its opening hours has the day
   * reordered when that helps, by the shortest route that does, and is
   * dropped when nothing does: places close on time, so a visit running past
   * closing isn't a visit.
   */
  closedAt?: (candidate: StopCandidate, minute: number) => boolean;
};

export type SkeletonStop = ScheduledStop & { lat: number; lng: number };

const DEFAULT_MEAL_TYPES = ["restaurant", "meal"];

/**
 * Composes selectAndOrderStops + assignTimeSlots into one day's worth of
 * scheduled stops from a single candidate pool — the glue Phase 2's shadow
 * mode needs before it can compare a rule-engine skeleton against the LLM's
 * output for the same candidates (plan/hybrid-rule-engine-scheduling.md).
 * Still pure and DB/API-free: the candidate pool and city/day allocation
 * (planCityBlocks) are supplied by the caller, one day at a time.
 */
export function buildDaySkeleton(
  candidates: StopCandidate[],
  options: BuildDaySkeletonOptions,
): SkeletonStop[] {
  const {
    count,
    pace,
    origin,
    anchor,
    interestWeights,
    dayStartMinute,
    dayEndMinute,
    mealTypes = DEFAULT_MEAL_TYPES,
    isOutdoor,
    fixedBlocks,
    sunsetMinute,
    isOutdoorInDark,
    closedAt,
  } = options;

  const routed = selectAndOrderStops(candidates, {
    count,
    origin,
    interestWeights,
    anchor,
  });
  // assignTimeSlots' own default start when none is given.
  let ordered = isOutdoor
    ? keepOutdoorOffMidday(routed, isOutdoor, dayStartMinute ?? 8 * 60)
    : routed;
  const darkEarly =
    sunsetMinute !== undefined &&
    isOutdoorInDark !== undefined &&
    sunsetMinute < (dayEndMinute ?? Number.POSITIVE_INFINITY);
  let movedForSunset = false;
  if (darkEarly) {
    const lightFirst = keepOutdoorBeforeSunset(ordered, isOutdoorInDark);
    movedForSunset = lightFirst.some((c, i) => c !== ordered[i]);
    ordered = lightFirst;
  }

  const schedule = (stops: StopCandidate[]) =>
    assignTimeSlots(
      stops.map((c) => ({
        id: c.id,
        type: c.type,
        isMeal: c.type != null && mealTypes.includes(c.type),
        ...(c.stayMinutes
          ? { durationMinutes: c.stayMinutes, lunchInside: true }
          : {}),
      })),
      { pace, dayStartMinute, dayEndMinute, fixedBlocks },
    );
  const inDark = (c: StopCandidate, slot: ScheduledStop) =>
    darkEarly && isOutdoorInDark(c) && slot.endMinute > sunsetMinute;
  // Closed on arrival or before the slot ends.
  const whileClosed = (c: StopCandidate, slot: ScheduledStop) =>
    closedAt !== undefined &&
    (closedAt(c, slot.startMinute) || closedAt(c, slot.endMinute - 1));

  let scheduled = schedule(ordered);
  // A long stay after the others can run past the day's end, where the caller
  // would trim it: it goes first instead.
  const longStay = ordered.findIndex((c) => c.stayMinutes);
  if (
    longStay > 0 &&
    dayEndMinute !== undefined &&
    scheduled[longStay].endMinute > dayEndMinute
  ) {
    ordered = [ordered[longStay], ...ordered.filter((_, i) => i !== longStay)];
    scheduled = schedule(ordered);
  }
  const isBad = (c: StopCandidate, slot: ScheduledStop) =>
    whileClosed(c, slot) || inDark(c, slot);
  // The sunset rule overrides the midday one, as it does above.
  const misplaced = (stops: StopCandidate[], slots: ScheduledStop[]) =>
    darkEarly
      ? stops.filter(
          (c, i) =>
            isOutdoorInDark(c) &&
            stops.slice(0, i).some((before) => !isOutdoorInDark(before)),
        ).length
      : stops.filter(
          (c, i) =>
            isOutdoor?.(c) &&
            slots[i].startMinute < MIDDAY_SUN.endMinute &&
            slots[i].endMinute > MIDDAY_SUN.startMinute,
        ).length;
  if (
    movedForSunset ||
    (closedAt && ordered.some((c, i) => isBad(c, scheduled[i])))
  ) {
    ordered = shortestFittingOrder(ordered, {
      schedule,
      isBad,
      misplaced,
      origin,
      dayEndMinute,
      alreadyMoved: movedForSunset,
    });
    scheduled = schedule(ordered);
  }
  // An outdoor stop that would still run after dark is dropped; the rest move up.
  if (darkEarly) {
    const lit = ordered.filter((c, i) => !inDark(c, scheduled[i]));
    if (lit.length < ordered.length) {
      ordered = lit;
      scheduled = schedule(ordered);
    }
  }
  // Then one still slotted while it's closed, one at a time: the rest moving up
  // can fix another, or close one that was open. So the rest find their order
  // again first: without 大英博物館, shut at 09:00, the National Gallery moved up
  // to 09:00 and was dropped too, though it was open after 柯芬園 (#780).
  const firstClosed = () =>
    ordered.findIndex((c, k) => whileClosed(c, scheduled[k]));
  for (let i = firstClosed(); i >= 0; i = firstClosed()) {
    ordered = ordered.filter((_, k) => k !== i);
    scheduled = schedule(ordered);
    if (firstClosed() < 0) break;
    ordered = shortestFittingOrder(ordered, {
      schedule,
      isBad,
      misplaced,
      origin,
      dayEndMinute,
      alreadyMoved: false,
    });
    scheduled = schedule(ordered);
  }

  // assignTimeSlots preserves input order/length 1:1 (a plain .map), so
  // zipping by index back onto `ordered` is safe and avoids an id lookup.
  return scheduled.map((s, i) => ({
    ...s,
    lat: ordered[i].lat,
    lng: ordered[i].lng,
  }));
}

type FittingOrderOptions = {
  schedule: (stops: StopCandidate[]) => ScheduledStop[];
  /** Slotted while closed, or outdoors after dark. */
  isBad: (c: StopCandidate, slot: ScheduledStop) => boolean;
  /** How many stops break the day's sunset or midday-sun order. */
  misplaced: (stops: StopCandidate[], slots: ScheduledStop[]) => number;
  origin?: { lat: number; lng: number };
  dayEndMinute?: number;
  /** The given order already left the route, so a shorter one that fits as well replaces it. */
  alreadyMoved: boolean;
};

/**
 * The order with the fewest badly slotted stops, then the fewest misplaced
 * ones, then the shortest route: 清水寺 → 金閣寺 → 伏見稻荷 crossed 京都 twice
 * when starting at 金閣寺 fits as well (#668). Tries every order, a day having
 * at most MAX_STOPS_PER_DAY stops. Stops of one sight that are back to back
 * stay so.
 */
function shortestFittingOrder(
  stops: StopCandidate[],
  options: FittingOrderOptions,
): StopCandidate[] {
  if (stops.length > MAX_STOPS_PER_DAY) return stops;
  const { schedule, isBad, misplaced, origin, dayEndMinute, alreadyMoved } =
    options;
  const slots = schedule(stops);
  // The caller trims stops that run past the day's end, so an order that
  // ends later than both that and the given one would lose a stop.
  const latestEnd = Math.max(
    dayEndMinute ?? Number.POSITIVE_INFINITY,
    ...slots.map((s) => s.endMinute),
  );
  const badCount = (order: StopCandidate[], times: ScheduledStop[]) =>
    order.filter((c, i) => isBad(c, times[i]) || times[i].endMinute > latestEnd)
      .length;

  const byDistance = ordersKeepingGroups(stops)
    .map((order) => ({ order, km: routeKm(order, origin) }))
    .sort((a, b) => a.km - b.km);
  let best = stops;
  let bestBad = badCount(stops, slots);
  // Without a move to make up for, only fewer bad stops justify leaving the route.
  let bestMisplaced = alreadyMoved ? Number.POSITIVE_INFINITY : -1;
  // Shortest first, so the first order to reach a score is the one to keep.
  for (const { order } of byDistance) {
    const times = schedule(order);
    const bad = badCount(order, times);
    if (bad > bestBad) continue;
    const wrong = misplaced(order, times);
    if (bad === bestBad && wrong >= bestMisplaced) continue;
    best = order;
    bestBad = bad;
    bestMisplaced = wrong;
    if (bad === 0 && wrong === 0) break;
  }
  return best;
}

function routeKm(
  stops: StopCandidate[],
  origin: { lat: number; lng: number } | undefined,
): number {
  let km = 0;
  let from = origin;
  for (const stop of stops) {
    if (from) km += haversineKm(from.lat, from.lng, stop.lat, stop.lng);
    from = stop;
  }
  return km;
}

/** Every order of the stops in which neighbors sharing a groupId stay together. */
function ordersKeepingGroups(stops: StopCandidate[]): StopCandidate[][] {
  const runs: StopCandidate[][] = [];
  for (const stop of stops) {
    const run = runs.at(-1);
    if (run && stop.groupId !== undefined && run[0].groupId === stop.groupId)
      run.push(stop);
    else runs.push([stop]);
  }
  return permutations(runs).flatMap((order) =>
    order.reduce<StopCandidate[][]>(
      (heads, run) =>
        heads.flatMap((head) =>
          permutations(run).map((tail) => [...head, ...tail]),
        ),
      [[]],
    ),
  );
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) =>
    permutations(items.filter((_, k) => k !== i)).map((rest) => [
      item,
      ...rest,
    ]),
  );
}
