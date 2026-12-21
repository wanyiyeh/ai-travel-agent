export type DepartureDayBudget = {
  cutoffMinute: number;
  estimatedCount: number;
};

// Mirrors buildSystemPrompt's existing "at least 3 hours before the return
// flight" rule (itineraryGen.ts buildFlightTimePrompt) — a real check-in/
// security buffer, not a placeholder.
const DEPARTURE_BUFFER_MINUTES = 3 * 60;

// No returnDepartureTime (FlightInfoSchema field is optional) — assume a
// conservative half-day rather than generating nothing.
const DEFAULT_DEPARTURE_CUTOFF_MINUTE = 14 * 60;

// Same duration+buffer heuristic scale as assignTimeSlots' moderate-pace
// buffer + a typical attraction's default duration — rough, not precise (see
// plan/hybrid-rule-engine-scheduling.md section 7 on duration estimates being
// approximate throughout this project, not just here).
const AVG_STOP_BLOCK_MINUTES = 90;
const MAX_DEPARTURE_STOPS = 3;

/**
 * How many attraction stops plausibly fit into a trip's last morning/early
 * afternoon before the traveler needs to head to the airport — pure clock
 * arithmetic, no LLM judgment needed (unlike a transit day's arrival-activity
 * count, which depends on real-world inter-city distance knowledge an LLM
 * has and this project has no rule-engine data source for). The caller
 * (generateDepartureDayStops, itineraryCityGen.ts) still filters the actual
 * scheduled stops by `cutoffMinute` afterward — this count is just a
 * starting estimate for how many candidates to select.
 */
export function computeDepartureDayBudget(
  returnDepartureMinute: number | undefined,
  dayStartMinute = 8 * 60,
  // Time needed before the airport buffer — returning a rental car.
  extraBufferMinutes = 0,
  // Time to the airport and check-in; a 國內 trip just heads home (domesticTrips.ts).
  departureBufferMinutes = DEPARTURE_BUFFER_MINUTES,
): DepartureDayBudget {
  const cutoffMinute =
    (returnDepartureMinute != null
      ? returnDepartureMinute - departureBufferMinutes
      : DEFAULT_DEPARTURE_CUTOFF_MINUTE) - extraBufferMinutes;

  const availableMinutes = cutoffMinute - dayStartMinute;
  const estimatedCount =
    availableMinutes <= 0
      ? 0
      : Math.min(
          MAX_DEPARTURE_STOPS,
          Math.floor(availableMinutes / AVG_STOP_BLOCK_MINUTES),
        );

  return { cutoffMinute, estimatedCount };
}

/**
 * The return day's stops that end by the cutoff (#490). Trimming the
 * schedule's tail keeps whatever the route put first, and on a short day
 * that was often the least wanted: 首爾's last morning kept a 3-hour museum
 * and lost 清溪川 and 宗廟 behind it. So this also tries dropping the
 * lowest-scored stop and scheduling the rest again, until they fit, and
 * keeps whichever way leaves more stops, then the higher total score. It
 * never keeps fewer stops than trimming the tail.
 */
export function stopsBeforeCutoff<
  C extends { id: string },
  S extends { id: string; endMinute: number },
>(
  chosen: readonly C[],
  schedule: (stops: C[]) => S[],
  score: (stop: C) => number,
  cutoffMinute: number,
): S[] {
  const fits = (s: S) => s.endMinute <= cutoffMinute;
  const scheduled = schedule([...chosen]);
  const trimmed = scheduled.filter(fits);
  if (trimmed.length === scheduled.length) return scheduled;

  let kept = [...chosen];
  let dropped = scheduled;
  while (kept.length > 1 && !dropped.every(fits)) {
    const lowest = kept.reduce((low, c) => (score(c) < score(low) ? c : low));
    kept = kept.filter((c) => c !== lowest);
    dropped = schedule(kept);
  }
  const lowestDropped = dropped.filter(fits);

  const byId = new Map(chosen.map((c) => [c.id, c]));
  const total = (stops: S[]) =>
    stops.reduce((sum, s) => sum + score(byId.get(s.id) as C), 0);
  if (lowestDropped.length !== trimmed.length)
    return lowestDropped.length > trimmed.length ? lowestDropped : trimmed;
  return total(lowestDropped) > total(trimmed) ? lowestDropped : trimmed;
}
