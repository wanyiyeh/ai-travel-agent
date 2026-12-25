import { bookedEventLabel, bookedEventOn } from "@/lib/fixedEvents";
import { iataToCity } from "@/lib/iataCity";
import type { FixedEvent } from "@/lib/schemas";
import { MAX_TRIP_DAYS, MUST_SEE_PER_DAY } from "@/lib/inputLimits";
import type { MustSeePlace } from "@/lib/restructureItinerary";
import {
  MAX_TARGET_DAYS,
  computeCityDiff,
  computeStructuralDayIds,
  groupExistingDays,
  keepCap,
  minCityDays,
  relinkCities,
  syncKeepDaysForTarget,
  type CityEntryState,
  type RestructureDayLite,
} from "@/lib/restructureCities";

// A chat restructure proposal (the route after the change: city, days, new
// or not) turned into restructure/route.ts's request, with the wizard's own
// rules (src/lib/restructureCities.ts, ADR-0014): existing cities can be
// dropped or reordered, new cities can go anywhere, and each city keeps at
// least its transit, return and booked days. Which existing days stay is the
// wizard's default choice, unless the traveler named days to keep (#532):
// those stay first, and the default fills what room is left.
//
// One more rule keeps the route on the flights (#407): a route that starts at
// the outbound flight's arrival city, or ends at the return flight's
// departure city, still does. A new first city is fine: its arrival day
// starts from the airport. The day flying home closes the trip in whichever
// city is last, and counts toward it (#420).
//
// A trip can come back to a city: each stay is its own block
// (groupExistingDays), named by its first day when the name alone is
// ambiguous, and a new stay in a city the trip already has is a new city.
// Two stays in the same city can't sit next to each other: the next
// restructure would read them as one.

export interface ProposedCity {
  name: string;
  days: number;
  isNew: boolean;
  /** An existing stay's first day now; absent on cards from before #407. */
  firstDay?: number | null;
  /** Days of this stay to keep, by today's numbers; absent before #532. */
  keepDays?: number[] | null;
  /**
   * A new city's must-see places, as matched in the trip's place file
   * (ADR-0037); absent before PLAN-013.
   */
  mustSee?: MustSeePlace[] | null;
}

/** restructure/route.ts's request body. */
export interface RestructureRequest {
  cities: {
    name: string;
    isNew: boolean;
    targetDays: number;
    keepDayIds: string[];
    lockedAttractions: [];
    mustSee: MustSeePlace[];
  }[];
}

/** What applying will do to each city, for the confirmation step. */
export interface CityPreview {
  name: string;
  isNew: boolean;
  daysBefore: number;
  daysAfter: number;
  /** Day numbers whose contents go to the trash. */
  removedDayNumbers: number[];
  /** Days planned afresh on apply. */
  newDays: number;
  /** The whole city leaves the trip; its days are all in removedDayNumbers. */
  removed?: true;
  /** A new city's must-see places, by name (ADR-0037). */
  mustSee?: string[];
}

export type RestructurePlan =
  | {
      ok: true;
      request: RestructureRequest;
      preview: CityPreview[];
      /**
       * Days the rebuild carries over as they are, so a change plan's other
       * steps may edit them: kept, not a transit day (its ride may be
       * re-planned) and not the last day when a new city takes it over.
       */
      keptAsIsDayIds: string[];
      /** The route as planned: the proposed one, or reordered (#544). */
      cities: ProposedCity[];
      /** Why the route differs from the proposed one, for the reply. */
      note?: string;
    }
  | { ok: false; problem: string };

type Rec = Record<string, unknown>;

function dayLites(days: unknown, config: unknown): RestructureDayLite[] {
  const events = ((config as { preferences?: { fixedEvents?: unknown } } | null)
    ?.preferences?.fixedEvents ?? []) as FixedEvent[];
  return (Array.isArray(days) ? (days as Rec[]) : []).map((d, i) => {
    const booked = bookedEventOn(d, Array.isArray(events) ? events : []);
    return {
      id: String(d.id),
      day: typeof d.day === "number" ? d.day : i + 1,
      isTransitDay: d.isTransitDay === true,
      isLocked: d.isLocked === true,
      waypointCity:
        typeof d.waypointCity === "string" ? d.waypointCity : undefined,
      stopCount: Array.isArray(d.stops) ? d.stops.length : 0,
      ...(booked
        ? {
            bookedEventLabel: bookedEventLabel(booked),
            bookedEventDate: booked.date,
          }
        : {}),
    };
  });
}

function newCity(name: string): CityEntryState {
  return {
    key: crypto.randomUUID(),
    name,
    isNew: true,
    existingDayIds: [],
    structuralDayIds: new Set(),
    bookedDayIds: new Set(),
    keepDayIds: new Set(),
    touchedKeep: false,
    targetDays: 1,
    lockedAttractions: [],
    hasOutboundTransit: false,
    leadingTransit: false,
    outboundReplaced: false,
  };
}

/** The cities the flights land in and leave from, as the airport table names them. */
function flightCities(config: unknown): {
  arrival?: string;
  departure?: string;
} {
  const fi = (
    config as {
      flightInfo?: { arrivalCity?: unknown; returnDepartureCity?: unknown };
    } | null
  )?.flightInfo;
  const city = (code: unknown) =>
    typeof code === "string" && code ? iataToCity(code) : undefined;
  return {
    arrival: city(fi?.arrivalCity),
    departure: city(fi?.returnDepartureCity),
  };
}

const fail = (problem: string): RestructurePlan => ({ ok: false, problem });

/**
 * `city` keeping the days the traveler named: those first, then its booked
 * days, then the default's order for what room is left. Transit and return
 * days stay anyway, named or not. A problem when a day isn't this stay's,
 * or there's no room for them all at the city's new length.
 */
function keepNamedDays(
  city: CityEntryState,
  dayNumbers: number[],
  dayIdOf: Map<number, string>,
): CityEntryState | { problem: string } {
  const named: string[] = [];
  for (const n of [...new Set(dayNumbers)].sort((a, b) => a - b)) {
    const id = dayIdOf.get(n);
    if (!id || !city.existingDayIds.includes(id))
      return { problem: `第 ${n} 天不在「${city.name}」這一段` };
    if (!city.structuralDayIds.has(id)) named.push(id);
  }
  const sightseeing = city.existingDayIds.filter(
    (id) => !city.structuralDayIds.has(id),
  );
  const booked = sightseeing.filter(
    (id) => city.bookedDayIds.has(id) && !named.includes(id),
  );
  const cap = keepCap(city);
  if (named.length + booked.length > cap)
    return {
      problem: `「${city.name}」調整後只能保留 ${cap} 天原本的行程${booked.length ? `（含 ${booked.length} 天預訂的行程）` : ""}，指定的天太多`,
    };
  const rest = sightseeing.filter(
    (id) => !named.includes(id) && !booked.includes(id),
  );
  return {
    ...city,
    touchedKeep: true,
    keepDayIds: new Set([
      ...[...named, ...booked, ...rest].slice(0, cap),
      ...city.structuralDayIds,
    ]),
  };
}

/**
 * Why a city can't take these must-see places (ADR-0037), or null: only a
 * new city has them, on its sightseeing days (not the day arriving or the
 * day flying home), at most MUST_SEE_PER_DAY a day.
 */
function mustSeeProblem(
  city: CityEntryState,
  mustSee: MustSeePlace[],
): string | null {
  if (mustSee.length === 0) return null;
  if (!city.isNew)
    return `「${city.name}」已經在行程裡，只有新加入的城市可以先指定必去景點，改好後可以在那天加景點`;
  const sightseeing = city.targetDays - 1 - Number(city.returnHere ?? false);
  if (sightseeing <= 0)
    return `「${city.name}」只有移動日，沒有可以排必去景點的天`;
  const cap = sightseeing * MUST_SEE_PER_DAY;
  if (mustSee.length > cap)
    return `「${city.name}」的 ${sightseeing} 天最多排 ${cap} 個必去景點`;
  return null;
}

/** The route's cities with their transit days moved to fit it (relinkCities). */
function linkedRoute(
  route: ProposedCity[],
  blockOf: Map<ProposedCity, CityEntryState>,
): CityEntryState[] {
  return relinkCities(
    route.map((p) => (p.isNew ? newCity(p.name.trim()) : blockOf.get(p)!)),
  );
}

/**
 * Each city's days after the change, with the route's relinked cities. The
 * model counts an existing city's days as the trip shows them now, so its
 * number is a change on top of the relinked count; a new city's is its
 * count. New cities ahead of the first existing one give it an arrival day
 * the model doesn't count: the day leaving a city counts toward that city
 * in its numbers, so 京都 2 → 東京 3 on a 5-day 東京 trip came out 東京 4
 * and the trip a day longer (#544). That day comes off the existing city.
 */
function plannedDays(
  route: ProposedCity[],
  blockOf: Map<ProposedCity, CityEntryState>,
): { linked: CityEntryState[]; targets: number[] } {
  const linked = linkedRoute(route, blockOf);
  const firstExisting = route.findIndex((p) => !p.isNew);
  const targets = linked.map((city, i) =>
    city.isNew
      ? route[i].days
      : city.targetDays +
        (route[i].days - city.existingDayIds.length) -
        (i === firstExisting && i > 0 && city.leadingTransit ? 1 : 0),
  );
  return { linked, targets };
}

/**
 * The route with the new cities that come after the city the flight home
 * leaves from moved to just before it, when they are all that follows it
 * (#544, ADR-0038): on a 東京-only trip flying home from 東京 the model put
 * 京都 last. Null when nothing needs to move.
 */
function beforeDepartureCity(
  proposed: ProposedCity[],
  blockOf: Map<ProposedCity, CityEntryState>,
  lastCity: CityEntryState,
  departure: string | undefined,
): { cities: ProposedCity[]; names: string[] } | null {
  if (!departure || lastCity.name !== departure) return null;
  let k = proposed.length - 1;
  while (k >= 0 && proposed[k].isNew) k--;
  if (k < 0 || k === proposed.length - 1) return null;
  if (blockOf.get(proposed[k]) !== lastCity) return null;
  const trailing = proposed.slice(k + 1);
  return {
    cities: [...proposed.slice(0, k), ...trailing, proposed[k]],
    names: trailing.map((p) => p.name.trim()),
  };
}

export function planRestructure(
  days: unknown,
  config: unknown,
  requested: ProposedCity[],
): RestructurePlan {
  let proposed = requested;
  const lites = dayLites(days, config);
  const existing = groupExistingDays(lites, computeStructuralDayIds(lites));
  if (existing.some((c) => !c.name))
    return fail("這份行程沒有城市資訊，請改用「重新規劃行程」");
  if (proposed.length === 0) return fail("沒有收到修改後的城市");

  // Each existing entry's block: by a name only one block has, or else by
  // its first day. A lone block ignores firstDay, which the model sometimes
  // fills with the day the city starts on after the change (#429).
  const dayNumberOf = new Map(lites.map((d) => [d.id, d.day]));
  const dayIdOf = new Map(lites.map((d) => [d.day, d.id]));
  const blockOf = new Map<ProposedCity, CityEntryState>();
  for (const p of proposed.filter((c) => !c.isNew)) {
    const named = existing.filter((c) => c.name === p.name);
    if (named.length === 0) return fail(`行程裡沒有「${p.name}」`);
    const block =
      named.length === 1
        ? named[0]
        : p.firstDay
          ? named.find(
              (c) => dayNumberOf.get(c.existingDayIds[0]) === p.firstDay,
            )
          : undefined;
    if (!block) {
      return fail(
        p.firstDay
          ? `「${p.name}」沒有從第 ${p.firstDay} 天開始的那一段`
          : `「${p.name}」在行程裡有 ${named.length} 段，要說是從第幾天開始的那一段`,
      );
    }
    if ([...blockOf.values()].includes(block))
      return fail(`「${p.name}」的同一段只能列出一次`);
    blockOf.set(p, block);
  }
  if (proposed.some((p) => p.isNew && !p.name.trim()))
    return fail("新城市的名稱不能空白");
  const keptByNew = proposed.find((p) => p.isNew && p.keepDays?.length);
  if (keptByNew)
    return fail(`「${keptByNew.name}」是新加入的城市，沒有原本的天可以保留`);
  // New cities after the city the flight home leaves from go before it
  // (#544, ADR-0038), before the route is checked any further.
  const lastCity = existing[existing.length - 1];
  const flights = flightCities(config);
  const moved = beforeDepartureCity(
    proposed,
    blockOf,
    lastCity,
    flights.departure,
  );
  if (moved) {
    // The model gave each city its days in the finished trip, and their sum
    // is the trip's length (the flights are booked). Moved, the city the
    // flight home leaves from gains an arrival day from the moved city, so
    // it gives that back.
    const planned = plannedDays(moved.cities, blockOf).targets.reduce(
      (sum, n) => sum + n,
      0,
    );
    const wanted = requested.reduce((sum, p) => sum + p.days, 0);
    const departing = moved.cities[moved.cities.length - 1];
    const keptLength = {
      ...departing,
      days: departing.days + wanted - planned,
    };
    blockOf.set(keptLength, blockOf.get(departing)!);
    blockOf.delete(departing);
    proposed = [...moved.cities.slice(0, -1), keptLength];
  }
  const names = proposed.map((p) => p.name.trim());
  const twice = names.find((name, i) => i > 0 && names[i - 1] === name);
  if (twice) return fail(`「${twice}」不能連續排兩段，請合併成一段再調整天數`);
  const keptBlocks = [...blockOf.values()];
  const added = proposed.filter((p) => p.isNew);

  const dropped = existing.filter((c) => !keptBlocks.includes(c));
  const liteById = new Map(lites.map((d) => [d.id, d]));
  for (const city of dropped) {
    const booked = city.existingDayIds
      .map((id) => liteById.get(id))
      .find((d) => d?.bookedEventLabel);
    if (booked)
      return fail(
        `「${city.name}」第 ${booked.day} 天有固定行程（${booked.bookedEventLabel}），不能刪掉這個城市`,
      );
  }

  const first = proposed[0];
  if (
    flights.arrival &&
    existing[0].name === flights.arrival &&
    !first.isNew &&
    first.name !== flights.arrival
  ) {
    return fail(
      `去程降落在${flights.arrival}，第一個城市要是${flights.arrival}或新加入的城市`,
    );
  }
  const last = proposed[proposed.length - 1];
  if (
    flights.departure &&
    lastCity.name === flights.departure &&
    (last.isNew || last.name !== flights.departure)
  ) {
    return fail(
      `回程從${flights.departure}起飛，最後一個城市要是${flights.departure}`,
    );
  }

  const sameRoute =
    dropped.length === 0 && keptBlocks.every((c, i) => c === existing[i]);
  if (
    added.length === 0 &&
    sameRoute &&
    proposed.every((p) => p.days === blockOf.get(p)!.existingDayIds.length)
  ) {
    return fail("跟現在的行程一樣，沒有需要修改的地方");
  }

  // The model counts an existing city's days as the trip shows them now. A
  // new city next to it moves a transit day (relinkCities: the city before
  // gives up its outbound day, the one after gains an arrival day), so the
  // model's number is applied as a change on top of the relinked count, as
  // the wizard's stepper does. A new city's count includes its arrival day.
  // A reordered city takes its leaving day along; the route points it at the
  // city that now follows, gives the old last city one, and drops the one a
  // city that's now last no longer needs. The day flying home counts toward
  // the last city.
  const { linked, targets } = plannedDays(proposed, blockOf);
  const planned: CityEntryState[] = [];
  for (const [i, city] of linked.entries()) {
    const targetDays = targets[i];
    if (targetDays < minCityDays(city))
      return fail(`「${city.name}」的天數太少，至少要留下移動日和預訂的行程`);
    if (targetDays > MAX_TARGET_DAYS)
      return fail(`一個城市最多 ${MAX_TARGET_DAYS} 天`);
    const keepDays = proposed[i].keepDays;
    if (keepDays?.length) {
      const kept = keepNamedDays({ ...city, targetDays }, keepDays, dayIdOf);
      if ("problem" in kept) return fail(kept.problem);
      planned.push(kept);
    } else planned.push(syncKeepDaysForTarget({ ...city, targetDays }));
  }
  const total = planned.reduce((sum, c) => sum + c.targetDays, 0);
  if (total > MAX_TRIP_DAYS) return fail(`整趟行程最多 ${MAX_TRIP_DAYS} 天`);
  for (const [i, city] of planned.entries()) {
    const problem = mustSeeProblem(city, proposed[i].mustSee ?? []);
    if (problem) return fail(problem);
  }

  const preview = planned.map((city, i): CityPreview => {
    const diff = computeCityDiff(city);
    return {
      name: city.name,
      isNew: city.isNew,
      daysBefore: city.existingDayIds.length,
      // What the city ends up with, transit days and the day flying home
      // moved with their neighbours included.
      daysAfter: city.targetDays,
      removedDayNumbers: diff.removed.map((id) => dayNumberOf.get(id) ?? 0),
      // A new city's days are all new but the day flying home, when it's last.
      newDays: city.isNew
        ? city.targetDays - Number(city.returnHere ?? false)
        : diff.addedAiDays,
      ...(proposed[i].mustSee?.length
        ? { mustSee: proposed[i].mustSee!.map((p) => p.name) }
        : {}),
    };
  });
  const lastDayId = lites[lites.length - 1]?.id;
  const removedCities = dropped.map((city): CityPreview => ({
    name: city.name,
    isNew: false,
    daysBefore: city.existingDayIds.length,
    daysAfter: 0,
    // The day flying home stays, in the new last city.
    removedDayNumbers: city.existingDayIds
      .filter((id) => !(city.holdsReturnDay && id === lastDayId))
      .map((id) => dayNumberOf.get(id) ?? 0),
    newDays: 0,
    removed: true,
  }));

  // The day flying home is rebuilt when another city takes it over.
  const returnMoves = !planned[planned.length - 1].holdsReturnDay;
  const keptAsIs = planned
    .flatMap((c) => [...c.keepDayIds])
    .filter(
      (id) =>
        !liteById.get(id)?.isTransitDay && !(returnMoves && id === lastDayId),
    );

  return {
    ok: true,
    request: {
      cities: planned.map((c, i) => ({
        name: c.name,
        isNew: c.isNew,
        targetDays: c.targetDays,
        keepDayIds: c.existingDayIds.filter((id) => c.keepDayIds.has(id)),
        lockedAttractions: [],
        mustSee: proposed[i].mustSee ?? [],
      })),
    },
    preview: [...preview, ...removedCities],
    keptAsIsDayIds: keptAsIs,
    cities: proposed,
    ...(moved
      ? {
          note: `${moved.names.map((n) => `「${n}」`).join("、")}排在${flights.departure}前面：回程從${flights.departure}起飛`,
        }
      : {}),
  };
}
