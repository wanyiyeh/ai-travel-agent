import { haversineKm } from "@/lib/geo";
import { isClosedOn } from "@/lib/osm/openingHours";

// PLAN-017 (ADR-0056): which day each place the traveler wants to go to is
// on, before the product fills the rest. As many as fit; of the ways to fit
// that many, the one with the least travel; then in the order they were
// given. A place that takes a whole day gets one before the rest are counted.
// The same input always gives the same days.

type LatLng = { lat: number; lng: number };

export type WantedStop = LatLng & {
  /** OSM opening_hours; without them, or unreadable, it goes on any day. */
  openingHours?: string;
};

export type WantedDay = {
  /** YYYY-MM-DD; without it every place counts as open. */
  date?: string;
  /** How many stops the day has time for (estimateStopCapacity). */
  capacity: number;
  /** How many on a day out of town, less for the way there; 0 if it can't be one. */
  outingCapacity: number;
};

export type AssignWantedOptions<T = unknown> = {
  /** The city's center, where each day starts from. */
  center: LatLng;
  /** Further out than this and a place gets a day of its own, out of town. */
  outskirtsKm: number;
  /**
   * How far apart two places of a day should be. A limit on a day out of
   * town; in town only a preference, since a place with time for it is
   * better seen across town than left out.
   */
  apartKm: number;
  /** Places that take a whole day by themselves, in town too (a theme park). */
  wholeDay?: ReadonlySet<T>;
};

export type WantedLeftReason =
  /** Closed on every one of the days. */
  | "closed"
  /** No time left on the days it's open. */
  | "no_room";

export type WantedAssignment<T> = {
  /** One for each day given; `outing` for a day out of town or at a whole-day place. */
  days: { places: T[]; outing: boolean }[];
  left: { place: T; reason: WantedLeftReason }[];
};

/** Travel shorter by less than this isn't shorter: rounding, not distance. */
const EPSILON_KM = 1e-6;

export function assignWantedPlaces<T extends WantedStop>(
  places: readonly T[],
  days: readonly WantedDay[],
  { center, outskirtsKm, apartKm, wholeDay }: AssignWantedOptions<T>,
): WantedAssignment<T> {
  // Everything below goes by index: places in the traveler's order, days in the trip's.
  const all = places.map((_, p) => p);
  const kmBetween = places.map((a) =>
    places.map((b) => haversineKm(a.lat, a.lng, b.lat, b.lng)),
  );
  const kmOut = places.map((p) =>
    haversineKm(center.lat, center.lng, p.lat, p.lng),
  );
  const open = places.map((p) =>
    days.map(
      ({ date }) =>
        date === undefined || isClosedOn(p.openingHours, date) !== true,
    ),
  );
  const isWholeDay = (p: number) => wholeDay?.has(places[p]) === true;
  /** Not for a day in town: it has a day of its own or none. */
  const isOut = (p: number) => kmOut[p] > outskirtsKm || isWholeDay(p);

  const outings = planOutings();
  const outingPlaces = new Set([...outings.values()].flat());
  const byDay = shortenTravel(
    fitInTown(outings),
    all.filter((p) => !isOut(p) && !outingPlaces.has(p)),
  );
  for (const [d, group] of outings) byDay[d] = group;

  const placed = new Set(byDay.flat());
  return {
    days: byDay.map((group, d) => ({
      places: [...group].sort((a, b) => a - b).map((p) => places[p]),
      outing: outings.has(d),
    })),
    left: all
      .filter((p) => !placed.has(p))
      .map((p) => ({
        place: places[p],
        reason:
          days.length > 0 && !open[p].includes(true) ? "closed" : "no_room",
      })),
  };

  /**
   * The day out around `seed` on day `d`: the other places out of town near
   * it, then those in town, as long as each is near all the others. Nothing
   * joins a place that takes the whole day, nor does it join another's.
   */
  function outingAround(
    seed: number,
    d: number,
    taken: ReadonlySet<number>,
  ): number[] {
    const group = [seed];
    if (isWholeDay(seed)) return group;
    const others = all
      .filter(
        (p) => p !== seed && !taken.has(p) && open[p][d] && !isWholeDay(p),
      )
      .sort(
        (a, b) =>
          Number(isOut(b)) - Number(isOut(a)) ||
          kmBetween[seed][a] - kmBetween[seed][b] ||
          a - b,
      );
    for (const p of others) {
      if (group.length >= days[d].outingCapacity) break;
      if (group.every((q) => kmBetween[p][q] <= apartKm)) group.push(p);
    }
    return group;
  }

  /**
   * Which days are spent out of town, and where: one more at a time, the one
   * that fits the most places over the whole stay, while that number grows.
   * So a day out never costs as many places in town as it adds, except for a
   * place that takes the whole day: that one counts for more than all the rest.
   * One day at a time isn't proven the best: against every way there is, on
   * 3000 small random trips, 2 fitted a place fewer than they could.
   */
  function planOutings(): Map<number, number[]> {
    let current = new Map<number, number[]>();
    let count = countPlaced(current);
    for (;;) {
      let best: { plan: Map<number, number[]>; count: number; km: number } = {
        plan: current,
        count,
        km: 0,
      };
      const consider = (plan: Map<number, number[]>, km: number) => {
        const n = countPlaced(plan);
        if (
          n > best.count ||
          (n === best.count && n > count && km < best.km - EPSILON_KM)
        )
          best = { plan, count: n, km };
      };
      const taken = new Set([...current.values()].flat());
      for (const seed of all) {
        if (!isOut(seed) || taken.has(seed)) continue;
        for (const [d, day] of days.entries()) {
          if (day.outingCapacity < 1 || !open[seed][d]) continue;
          const displaced = current.get(d);
          if (!displaced) {
            consider(
              new Map(current).set(d, outingAround(seed, d, taken)),
              kmOut[seed],
            );
            continue;
          }
          // The day is another outing's, which may be open on a free day too.
          const others = new Set(
            [...taken].filter((p) => !displaced.includes(p)),
          );
          const group = outingAround(seed, d, others);
          if (group.includes(displaced[0])) continue;
          for (const [e, other] of days.entries()) {
            if (
              current.has(e) ||
              other.outingCapacity < 1 ||
              !open[displaced[0]][e]
            )
              continue;
            const moved = outingAround(
              displaced[0],
              e,
              new Set([...others, ...group]),
            );
            consider(new Map(current).set(d, group).set(e, moved), kmOut[seed]);
          }
        }
      }
      if (best.count === count) return current;
      current = best.plan;
      count = best.count;
    }
  }

  function countPlaced(plan: ReadonlyMap<number, number[]>): number {
    const out = [...plan.values()].flat();
    return (
      out.length +
      out.filter(isWholeDay).length * places.length +
      fitInTown(plan).flat().length
    );
  }

  /**
   * The places in town on the days left, as many as can be: each takes a day
   * it's open, moving the ones before it to another when that makes room.
   */
  function fitInTown(plan: ReadonlyMap<number, number[]>): number[][] {
    const taken = new Set([...plan.values()].flat());
    const byDay: number[][] = days.map(() => []);
    const place = (p: number, tried: Set<number>): boolean => {
      for (const [d, day] of days.entries()) {
        if (plan.has(d) || !open[p][d] || tried.has(d)) continue;
        tried.add(d);
        if (byDay[d].length < day.capacity) {
          byDay[d].push(p);
          return true;
        }
        for (const [i, q] of byDay[d].entries()) {
          if (place(q, tried)) {
            byDay[d][i] = p;
            return true;
          }
        }
      }
      return false;
    };
    for (const p of all) if (!isOut(p) && !taken.has(p)) place(p, new Set());
    return byDay;
  }

  /** A day's pairs too far apart, then the km it takes to link its places to the center. */
  function costOf(group: readonly number[]): [apart: number, km: number] {
    let apart = 0;
    let km = 0;
    const toTree = group.map((p) => kmOut[p]);
    const linked = group.map(() => false);
    for (let n = 0; n < group.length; n++) {
      let next = -1;
      for (let i = 0; i < group.length; i++)
        if (!linked[i] && (next < 0 || toTree[i] < toTree[next])) next = i;
      linked[next] = true;
      km += toTree[next];
      for (let i = 0; i < group.length; i++) {
        if (linked[i]) continue;
        const between = kmBetween[group[next]][group[i]];
        if (between > apartKm) apart++;
        toTree[i] = Math.min(toTree[i], between);
      }
    }
    return [apart, km];
  }

  /**
   * The same number of places with less travel: moves one to another day,
   * swaps two, or trades one for a place left out, whichever saves the most,
   * until nothing does.
   */
  function shortenTravel(start: number[][], candidates: number[]): number[][] {
    const byDay = start.map((group) => [...group]);
    for (;;) {
      const costs = byDay.map(costOf);
      let best: { apart: number; km: number; changes: [number, number[]][] } = {
        apart: 0,
        km: 0,
        changes: [],
      };
      const consider = (...changes: [number, number[]][]) => {
        let apart = 0;
        let km = 0;
        for (const [d, group] of changes) {
          const [newApart, newKm] = costOf(group);
          apart += newApart - costs[d][0];
          km += newKm - costs[d][1];
        }
        if (
          apart < best.apart ||
          (apart === best.apart && km < best.km - EPSILON_KM)
        )
          best = { apart, km, changes };
      };
      const placed = new Set(byDay.flat());
      const leftOut = candidates.filter((p) => !placed.has(p));
      for (const [d, group] of byDay.entries()) {
        for (const p of group) {
          const without = group.filter((x) => x !== p);
          for (const q of leftOut)
            if (open[q][d]) consider([d, [...without, q]]);
          for (const [e, other] of byDay.entries()) {
            if (e === d || !open[p][e]) continue;
            // An outing's day is empty here, and not for places in town.
            if (!outings.has(e) && other.length < days[e].capacity)
              consider([d, without], [e, [...other, p]]);
            if (e < d) continue;
            for (const q of other)
              if (open[q][d])
                consider(
                  [d, [...without, q]],
                  [e, [...other.filter((x) => x !== q), p]],
                );
          }
        }
      }
      if (best.changes.length === 0) return byDay;
      for (const [d, group] of best.changes) byDay[d] = group;
    }
  }
}
