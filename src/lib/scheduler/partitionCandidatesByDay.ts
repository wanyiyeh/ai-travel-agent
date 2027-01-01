import {
  scoreCandidate,
  type StopCandidate,
} from "@/lib/scheduler/selectAndOrderStops";
import { haversineKm } from "@/lib/geo";

/**
 * Per-day stop counts for partitionCandidatesByDay when the pool is too small
 * to give every day its full capacity. Nearby Search returns at most 20
 * places, so filling days in order let days 1-5 of a 9-day city block take
 * all 20 and left days 6-9 empty (validateItinerary's DAY_TOO_FEW_STOPS,
 * plan/hybrid-rule-engine-scheduling.md 0.10). Deals the pool out one stop
 * per day in turn instead, skipping days already at their own cap
 * (`maxPerDay[i]` — the trip's arrival day has less time than the rest).
 */
export function distributeStopsPerDay(
  poolSize: number,
  maxPerDay: number[],
): number[] {
  const counts = maxPerDay.map(() => 0);
  let remaining = poolSize;
  let dealt = true;
  while (remaining > 0 && dealt) {
    dealt = false;
    for (let i = 0; i < counts.length && remaining > 0; i++) {
      if (counts[i] < maxPerDay[i]) {
        counts[i]++;
        remaining--;
        dealt = true;
      }
    }
  }
  return counts;
}

/** By how much a place's score makes it worth a day before one with more next door (nextDoorKm). */
const FAR_BETTER_BY = 2;

/**
 * How many of a day's `count` stops these take: a long stay (stayMinutes)
 * leaves room for one other.
 */
const slotsOf = (stops: readonly StopCandidate[], count: number) =>
  stops.reduce(
    (sum, c) => sum + (c.stayMinutes ? Math.max(1, count - 1) : 1),
    0,
  );

export type DayThemeSlots = {
  onTheme: (c: StopCandidate) => boolean;
  /** How many of the day's stops should be on theme. */
  themeCount: number;
};

export type PartitionOptions = {
  /** Per day; undefined for a day without a theme. */
  themes?: (DayThemeSlots | undefined)[];
  /** The popular-sight pool, for a themed day's remaining stops. */
  isPopular?: (c: StopCandidate) => boolean;
  /** The one day a candidate may go on (a seasonal highlight); undefined for any day. */
  reservedDay?: (c: StopCandidate) => number | undefined;
  /**
   * How far from the day's first place the rest may spread before their
   * score halves (selectAndOrderStops' DISTANCE_REFERENCE_KM, 3km). Smaller
   * keeps a 長輩 day in one area.
   */
  spreadKm?: number;
  /**
   * How popular a place is, as its search ranked it (0 = first); undefined
   * when it wasn't ranked. A themed day seeds from its theme's most popular
   * place left rather than the one nearest the lodging: staying in 新宿, a
   * 文化巡禮 day kept to small galleries nearby and never reached 上野.
   */
  popularityRank?: (c: StopCandidate) => number | undefined;
  /**
   * How far apart any two of a day's places may be. Past it the day stays
   * short rather than crossing town: 台場 had 2 places, and its day's third
   * came from 渋谷, 8km away (plan/attraction-candidate-pool.md). Measured
   * between every pair, not from the seed: from 皇居, in the middle of 東京,
   * 4km reached both 新宿御苑 and 上野, 6.5km apart. A reserved candidate (a
   * seasonal highlight) still goes on its day wherever it is and doesn't
   * count against the others — unless it's the day's seed, which the rest
   * keep to like any seed. See suburbReservedKm for one that isn't limited.
   */
  maxApartKm?: number;
  /**
   * How far from `anchor` a reserved seed must be for its day to be left
   * unlimited: 箕面公園, 20km out of 大阪, left its 賞楓 day short, and topping
   * it up around 箕面 brought its own waterfall and observatory — the whole
   * day in one park, where the day used to be 箕面 in the morning and the
   * city after. Inside town that freedom went too far: 釜山大學's 賞楓 day
   * took X the SKY from 海雲台, 11.6km away. Undefined: every reserved seed
   * is unlimited.
   */
  suburbReservedKm?: number;
  /**
   * Whether a candidate is closed on day i (an OSM place's opening_hours,
   * ADR-0033); omit, or say false, when that isn't known. A day leaves out
   * what's closed that day when another of the days could take it. One
   * closed on every day it could go on is a last resort: it fills a day
   * only after everything open there.
   */
  closedOn?: (c: StopCandidate, dayIdx: number) => boolean;
  /**
   * Candidates of which a day takes at most one (an OSM district, ADR-0034).
   * Claude scores 銀座, 秋葉原 and 淺草 as high as the landmarks, and a Tokyo
   * stay spent four of its stops on districts while 東京晴空塔 and 上野恩賜公園
   * were left out. A day with no room left for one stays short rather than
   * take a second.
   */
  onePerDay?: (c: StopCandidate) => boolean;
  /**
   * How close two places are when they are all but one stop: 棲旭橋 is the
   * bridge into 玉山祠, 16m from it. Taking one takes the other too, unless
   * it's closed that day, and neither is gone back to on another day while
   * there is anything else. Undefined: distance alone never ties places.
   */
  sameSiteKm?: number;
  /**
   * How close a place is when a day already nearby should have it before
   * anything further off, best first. Distance only lowers a score (it
   * halves at spreadKm), so fame decided: 延祐寺, 138m from 胡志明紀念堂, went
   * on another day (#656). Only for places good enough to be on the trip
   * anyway, so a minor one next door doesn't take a better one's stop.
   */
  nextDoorKm?: number;
  /**
   * A candidate that starts the first day it can go on, ahead of better
   * scored ones nearer the lodging (parkStay.ts's getsDayFirst), once
   * another day has its stops. A themed day keeps its own start.
   */
  getsDayFirst?: (c: StopCandidate) => boolean;
  /** Places the trip visits on days not planned here, for sameSiteKm. */
  elsewhere?: readonly { lat: number; lng: number }[];
};

export type PartitionResult = {
  days: StopCandidate[][];
  /**
   * Each day's seed — where fillShortDays looks for more. Undefined for a day
   * that got nothing, or one that starts from a reserved candidate out of
   * town (not limited by maxApartKm, so not topped up either).
   */
  seeds: (StopCandidate | undefined)[];
};

/**
 * Splits one shared candidate pool into disjoint per-day groups — the gap
 * found while scoping how to wire buildDaySkeleton into a real multi-day
 * city block (plan/hybrid-rule-engine-scheduling.md Phase 3): every existing
 * scheduler module operates on one day's candidate pool at a time, but a
 * city staying N days needs N non-overlapping selections from one pool so
 * the same place never gets scheduled twice.
 *
 * `perDayCounts[i]` is how many candidates day i needs (its own
 * buildDaySkeleton `count`) — lengths need not be equal across days. Each
 * day's group is picked in two steps: the single highest-scoring remaining
 * candidate becomes that day's "seed" (spreads the best-reviewed places
 * across days instead of one day claiming them all), then the group fills
 * out with the `count - 1` best candidates scored from the seed — rating ×
 * interest × distance from the seed (keeps each day's stops in one area
 * rather than scattered across the city, while still favoring the
 * traveler's interests — selectAndOrderStops/buildDaySkeleton still does the actual
 * within-day route ordering afterward, this only decides which candidates
 * belong to which day). If the pool runs out, later days simply get fewer
 * candidates than requested rather than reusing an already-assigned one.
 * Candidates sharing a `groupId` always land on the same day.
 *
 * With `options.themes`, a themed day seeds from an on-theme place, fills
 * `themeCount` stops (seed included) from on-theme places, and the rest from
 * `isPopular` ones — each step falling back to anything left when its kind
 * runs out, so a day is never short just because the theme pool is.
 * A candidate with `options.reservedDay` only ever goes on that day.
 *
 * With `options.sameSiteKm` and `options.nextDoorKm` (OSM trips), a place
 * brings along what stands at its spot, and a day takes what is next door
 * before anything further off.
 */
export function partitionCandidatesByDay(
  candidates: StopCandidate[],
  perDayCounts: number[],
  interestWeights: Record<string, number> = {},
  anchor?: { lat: number; lng: number },
  options: PartitionOptions = {},
): StopCandidate[][] {
  return partitionCandidatesWithSeeds(
    candidates,
    perDayCounts,
    interestWeights,
    anchor,
    options,
  ).days;
}

/** partitionCandidatesByDay plus each day's seed. */
export function partitionCandidatesWithSeeds(
  candidates: StopCandidate[],
  perDayCounts: number[],
  interestWeights: Record<string, number> = {},
  anchor?: { lat: number; lng: number },
  options: PartitionOptions = {},
): PartitionResult {
  const remaining = [...candidates];
  const days: StopCandidate[][] = [];
  const seeds: (StopCandidate | undefined)[] = [];
  const { nextDoorKm } = options;
  const worthTheTrip = bestOf(
    candidates,
    perDayCounts.reduce((sum, n) => sum + n, 0),
    interestWeights,
  );
  const groupOf = (c: StopCandidate) =>
    c.groupId ? remaining.filter((r) => r.groupId === c.groupId) : [c];
  const take = (group: StopCandidate[]) => {
    for (const c of group) remaining.splice(remaining.indexOf(c), 1);
    return group;
  };

  perDayCounts.forEach((count, dayIdx) => {
    if (count <= 0 || remaining.length === 0) {
      days.push([]);
      seeds.push(undefined);
      return;
    }
    const theme = options.themes?.[dayIdx];
    const allowedOn = (c: StopCandidate, d: number) => {
      const reserved = options.reservedDay?.(c);
      return perDayCounts[d] > 0 && (reserved === undefined || reserved === d);
    };
    // A group (parts of one sight) is closed on a day when any part is.
    const closedOn = (c: StopCandidate, d: number) =>
      options.closedOn !== undefined &&
      groupOf(c).some((m) => options.closedOn!(m, d));
    const closedHere = (c: StopCandidate) => closedOn(c, dayIdx);
    const closedWherever = (c: StopCandidate) =>
      perDayCounts.every((_, d) => !allowedOn(c, d) || closedOn(c, d));
    const open = (c: StopCandidate) =>
      allowedOn(c, dayIdx) && (!closedHere(c) || closedWherever(c));
    // Set once the day has its seed; the seed itself is never refused.
    let day: StopCandidate[] = [];
    const roomFor = (c: StopCandidate) => withinOnePerDay(day, c, options);
    // A candidate with its group, and what is all but one stop with it.
    const siteOf = (c: StopCandidate) => {
      const site = groupOf(c);
      for (const r of remaining) {
        if (
          !site.includes(r) &&
          worthTheTrip.has(r) &&
          isSameSite(c, r, options) &&
          allowedOn(r, dayIdx) &&
          !closedHere(r) &&
          withinOnePerDay([...day, ...site], r, options)
        )
          site.push(...groupOf(r));
      }
      return site;
    };
    const goesBack = (c: StopCandidate) =>
      isOnAnotherDay(c, days, dayIdx, options);
    const nextDoorTo = (c: StopCandidate) =>
      nextDoorKm === undefined
        ? []
        : remaining.filter(
            (r) =>
              r !== c &&
              worthTheTrip.has(r) &&
              haversineKm(c.lat, c.lng, r.lat, r.lng) <= nextDoorKm,
          );
    const openNextDoorTo = (c: StopCandidate) =>
      nextDoorTo(c).filter((r) => allowedOn(r, dayIdx) && !closedHere(r));
    // Next door to a place closed today that a later day can visit with it:
    // 延祐寺 went on a Friday, when 胡志明紀念堂 is closed (#656).
    const betterLater = (c: StopCandidate) =>
      nextDoorTo(c).some(
        (r) =>
          closedHere(r) &&
          perDayCounts.some(
            (_, d) =>
              d > dayIdx &&
              allowedOn(r, d) &&
              allowedOn(c, d) &&
              !closedOn(r, d) &&
              !closedOn(c, d),
          ),
      );

    remaining.sort(
      (a, b) =>
        scoreCandidate(b, interestWeights, anchor) -
        scoreCandidate(a, interestWeights, anchor),
    );
    // A group (parts of one sight) is taken whole. The seed is the best place
    // whose group fits; one that fits nowhere still goes in whole, not split.
    const fits = (c: StopCandidate) =>
      open(c) && slotsOf(groupOf(c), count) <= count;
    const siteFits = (c: StopCandidate) => slotsOf(siteOf(c), count) <= count;
    const fitsOpen = (c: StopCandidate) => fits(c) && !closedHere(c);
    const rank = (c: StopCandidate) => options.popularityRank?.(c) ?? Infinity;
    const themeSeed = theme
      ? remaining
          .filter((c) => theme.onTheme(c) && fitsOpen(c))
          // Stable: equally ranked (or unranked) places keep the score order.
          // Not rank(a) - rank(b): two unranked give Infinity - Infinity = NaN,
          // which scrambled the sort and made 東京鐵塔 (unranked) the seed.
          .sort((a, b) =>
            rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1,
          )[0]
      : undefined;
    // With enough next door to fill the day, it is only seen whole on a day
    // that starts with it: 胡志明紀念堂 and what's around it.
    const fillsTheDay = (c: StopCandidate) => {
      const around = openNextDoorTo(c).length;
      return around > 0 && 1 + around >= count;
    };
    const nearSeed =
      themeSeed ??
      remaining.find(
        (c) => fitsOpen(c) && siteFits(c) && !goesBack(c) && !betterLater(c),
      ) ??
      remaining.find((c) => fitsOpen(c) && siteFits(c) && !goesBack(c)) ??
      remaining.find(fitsOpen) ??
      remaining.find(fits) ??
      remaining.find(open);
    // No later day is left for a far better place: the distance from the
    // lodging gave 河內's last day to a minor museum 600m away over
    // 越南民族博物館, 6km out (#656). Not on a day planned alone, which stays
    // near the lodging: no other day passed the place over.
    const isLastOfSeveral =
      days.some((d) => d.length > 0) &&
      !perDayCounts.some((n, d) => d > dayIdx && n > 0);
    const lastChance =
      nextDoorKm !== undefined &&
      !themeSeed &&
      isLastOfSeveral &&
      nearSeed &&
      !worthTheTrip.has(nearSeed)
        ? remaining.find(
            (c) =>
              worthTheTrip.has(c) &&
              fitsOpen(c) &&
              siteFits(c) &&
              !goesBack(c) &&
              !betterLater(c) &&
              scoreCandidate(c, interestWeights) >=
                scoreCandidate(nearSeed, interestWeights) + FAR_BETTER_BY,
          )
        : undefined;
    const usualSeed = lastChance ?? nearSeed;
    // More far better places are left than days to start with them: starting
    // with 釜山塔 and its streets left 海東龍宮寺 without a day.
    const crowdsOut = (c: StopCandidate) => {
      const enough = scoreCandidate(c, interestWeights) + FAR_BETTER_BY;
      const farBetter = remaining.filter(
        (r) => scoreCandidate(r, interestWeights) >= enough,
      ).length;
      const daysLeft = perDayCounts.filter((n, d) => d > dayIdx && n > 0);
      return farBetter > daysLeft.length;
    };
    // Only one as good as the usual start, too.
    const firstInLine = days.some((d) => d.length > 0)
      ? remaining.find((c) => options.getsDayFirst?.(c) === true && fitsOpen(c))
      : undefined;
    const seed =
      themeSeed ??
      firstInLine ??
      remaining.find(
        (c) =>
          worthTheTrip.has(c) &&
          fitsOpen(c) &&
          siteFits(c) &&
          !goesBack(c) &&
          !betterLater(c) &&
          fillsTheDay(c) &&
          !crowdsOut(c) &&
          scoreCandidate(c, interestWeights) >=
            scoreCandidate(usualSeed ?? c, interestWeights),
      ) ??
      usualSeed;
    if (!seed) {
      days.push([]);
      seeds.push(undefined);
      return;
    }
    day = take(siteFits(seed) ? siteOf(seed) : groupOf(seed));
    const unlimited =
      options.reservedDay?.(seed) === dayIdx &&
      (options.suburbReservedKm === undefined ||
        anchor === undefined ||
        haversineKm(anchor.lat, anchor.lng, seed.lat, seed.lng) >
          options.suburbReservedKm);
    const inReach = (c: StopCandidate) =>
      unlimited ||
      options.reservedDay?.(c) === dayIdx ||
      withinApart(day, c, options, dayIdx, seed);

    // The same score as the seed's, but measured from the seed instead of the
    // lodging, so the day stays in one area. Picking by distance alone undid the
    // interest weights: staying in Shinjuku, the 8 places nearest each seed were
    // the same for 文化歷史, 自然景觀 and no preference at all.
    remaining.sort(
      (a, b) =>
        scoreCandidate(b, interestWeights, seed, options.spreadKm) -
        scoreCandidate(a, interestWeights, seed, options.spreadKm),
    );
    const canTake = (c: StopCandidate, wanted: (c: StopCandidate) => boolean) =>
      remaining.includes(c) && // not taken with its group
      open(c) &&
      wanted(c) &&
      inReach(c) &&
      roomFor(c);
    const isNextDoor = (c: StopCandidate) =>
      nextDoorKm !== undefined &&
      day.some((d) => haversineKm(d.lat, d.lng, c.lat, c.lng) <= nextDoorKm);
    const fillNextDoor = (
      limit: number,
      wanted: (c: StopCandidate) => boolean,
    ) => {
      if (nextDoorKm === undefined) return;
      while (slotsOf(day, count) < limit) {
        // Still in score order, sorted above.
        const next = remaining.find(
          (c) =>
            worthTheTrip.has(c) &&
            canTake(c, wanted) &&
            !closedHere(c) &&
            isNextDoor(c) &&
            slotsOf([...day, ...siteOf(c)], count) <= limit,
        );
        if (!next) return;
        day.push(...take(siteOf(next)));
      }
    };
    const fill = (
      limit: number,
      wanted: (c: StopCandidate) => boolean,
      takeWith = siteOf,
    ) => {
      fillNextDoor(limit, wanted);
      for (const candidate of [...remaining]) {
        if (slotsOf(day, count) >= limit) break;
        if (!canTake(candidate, wanted)) continue;
        const group = takeWith(candidate);
        if (slotsOf([...day, ...group], count) > limit) continue;
        day.push(...take(group));
        fillNextDoor(limit, wanted);
      }
    };
    // Whether taking `c` now leaves a place next door to it for another day.
    // Not one next door to the day already: that carries on what it started.
    const leavesNextDoor = (c: StopCandidate) =>
      !isNextDoor(c) &&
      (betterLater(c) || day.length + 1 + openNextDoorTo(c).length > count);
    const openHere =
      (wanted: (c: StopCandidate) => boolean) => (c: StopCandidate) =>
        wanted(c) && !closedHere(c) && !goesBack(c);
    if (theme) {
      fill(theme.themeCount, openHere(theme.onTheme));
      if (options.isPopular) fill(count, openHere(options.isPopular));
    }
    // What has more next door than fits waits for a day that starts with it,
    // as long as something as good can go here.
    if (
      nextDoorKm !== undefined &&
      perDayCounts.some((n, d) => d > dayIdx && n > 0)
    )
      fill(
        count,
        openHere((c) => worthTheTrip.has(c) && !leavesNextDoor(c)),
      );
    fill(
      count,
      openHere(() => true),
    );
    // A spot already visited on another day, then places closed today that no
    // other day could take either: rather than a short day.
    fill(count, (c) => !closedHere(c));
    fill(count, () => true);
    // One of two that are all but one stop, when no day is left for both.
    if (!perDayCounts.some((n, d) => d > dayIdx && n > 0))
      fill(count, () => true, groupOf);

    days.push(day);
    seeds.push(unlimited ? undefined : seed);
  });

  return { days, seeds };
}

/**
 * Tops up the days partitionCandidatesWithSeeds left short of `targets[i]`
 * from `extra` — places found around each short day's seed, so what's added
 * is in that day's area. Same score as the first pass (rating × interest ×
 * distance from the seed) and the same `maxApartKm`. Days in order, each
 * extra used once, a group (parts of one sight) taken whole. A day still
 * short afterwards stays short. Days that are full, or got nothing, are
 * returned as they were.
 */
export function fillShortDays(
  days: StopCandidate[][],
  seeds: (StopCandidate | undefined)[],
  targets: number[],
  extra: StopCandidate[],
  interestWeights: Record<string, number> = {},
  options: Pick<
    PartitionOptions,
    | "spreadKm"
    | "maxApartKm"
    | "reservedDay"
    | "closedOn"
    | "onePerDay"
    | "sameSiteKm"
    | "elsewhere"
  > = {},
): StopCandidate[][] {
  const remaining = [...extra];
  return days.map((day, dayIdx) => {
    const seed = seeds[dayIdx];
    const target = targets[dayIdx] ?? 0;
    if (!seed || slotsOf(day, target) >= target) return day;
    const filled = [...day];
    const ranked = [...remaining].sort(
      (a, b) =>
        scoreCandidate(b, interestWeights, seed, options.spreadKm) -
        scoreCandidate(a, interestWeights, seed, options.spreadKm),
    );
    const groupOf = (c: StopCandidate) =>
      c.groupId ? remaining.filter((r) => r.groupId === c.groupId) : [c];
    const closed = (c: StopCandidate) =>
      options.closedOn !== undefined &&
      groupOf(c).some((m) => options.closedOn!(m, dayIdx));
    const goesBack = (c: StopCandidate) =>
      isOnAnotherDay(c, days, dayIdx, options);
    // Places open that day first; one at a spot another day visits, then one
    // closed that day, only rather than a short day.
    for (const [allowBack, allowClosed] of [
      [false, false],
      [true, false],
      [true, true],
    ]) {
      for (const candidate of ranked) {
        if (slotsOf(filled, target) >= target) break;
        if (!remaining.includes(candidate)) continue; // taken with its group
        if (!allowBack && goesBack(candidate)) continue;
        if (!allowClosed && closed(candidate)) continue;
        if (!withinApart(filled, candidate, options, dayIdx, seed)) continue;
        if (!withinOnePerDay(filled, candidate, options)) continue;
        const group = groupOf(candidate);
        if (slotsOf([...filled, ...group], target) > target) continue;
        for (const c of group) remaining.splice(remaining.indexOf(c), 1);
        filled.push(...group);
      }
    }
    return filled;
  });
}

/** The `count` best candidates wherever they are, by rating and interest. */
function bestOf(
  candidates: readonly StopCandidate[],
  count: number,
  interestWeights: Record<string, number>,
): ReadonlySet<StopCandidate> {
  return new Set(
    [...candidates]
      .sort(
        (a, b) =>
          scoreCandidate(b, interestWeights) -
          scoreCandidate(a, interestWeights),
      )
      .slice(0, count),
  );
}

/** Whether two places are all but one stop (sameSiteKm). */
function isSameSite(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  { sameSiteKm }: Pick<PartitionOptions, "sameSiteKm">,
): boolean {
  return (
    sameSiteKm !== undefined &&
    haversineKm(a.lat, a.lng, b.lat, b.lng) <= sameSiteKm
  );
}

/** Whether another day of the trip is already at `c`'s spot (sameSiteKm). */
function isOnAnotherDay(
  c: StopCandidate,
  days: readonly StopCandidate[][],
  dayIdx: number,
  options: Pick<PartitionOptions, "sameSiteKm" | "elsewhere">,
): boolean {
  if (options.sameSiteKm === undefined) return false;
  return [
    ...days.flatMap((day, d) => (d === dayIdx ? [] : day)),
    ...(options.elsewhere ?? []),
  ].some((p) => isSameSite(p, c, options));
}

/** Whether the day still has room for `c` under `onePerDay`. */
function withinOnePerDay(
  day: StopCandidate[],
  c: StopCandidate,
  options: Pick<PartitionOptions, "onePerDay">,
): boolean {
  const { onePerDay } = options;
  return !onePerDay || !onePerDay(c) || !day.some(onePerDay);
}

/** Whether `c` is within maxApartKm of each of the day's places — reserved ones aside, except the seed. */
function withinApart(
  day: StopCandidate[],
  c: StopCandidate,
  options: Pick<PartitionOptions, "maxApartKm" | "reservedDay">,
  dayIdx: number,
  seed: StopCandidate,
): boolean {
  const { maxApartKm } = options;
  if (maxApartKm === undefined) return true;
  return day.every(
    (d) =>
      (d !== seed && options.reservedDay?.(d) === dayIdx) ||
      haversineKm(d.lat, d.lng, c.lat, c.lng) <= maxApartKm,
  );
}
