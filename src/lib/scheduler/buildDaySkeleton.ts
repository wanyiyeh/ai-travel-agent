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
import {
  keepOutdoorBeforeSunset,
  keepOutdoorOffMidday,
} from "@/lib/indoorOutdoor";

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
   * stop that starts while its place is closed, or closes within
   * MIN_OPEN_VISIT_MINUTES, swaps places with another stop when that helps,
   * and is dropped when nothing does.
   */
  closedAt?: (candidate: StopCandidate, minute: number) => boolean;
};

export type SkeletonStop = ScheduledStop & { lat: number; lng: number };

const DEFAULT_MEAL_TYPES = ["restaurant", "meal"];

/**
 * How long a stop's place must stay open after it starts for the slot to
 * count as open (closedAt). The visit may run past closing: a museum that
 * closes at 17:00 still makes a 15:15 stop, the end of its long slot cut
 * short. Requiring the whole slot dropped 東京國立博物館 from a 上野 day where
 * every place closes at 17:00 (PLAN-011).
 */
const MIN_OPEN_VISIT_MINUTES = 60;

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
  if (darkEarly) ordered = keepOutdoorBeforeSunset(ordered, isOutdoorInDark);

  const schedule = (stops: StopCandidate[]) =>
    assignTimeSlots(
      stops.map((c) => ({
        id: c.id,
        type: c.type,
        isMeal: c.type != null && mealTypes.includes(c.type),
      })),
      { pace, dayStartMinute, dayEndMinute, fixedBlocks },
    );
  const inDark = (c: StopCandidate, slot: ScheduledStop) =>
    darkEarly && isOutdoorInDark(c) && slot.endMinute > sunsetMinute;
  // Closed on arrival, or closing before the visit's first MIN_OPEN_VISIT_MINUTES.
  const whileClosed = (c: StopCandidate, slot: ScheduledStop) =>
    closedAt !== undefined &&
    (closedAt(c, slot.startMinute) ||
      closedAt(
        c,
        Math.min(slot.endMinute, slot.startMinute + MIN_OPEN_VISIT_MINUTES) - 1,
      ));

  let scheduled = schedule(ordered);
  if (closedAt) {
    ordered = swapIntoOpenHours(
      ordered,
      scheduled,
      schedule,
      (c, slot) => whileClosed(c, slot) || inDark(c, slot),
    );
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
  // Then one still slotted while it's closed, one at a time: the rest moving up can fix another.
  for (
    let i = ordered.findIndex((c, k) => whileClosed(c, scheduled[k]));
    i >= 0;
  ) {
    ordered = ordered.filter((_, k) => k !== i);
    scheduled = schedule(ordered);
    i = ordered.findIndex((c, k) => whileClosed(c, scheduled[k]));
  }

  // assignTimeSlots preserves input order/length 1:1 (a plain .map), so
  // zipping by index back onto `ordered` is safe and avoids an id lookup.
  return scheduled.map((s, i) => ({
    ...s,
    lat: ordered[i].lat,
    lng: ordered[i].lng,
  }));
}

/**
 * Swaps stops around while that leaves fewer of them slotted badly (closed,
 * or out after dark), keeping the route order otherwise. Each pass takes the
 * swap that helps most; a day has few enough stops to try every pair.
 */
function swapIntoOpenHours(
  stops: StopCandidate[],
  slots: ScheduledStop[],
  schedule: (stops: StopCandidate[]) => ScheduledStop[],
  isBad: (c: StopCandidate, slot: ScheduledStop) => boolean,
): StopCandidate[] {
  const badCount = (order: StopCandidate[], times: ScheduledStop[]) =>
    order.filter((c, i) => isBad(c, times[i])).length;
  let best = stops;
  let bestBad = badCount(stops, slots);
  while (bestBad > 0) {
    let improved: { order: StopCandidate[]; bad: number } | undefined;
    for (let i = 0; i < best.length; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const order = [...best];
        [order[i], order[j]] = [order[j], order[i]];
        const bad = badCount(order, schedule(order));
        if (bad < (improved?.bad ?? bestBad)) improved = { order, bad };
      }
    }
    if (!improved) break;
    best = improved.order;
    bestBad = improved.bad;
  }
  return best;
}
