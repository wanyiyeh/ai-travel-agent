import type {
  FixedEvent,
  PreferenceIntent,
  TripPreferences,
} from "@/lib/schemas";
import { osmFieldsOf } from "@/lib/placeStorage";
import type { BudgetLevel, PlaceCandidate } from "@/lib/fetchCityRestaurants";
import {
  DAY_APART_KM,
  generateThemedDayStops,
  dayStartFor,
  dayEndFor,
  type MealPreferences,
} from "@/lib/itineraryCityGen";
import { THEMES, isCoreOfTheme } from "@/lib/dayThemes";
import {
  dateOfTripDay,
  tripDayOfDate,
  type DayFixedEvents,
} from "@/lib/fixedEvents";
import { getClimate, isInSeason } from "@/lib/climate";
import {
  conditionsOf,
  weatherNote,
  type DayConditions,
} from "@/lib/dayConditions";
import {
  planDayEvents,
  restaurantNear,
  type PlannedDayEvents,
} from "@/lib/fixedEventVenues";
import { getCityCenter } from "@/lib/placesTextSearch";
import { AIRPORTS } from "@/lib/airports";
import { dayTripTravelFor, type DayTripTravel } from "@/lib/passengerRail";
import {
  findSuburbPlace,
  isInOtherCity,
  MAX_SUBURB_KM,
  activityGroupsFor,
  findNearbyActivities,
  isOfGroup,
  suburbDayIndex,
  suburbGroupsFor,
  suburbKindFor,
  suburbTripEvent,
  type ActivityGroup,
  type SuburbKind,
} from "@/lib/suburbTrips";
import {
  findSeasonalDay,
  hasHighlight,
  nightHighlightEvent,
  seasonalDayIndex,
} from "@/lib/seasonalHighlights";
import { cleanTitles, findFilmDay } from "@/lib/filmLocations";
import {
  classicTripEvents,
  findClassicDayTrip,
  sightsThatFit,
  travelMinutes,
} from "@/lib/classicDayTrips";
import {
  dayTripAround,
  findLandmarkDayTrip,
  findTownTopSights,
  landmarkTripEvents,
} from "@/lib/landmarkDayTrip";
import { isIslandCity, islandNamed } from "@/lib/islandGroups";
import { findIslandDayTrip, islandTripEvents } from "@/lib/islandDayTrips";
import {
  campsiteStay,
  findCampsite,
  findHotSpringSoak,
  findNightMarkets,
  hotSpringSoakEvent,
  isHotSpringStay,
  nightMarketDays,
  nightMarketDinner,
  nightMarketEvenings,
} from "@/lib/domesticInterests";
import {
  findNightDistrict,
  nightDistrictDayIndex,
  nightDistrictEvent,
  withEveningOut,
} from "@/lib/nightDistrictEvenings";
import type { PlaceSource } from "@/lib/placeSource";
import { requestPlaceSource } from "@/lib/requestSources";
import { isWholeDayPark, wholeDayParkEvents } from "@/lib/wholeDayParks";
import { isClosedForSeason, isInClosedArea } from "@/lib/enclosedAreas";
import { goesRoundBay } from "@/lib/seaCrossings";
import { withVisitReminders } from "@/lib/visitReminders";
import { haversineKm } from "@/lib/geo";
import { withoutMeals } from "@/lib/flightDayMeals";
import type { MealType } from "@/types/itinerary";
import { LANDMARK_MIN_KM } from "@/lib/osm/nearbyLandmarks";
import { isClosedOn } from "@/lib/osm/openingHours";
import { NIGHT_DISTRICT_TYPE } from "@/lib/osm/placeTypes";
import {
  assignWantedPlaces,
  type WantedLeftReason,
} from "@/lib/scheduler/assignWantedPlaces";
import { placeCandidatesToStopCandidates } from "@/lib/scheduler/placeCandidatesToStopCandidates";
import { estimateStopCapacity } from "@/lib/scheduler/stopCapacity";
import { MUST_SEE_PER_DAY } from "@/lib/inputLimits";
import {
  addMeals,
  withLunchNearSights,
  type LunchContext,
  type TripMeals,
} from "@/lib/lunchNearSights";

// A city's sightseeing days, with everything the form's preferences add to
// them: the day's theme, a day trip, the seasonal and film days, booked
// events, the weather, night markets, hot springs and camping. Shared by
// generation (assembleItineraryDays.ts) and 重新規劃 (restructure/route.ts),
// so a new preference only has to be added here (plan/restructure-wizard-ux.md).

// A daytime seasonal place further than this from the city center leaves no
// room for the sights downtown that day (no two stops are further apart), so an
// OSM stay's only whole day isn't spent there (#797): 邱園 is over 10 km out of
// 倫敦, 愛丁堡's 皇家植物園 under 2.
const FAR_SEASONAL_KM = DAY_APART_KM;

/** What a trip's cities share. Built once per trip with stayContextOf. */
export type StayContext = {
  preferences: TripPreferences | undefined;
  preferenceIntent: PreferenceIntent;
  budget: BudgetLevel | undefined;
  currency: string;
  model: string;
  /** Day 1's date: each day's date comes from it (seasons, weather, booked events). */
  departureDate: string;
  /** Booked events (固定行程) still to place, by the trip day they fall on. */
  eventsOn: (dayNumber: number) => FixedEvent[];
  /** Dinner near a show's venue follows the same budget and diet as other meals. */
  eventMealContext: {
    budget: BudgetLevel | undefined;
    dietaryRestrictions: string[] | undefined;
    currency: string;
    bookedOnly?: boolean;
  };
  /**
   * 留白 (ADR-0056): a new trip's days hold only the places the traveler wants
   * and their booked events, and the meals are left for them to pick.
   */
  leaveGaps: boolean;
  suburbGroups: ReturnType<typeof suburbGroupsFor>;
  /** The outdoor activities the traveler ticked. */
  activityGroups: readonly ActivityGroup[];
  /** Those the trip has none of yet. */
  activitiesLeft: Set<ActivityGroup>;
  selfDrive: boolean;
  /** How a day trip out of a city goes: by car, train or, where there are no trains, bus. */
  dayTripTravel: (cityName: string) => DayTripTravel;
  /** The route's other cities, which a day trip shouldn't land in. */
  otherCityCenters: (
    cityName: string,
    placeSource: PlaceSource,
  ) => Promise<{ lat: number; lng: number }[]>;
  /** Every city on the route — an island stayed on isn't a boat day out too. */
  routeCityNames: string[];
  /**
   * Taiwan's other towns (AIRPORTS' 國內 entries, at their centers), for the
   * outdoors day out: 台南's half day went to 高雄港16號碼頭, 高雄 not being on
   * the route. Not the classic towns — 九份 from 台北 is the point there.
   * Abroad the table lists too few cities to tell one from its surroundings.
   */
  townCentersBesides: (cityName: string) => { lat: number; lng: number }[];
  /** Day-trip places used anywhere on the trip. */
  usedSuburbIds: Set<string>;
  /**
   * Restaurants on the trip, so a lunch found by the sights is a new one
   * (ADR-0051). Callers add a city's picked meals before planning its days.
   */
  tripMeals: TripMeals;
  /** One night camping per trip. */
  campNightPlanned: boolean;
};

export function stayContextOf(input: {
  preferences: TripPreferences | undefined;
  preferenceIntent: PreferenceIntent;
  mealPreferences: MealPreferences;
  budget: BudgetLevel | undefined;
  currency: string;
  model: string;
  departureDate: string;
  returnDate: string;
  /** Every city on the route. */
  routeCityNames: string[];
  /** The trip's arrival and return airports, for a city with none of its own. */
  tripAirports?: string[];
  /** Booked events to place; 重新規劃 leaves out those already on a kept day. */
  fixedEvents?: FixedEvent[];
  /** A camping night already on the trip (a kept day). */
  campNightPlanned?: boolean;
  /** 留白 (ADR-0056): see StayContext. */
  leaveGaps?: boolean;
}): StayContext {
  const { preferences, preferenceIntent, departureDate, returnDate } = input;
  const fixedEvents = input.fixedEvents ?? preferences?.fixedEvents ?? [];
  const routeCityNames = [...new Set(input.routeCityNames)];
  const activityGroups = activityGroupsFor(
    preferenceIntent.interestBoost,
    Boolean(preferenceIntent.kids),
    Boolean(preferenceIntent.seniors),
  );
  return {
    preferences,
    preferenceIntent,
    budget: input.budget,
    currency: input.currency,
    model: input.model,
    departureDate,
    eventsOn: (dayNumber) =>
      fixedEvents.filter(
        (e) => tripDayOfDate(e.date, departureDate, returnDate) === dayNumber,
      ),
    eventMealContext: {
      budget: input.budget,
      dietaryRestrictions: input.mealPreferences.dietaryRestrictions,
      currency: input.currency,
      ...(input.leaveGaps ? { bookedOnly: true } : {}),
    },
    leaveGaps: input.leaveGaps ?? false,
    // Which kinds of suburb place, from the traveler's interests and drinks.
    suburbGroups: suburbGroupsFor(
      preferenceIntent.interestBoost,
      preferences?.drinks ?? [],
      Boolean(preferenceIntent.kids),
      Boolean(preferenceIntent.seniors),
    ),
    activityGroups,
    activitiesLeft: new Set(input.leaveGaps ? [] : activityGroups),
    selfDrive: Boolean(preferenceIntent.selfDrive),
    dayTripTravel: (cityName) =>
      dayTripTravelFor(
        cityName,
        input.tripAirports ?? [],
        Boolean(preferenceIntent.selfDrive),
      ),
    otherCityCenters: async (cityName, placeSource) => {
      const names = routeCityNames.filter((name) => name !== cityName);
      const centers = await Promise.all(
        names.map((name) => getCityCenter(name, placeSource).catch(() => null)),
      );
      return centers.filter((c): c is { lat: number; lng: number } =>
        Boolean(c),
      );
    },
    routeCityNames,
    townCentersBesides: (cityName) =>
      Object.values(AIRPORTS)
        .filter((a) => a.domestic && a.cityZh !== cityName)
        .map((a) => ({ lat: a.lat, lng: a.lng })),
    usedSuburbIds: new Set(),
    tripMeals: [],
    campNightPlanned: input.campNightPlanned ?? false,
  };
}

/** The activities still left that one of these places is. Free: only asks an OpenStreetMap source. */
async function activitiesAmong(
  ctx: StayContext,
  placeIds: Iterable<string>,
): Promise<Set<ActivityGroup>> {
  const found = new Set<ActivityGroup>();
  const placeSource = requestPlaceSource();
  if (ctx.activitiesLeft.size === 0 || placeSource?.name !== "osm")
    return found;
  for (const placeId of placeIds) {
    const types = [
      ...((await placeSource.lookup(placeId))?.types ?? []),
      ...(placeSource.categoryTypesOf?.(placeId) ?? []),
    ];
    for (const group of ctx.activitiesLeft)
      if (isOfGroup(types, group)) found.add(group);
  }
  return found;
}

/** Takes the activities these places of the trip already are off what is left to plan. */
export async function noteActivitiesDone(
  ctx: StayContext,
  placeIds: Iterable<string>,
): Promise<void> {
  for (const group of await activitiesAmong(ctx, placeIds))
    ctx.activitiesLeft.delete(group);
}

/** What finding a day's lunch by its sights needs to know of the trip. */
export function lunchContextOf(
  ctx: StayContext,
  date: string | undefined,
): LunchContext {
  return {
    budget: ctx.budget,
    currency: ctx.currency,
    dietaryRestrictions: ctx.eventMealContext.dietaryRestrictions,
    kids: ctx.preferenceIntent.kids,
    solo: ctx.preferenceIntent.solo,
    date,
  };
}

export type StayDaysInput = {
  cityName: string;
  /** How many sightseeing days to build. */
  count: number;
  /** The trip day number of the first of them (day 1 is the departure date). */
  firstDayNumber: number;
  /** Where the traveler sleeps; stops are planned around it. */
  accommodation: Record<string, unknown> | undefined;
  /** Each day's meals, already picked (generateMealsAndAccommodation) and added to the trip's tripMeals. */
  mealsByDay: Array<Record<string, unknown> | undefined>;
  /** Places already on the trip in this city — added to as days are planned. */
  usedPlaceIds: Set<string>;
  /** Where the theme rotation continues from: the trip's sightseeing days before these. */
  firstThemeIndex: number;
  /** Whole days the stay already has besides these: 重新規劃 keeps some. */
  otherWholeDays?: number;
  /** The trip's first day starts when the traveler arrives. */
  firstDayStartMinute?: number;
  /** The trip's first day: meals over before the traveler is in the city (#697). */
  firstDayMissedMeals?: ReadonlySet<MealType>;
  /** Blocks opening the first day: picking up the rental car, the 國內 way there. */
  firstDayFixed?: DayFixedEvents;
  /** Places the traveler named in chat for a new city (ADR-0037), planned as ordinary stops. */
  mustSee?: PlaceCandidate[];
  /**
   * Places the traveler wants to go to around this city (ADR-0056), planned
   * before anything the product adds; ones already on the trip are passed over.
   */
  wanted?: PlaceCandidate[];
};

/** Open on the date, as far as is known, and in season. */
const isOpenOnDate = async (
  place: PlaceCandidate,
  date: string,
  placeSource: PlaceSource,
): Promise<boolean> =>
  isClosedOn(place.openingHours, date) !== true &&
  !isClosedForSeason(
    place,
    date,
    placeSource.accessOf?.(place.placeId)?.closedMonths,
  ) &&
  (await isInSeason(place, date));

/** A day out of the city, its places as fixed events. */
type DayTrip = {
  dayIndex: number;
  kind: SuburbKind;
  name: string;
  events: DayFixedEvents;
  lunch?: Record<string, unknown>;
};

/**
 * Which day each must-see place goes on: in order, the first day from the
 * start that it's open on (by its OSM opening_hours) and that has fewer than
 * MUST_SEE_PER_DAY of them, skipping `skipDays` (a day out of the city).
 * A place closed on every free day is left out; so is one named twice.
 */
export function mustSeeByDay(
  mustSee: readonly PlaceCandidate[],
  datesByDay: readonly (string | undefined)[],
  skipDays: ReadonlySet<number> = new Set(),
): (PlaceCandidate[] | undefined)[] {
  const byDay = datesByDay.map(() => undefined as PlaceCandidate[] | undefined);
  const placed = new Set<string>();
  for (const place of mustSee) {
    if (placed.has(place.placeId)) continue;
    const dayIndex = datesByDay.findIndex(
      (date, i) =>
        !skipDays.has(i) &&
        (byDay[i]?.length ?? 0) < MUST_SEE_PER_DAY &&
        !(date !== undefined && isClosedOn(place.openingHours, date) === true),
    );
    if (dayIndex === -1) continue;
    byDay[dayIndex] = [...(byDay[dayIndex] ?? []), place];
    placed.add(place.placeId);
  }
  return byDay;
}

/**
 * The days, in order, without day numbers, and how many of them took a theme
 * (for the next city's rotation). Never throws for a missing or failed
 * lookup: each extra (day trip, seasonal day, night market…) is just left out.
 * With `wanted` places it does throw when the rule engine fails, rather than
 * plan days without them; `wantedLeft` is those that found no day, and why.
 */
export async function buildStayDays(
  input: StayDaysInput,
  ctx: StayContext,
): Promise<{
  days: Array<Record<string, unknown>>;
  themedDays: number;
  wantedLeft: Map<string, WantedLeftReason>;
}> {
  const {
    cityName,
    count,
    firstDayNumber,
    accommodation,
    mealsByDay,
    usedPlaceIds,
  } = input;
  const { preferences, preferenceIntent, model, eventMealContext, leaveGaps } =
    ctx;
  const wantedLeft = new Map<string, WantedLeftReason>();
  const wanted = (input.wanted ?? []).filter(
    (p) => !usedPlaceIds.has(p.placeId) && !ctx.usedSuburbIds.has(p.placeId),
  );
  if (count <= 0) {
    for (const p of wanted) wantedLeft.set(p.placeId, "no_room");
    return { days: [], themedDays: 0, wantedLeft };
  }
  const lodging = locationOf(accommodation);
  const wants = (tag: string) =>
    !leaveGaps && Boolean(preferences?.interests?.includes(tag as never));
  const eventStops = (planned: PlannedDayEvents) =>
    planned.fixed.flatMap((e) => (e.stop ? [e.stop] : []));

  const sightseeingEvents = await Promise.all(
    Array.from({ length: count }, (_, i) =>
      planDayEvents(
        ctx.eventsOn(firstDayNumber + i),
        cityName,
        lodging,
        eventMealContext,
      ),
    ),
  );
  if (input.firstDayFixed?.length)
    sightseeingEvents[0].fixed.unshift(...input.firstDayFixed);

  // 想去的地方 (ADR-0056): each on its day before the product adds anything.
  const wantedByDay: PlaceCandidate[][] = sightseeingEvents.map(() => []);
  // In town and estimated not to fit; the scheduler sees for sure.
  let wantedSpare: ReadonlySet<string> = new Set();
  const dayTrips = new Map<number, DayTrip>();
  const booked = new Set(
    sightseeingEvents.flatMap(eventStops).map((s) => s.placeId),
  );
  const toPlace = wanted.filter((p) => !booked.has(p.placeId));
  // An evening-only one is this stay's evening out, below, never a day's stop.
  const isNight = (p: PlaceCandidate) =>
    p.types?.includes(NIGHT_DISTRICT_TYPE) === true;
  const wantedNights = toPlace.filter(isNight);
  if (toPlace.length > 0) {
    const plan = await planWantedDays(
      toPlace.filter((p) => !isNight(p)),
      input,
      ctx,
      sightseeingEvents.map((e) => e.fixed),
    );
    for (const [placeId, reason] of plan.left) wantedLeft.set(placeId, reason);
    wantedSpare = plan.spare;
    plan.inTownByDay.forEach((places, i) => wantedByDay[i].push(...places));
    for (const trip of plan.trips) {
      dayTrips.set(trip.dayIndex, trip);
      sightseeingEvents[trip.dayIndex].fixed.push(...trip.events);
    }
    // Off limits to what the product adds; the scheduler gets them back below.
    for (const p of toPlace) usedPlaceIds.add(p.placeId);
  }
  // A day with a wanted place is as taken as one with a fixed event.
  const eventCounts = () =>
    sightseeingEvents.map((e, i) => e.fixed.length + wantedByDay[i].length);

  // 郊區: a day out of the city when the stay has room (suburbTrips.ts) —
  // on a day without fixed events, never a city's first.
  const planSuburbTrip = async (
    eventCounts: number[],
  ): Promise<DayTrip | undefined> => {
    const kind: SuburbKind | undefined = suburbKindFor(count);
    const dayIndex = suburbDayIndex(eventCounts);
    const placeSource = requestPlaceSource();
    if (!kind || dayIndex === undefined || !placeSource) return undefined;
    const center = await getCityCenter(cityName, placeSource).catch(() => null);
    if (!center) return undefined;
    const tripDate = dateOfTripDay(
      ctx.departureDate,
      firstDayNumber + dayIndex,
    );
    const dayStart = dayStartFor(preferenceIntent);
    // On an island the day out is a boat to a neighbouring one (islandDayTrips.ts);
    // the mainland suburb search found 台東 from 綠島 and an island's own hill as 「郊區」.
    if (isIslandCity(cityName)) {
      const boat = await findIslandDayTrip(
        cityName,
        placeSource,
        kind,
        new Set([...usedPlaceIds, ...ctx.usedSuburbIds]),
        ctx.routeCityNames,
      );
      if (!boat) return undefined;
      const homeIsland = islandNamed(cityName)?.name ?? cityName;
      const events = islandTripEvents(
        boat,
        homeIsland,
        kind,
        dayStart,
        dayEndFor(preferenceIntent),
      );
      for (const stop of events.flatMap((e) => (e.stop ? [e.stop] : []))) {
        ctx.usedSuburbIds.add(String(stop.placeId));
        usedPlaceIds.add(String(stop.placeId));
      }
      const first = boat.sights[0];
      const lunch = await dayTripLunch(
        {
          placeId: first.placeId,
          name: first.name,
          lat: first.lat,
          lng: first.lng,
        },
        eventMealContext,
        boat.island.name,
        `在${boat.island.name}吃午餐`,
      );
      return { dayIndex, kind, name: boat.island.name, events, lunch };
    }
    // A sight the product picks itself for the day out.
    const openThatDay = async (place: PlaceCandidate) =>
      !isInOtherCity(
        place,
        await ctx.otherCityCenters(cityName, placeSource),
      ) && (await isOpenOnDate(place, tripDate, placeSource));
    // An OSM trip's whole day goes to a top sight just out of the city first
    // (巴拿山 from 峴港, ADR-0055); the source finds none for any other trip.
    if (kind === "day") {
      const findNearby = () =>
        findLandmarkDayTrip(
          center,
          placeSource,
          new Set([...usedPlaceIds, ...ctx.usedSuburbIds]),
          DAY_APART_KM,
          openThatDay,
        ).catch(() => undefined);
      let nearby = await findNearby();
      // 重新規劃 builds its cities at the same time, and two can share a
      // landmark (上高地 from 高山 and 松本): look again when another city
      // took one of these during the search.
      while (nearby?.sights.some((s) => ctx.usedSuburbIds.has(s.placeId)))
        nearby = await findNearby();
      if (nearby) {
        const events = landmarkTripEvents(
          nearby,
          cityName,
          dayStart,
          dayEndFor(preferenceIntent),
          ctx.dayTripTravel(cityName),
        );
        for (const stop of events.flatMap((e) => (e.stop ? [e.stop] : []))) {
          ctx.usedSuburbIds.add(String(stop.placeId));
          usedPlaceIds.add(String(stop.placeId));
        }
        const [{ placeId, name, lat, lng }] = nearby.sights;
        const lunch = await dayTripLunch(
          { placeId, name, lat, lng },
          eventMealContext,
          name,
          `在${name}附近吃午餐`,
        );
        return { dayIndex, kind, name, events, lunch };
      }
    }
    // Then to a classic town (鎌倉, 箱根, 日光 from 東京,
    // classicDayTrips.ts); the nearby outdoors when none is found.
    if (kind === "day") {
      const unavailable = new Set([...usedPlaceIds, ...ctx.usedSuburbIds]);
      const classic = await findClassicDayTrip(
        cityName,
        center,
        placeSource,
        preferenceIntent.interestBoost,
        model,
        unavailable,
        async (town) =>
          !isInOtherCity(
            town,
            await ctx.otherCityCenters(cityName, placeSource),
          ),
        (place) => isInSeason(place, tripDate),
        (town) =>
          findTownTopSights(
            town,
            placeSource,
            unavailable,
            DAY_APART_KM,
            openThatDay,
          ).catch(() => undefined),
      );
      if (classic) {
        const events = classicTripEvents(
          classic,
          cityName,
          dayStart,
          dayEndFor(preferenceIntent),
          ctx.dayTripTravel(cityName),
        );
        for (const stop of events.flatMap((e) => (e.stop ? [e.stop] : []))) {
          ctx.usedSuburbIds.add(String(stop.placeId));
          usedPlaceIds.add(String(stop.placeId));
        }
        // Not always the first listed: a theme park can take its place.
        const first =
          classic.sights.find((s) => s.placeId === events[0].stop?.placeId) ??
          classic.sights[0];
        const lunch = await dayTripLunch(
          {
            placeId: first.placeId,
            name: first.name,
            lat: first.lat,
            lng: first.lng,
          },
          eventMealContext,
          classic.town,
          `在${classic.town}吃午餐`,
        );
        return { dayIndex, kind, name: classic.town, events, lunch };
      }
    }
    const found = await findSuburbPlace(
      center,
      placeSource,
      ctx.suburbGroups,
      MAX_SUBURB_KM,
      new Set([...usedPlaceIds, ...ctx.usedSuburbIds]),
      async (place) => {
        // Nothing for a Google place, whose day trips stay as they were.
        const access = placeSource.accessOf?.(place.placeId);
        return (
          !isInOtherCity(place, [
            ...(await ctx.otherCityCenters(cityName, placeSource)),
            ...ctx.townCentersBesides(cityName),
          ]) &&
          !(
            access &&
            (isClosedForSeason(place, tripDate, access.closedMonths) ||
              isClosedOn(place.openingHours, tripDate) === true)
          ) &&
          (await isInSeason(place, tripDate))
        );
      },
      ctx.activityGroups,
    );
    if (!found) return undefined;
    ctx.usedSuburbIds.add(found.place.placeId);
    usedPlaceIds.add(found.place.placeId);
    const event = suburbTripEvent(
      found.place,
      found.group,
      kind,
      dayStart,
      dayEndFor(preferenceIntent),
      ctx.dayTripTravel(cityName),
    );
    // A day out eats lunch out there, not back downtown.
    const lunch =
      kind === "day"
        ? await dayTripLunch(
            {
              placeId: found.place.placeId,
              name: found.place.name,
              lat: found.place.lat,
              lng: found.place.lng,
            },
            eventMealContext,
            found.place.name,
            `在${found.place.name}附近吃午餐`,
          )
        : undefined;
    return { dayIndex, kind, name: found.place.name, events: [event], lunch };
  };
  // One the traveler chose already is the stay's day out.
  const suburbTrip =
    leaveGaps || dayTrips.size > 0
      ? undefined
      : await planSuburbTrip(eventCounts());
  if (suburbTrip) {
    dayTrips.set(suburbTrip.dayIndex, suburbTrip);
    sightseeingEvents[suburbTrip.dayIndex].fixed.push(...suburbTrip.events);
  }

  // A day left for the city's own sights if the seasonal day is `dayIndex`: not
  // the trip's arrival day or a day trip. The days leaving for the next city or
  // flying home are never among these.
  const hasWholeDayBesides = (dayIndex: number): boolean =>
    (input.otherWholeDays ?? 0) > 0 ||
    sightseeingEvents.some(
      (_, i) =>
        i !== dayIndex &&
        firstDayNumber + i > 1 &&
        dayTrips.get(i)?.kind !== "day",
    );

  // 季節限定: a day around what the city is known for this month
  // (seasonalHighlights.ts), unless the traveler turned it off.
  const planSeasonalDay = async (eventCounts: number[]) => {
    if (leaveGaps || preferences?.seasonalHighlights === false)
      return undefined;
    const dayIndex = seasonalDayIndex(eventCounts, [...dayTrips.keys()]);
    const placeSource = requestPlaceSource();
    if (dayIndex === undefined || !placeSource) return undefined;
    const center = await getCityCenter(cityName, placeSource).catch(() => null);
    if (!center) return undefined;
    const tripDate = dateOfTripDay(
      ctx.departureDate,
      firstDayNumber + dayIndex,
    );
    const day = await findSeasonalDay(
      cityName,
      center,
      placeSource,
      tripDate,
      model,
      usedPlaceIds,
    );
    if (!day) return undefined;
    // Google's seasonal days stay as they were.
    if (placeSource.name !== "osm" || hasWholeDayBesides(dayIndex))
      return { dayIndex, ...day };
    // An evening's illumination takes nothing from the day.
    const highlights = day.highlights.filter(
      ({ night, place }) =>
        night ||
        haversineKm(center.lat, center.lng, place.lat, place.lng) <=
          FAR_SEASONAL_KM,
    );
    return highlights.length > 0 ? { dayIndex, ...day, highlights } : undefined;
  };
  const seasonalDay = await planSeasonalDay(eventCounts());
  // Illuminations get the evening; the rest go to the scheduler for that day only.
  const seasonalByDay = sightseeingEvents.map(
    () => undefined as PlaceCandidate[] | undefined,
  );
  const seasonalNotes = new Map<string, string>();
  if (seasonalDay) {
    for (const h of seasonalDay.highlights) {
      if (h.night)
        sightseeingEvents[seasonalDay.dayIndex].fixed.push(
          nightHighlightEvent(h),
        );
      else seasonalNotes.set(h.place.placeId, h.note);
    }
    seasonalByDay[seasonalDay.dayIndex] = seasonalDay.highlights
      .filter((h) => !h.night)
      .map((h) => h.place);
  }

  // 影劇追星: a day at filming locations (filmLocations.ts), kept for that
  // day like the seasonal highlights, each with a cautious 「據說」 note.
  const planFilmDay = async (eventCounts: number[]) => {
    if (!wants("film")) return undefined;
    const dayIndex = seasonalDayIndex(eventCounts, [
      ...dayTrips.keys(),
      seasonalDay?.dayIndex,
    ]);
    const placeSource = requestPlaceSource();
    if (dayIndex === undefined || !placeSource) return undefined;
    const center = await getCityCenter(cityName, placeSource).catch(() => null);
    if (!center) return undefined;
    // Not a place the seasonal day already keeps (新宿御苑 was both).
    const seasonalIds = (seasonalDay?.highlights ?? []).map(
      (h) => h.place.placeId,
    );
    const day = await findFilmDay(
      cityName,
      center,
      placeSource,
      cleanTitles(preferences?.filmTitles),
      model,
      new Set([...usedPlaceIds, ...seasonalIds]),
    );
    return day ? { dayIndex, ...day } : undefined;
  };
  const filmDay = await planFilmDay(eventCounts());
  if (filmDay) {
    for (const l of filmDay.locations)
      seasonalNotes.set(l.place.placeId, l.note);
    seasonalByDay[filmDay.dayIndex] = filmDay.locations.map((l) => l.place);
  }

  // 夜市: dinner at a night market on one evening (two from three nights).
  const nightMarketByDay = new Map<number, Record<string, unknown>>();
  // 溫泉 without a hot-spring stay: an early-evening soak, on an evening without a night market.
  // 露營: one night at a campsite instead of the city's lodging.
  let campNight:
    { dayIndex: number; stay: Record<string, unknown> } | undefined;
  const placeSourceForInterests = requestPlaceSource();
  const interestCenter =
    placeSourceForInterests &&
    (wants("night_market") || wants("hot_spring") || wants("camping"))
      ? await getCityCenter(cityName, placeSourceForInterests).catch(() => null)
      : null;
  if (interestCenter && placeSourceForInterests) {
    if (wants("night_market")) {
      const markets = await findNightMarkets(
        interestCenter,
        placeSourceForInterests,
        nightMarketDays(count).length,
        usedPlaceIds,
      );
      const dates = Array.from({ length: count }, (_, i) =>
        dateOfTripDay(ctx.departureDate, firstDayNumber + i),
      );
      for (const [day, market] of nightMarketEvenings(markets, dates)) {
        nightMarketByDay.set(day, nightMarketDinner(market));
        usedPlaceIds.add(market.placeId);
      }
    }
    if (wants("hot_spring") && !isHotSpringStay(accommodation?.name)) {
      const soak = await findHotSpringSoak(
        interestCenter,
        placeSourceForInterests,
        usedPlaceIds,
      );
      const free = Array.from({ length: count }, (_, i) => count - 1 - i).find(
        (i) => !nightMarketByDay.has(i) && !dayTrips.has(i),
      );
      if (soak && free !== undefined) {
        sightseeingEvents[free].fixed.push(hotSpringSoakEvent(soak));
        usedPlaceIds.add(soak.placeId);
      }
    }
    // Only by car: campsites are up in the hills. Claimed before the search,
    // as 重新規劃 builds its cities at the same time.
    if (
      wants("camping") &&
      preferenceIntent.selfDrive &&
      !ctx.campNightPlanned &&
      count >= 2
    ) {
      ctx.campNightPlanned = true;
      const site = await findCampsite(
        interestCenter,
        placeSourceForInterests,
        cityName,
      );
      if (site)
        campNight = { dayIndex: count - 2, stay: campsiteStay(site, cityName) };
      else ctx.campNightPlanned = false;
    }
  }
  // 夜間街區 (ADR-0035): a district or alley alive at night (新宿ゴールデン街)
  // gets one evening after dinner, on a day whose evening is free; never with
  // children or seniors along, and never moved into the day instead.
  const nightDistrict = await (async () => {
    const [chosen] = wantedNights;
    if (
      !chosen &&
      (leaveGaps || preferenceIntent.kids || preferenceIntent.seniors)
    )
      return undefined;
    const placeSource = requestPlaceSource();
    if (placeSource?.name !== "osm") return undefined;
    const center = await getCityCenter(cityName, placeSource).catch(() => null);
    if (!center) return undefined;
    const place =
      chosen ??
      (await findNightDistrict(
        center,
        placeSource,
        usedPlaceIds,
        nightMarketByDay.size > 0,
      ).catch(() => undefined));
    if (!place) return undefined;
    const dayIndex = nightDistrictDayIndex(
      sightseeingEvents.map((e) => e.fixed),
      dayEndFor(preferenceIntent),
      new Set([
        ...nightMarketByDay.keys(),
        ...(campNight ? [campNight.dayIndex] : []),
      ]),
    );
    if (dayIndex === undefined) return undefined;
    sightseeingEvents[dayIndex].fixed.push(nightDistrictEvent(place));
    return { dayIndex, placeId: place.placeId };
  })();
  // One evening out a stay (ADR-0035).
  for (const p of wantedNights) {
    if (p.placeId === nightDistrict?.placeId) continue;
    wantedLeft.set(p.placeId, "no_room");
    usedPlaceIds.delete(p.placeId);
  }

  // A concert at 東京巨蛋 shouldn't also turn up as a sightseeing stop there.
  for (const stop of sightseeingEvents.flatMap(eventStops)) {
    if (typeof stop.placeId === "string") usedPlaceIds.add(stop.placeId);
  }

  // 日落和天氣 (dayConditions.ts): each day's sunset, and whether the month
  // is hot or rainy, from last year's weather at the city center (cached per month).
  const conditionsByDay = await (async () => {
    const placeSource = requestPlaceSource();
    const center = placeSource
      ? await getCityCenter(cityName, placeSource).catch(() => null)
      : null;
    return Promise.all(
      Array.from({ length: count }, async (_, i) => {
        if (!center) return undefined;
        const tripDate = dateOfTripDay(ctx.departureDate, firstDayNumber + i);
        return conditionsOf(
          await getClimate(center.lat, center.lng, tripDate),
          tripDate,
        );
      }),
    );
  })();

  const datesByDay = Array.from({ length: count }, (_, i) =>
    ctx.departureDate
      ? dateOfTripDay(ctx.departureDate, firstDayNumber + i)
      : undefined,
  );
  // Never on the day out of the city: the traveler wants to see it here.
  const mustSee = input.mustSee?.length
    ? mustSeeByDay(
        input.mustSee.filter((p) => !usedPlaceIds.has(p.placeId)),
        datesByDay,
        new Set(dayTrips.keys()),
      )
    : [];

  // ADR-0079 (#766): an outdoor activity the traveler ticked and no day out
  // went to, as a stop near the city. Day trips take a longer stay and only
  // go further out, so a night by the sea had no beach.
  const planNearbyActivities = async () => {
    const planned = new Map<ActivityGroup, string>();
    const placeSource = requestPlaceSource();
    if (ctx.activitiesLeft.size === 0 || placeSource?.name !== "osm")
      return planned;
    const center = await getCityCenter(cityName, placeSource).catch(() => null);
    if (!center) return planned;
    const already = await activitiesAmong(ctx, [
      ...usedPlaceIds,
      ...(input.mustSee ?? []).map((p) => p.placeId),
    ]);
    const others = await ctx.otherCityCenters(cityName, placeSource);
    const kmTo = (c: { lat: number; lng: number }, p: PlaceCandidate) =>
      haversineKm(c.lat, c.lng, p.lat, p.lng);
    // The emptiest day first; the day of arrival and one about something else last.
    const taken = eventCounts();
    const lateness = (i: number) =>
      taken[i] +
      (mustSee[i]?.length ?? 0) +
      (ownTitleDays.has(i) ? count : 0) +
      (i === 0 && input.firstDayStartMinute !== undefined ? count : 0);
    const freeDays = datesByDay
      .map((_, i) => i)
      .filter((i) => !dayTrips.has(i))
      .sort((a, b) => lateness(a) - lateness(b));
    const findOne = async (group: ActivityGroup) => {
      for (const place of await findNearbyActivities(
        center,
        placeSource,
        group,
      )) {
        if (usedPlaceIds.has(place.placeId)) continue;
        if (others.some((c) => kmTo(c, place) < kmTo(center, place))) continue;
        for (const dayIndex of freeDays) {
          const date = datesByDay[dayIndex];
          if (date && (await isOpenOnDate(place, date, placeSource)))
            return { place, dayIndex };
        }
      }
      return undefined;
    };
    for (const group of [...ctx.activitiesLeft]) {
      if (already.has(group)) continue;
      const found = await findOne(group);
      // 重新規劃 builds its cities at the same time: another may have one by now.
      if (!found || !ctx.activitiesLeft.delete(group)) continue;
      const { place, dayIndex } = found;
      mustSee[dayIndex] = [...(mustSee[dayIndex] ?? []), place];
      planned.set(group, place.placeId);
    }
    return planned;
  };

  // A day trip, seasonal or film day is titled by it, so the theme rotation skips it.
  const ownTitleDays = new Set(
    [...dayTrips.keys(), seasonalDay?.dayIndex, filmDay?.dayIndex].filter(
      (i): i is number => i !== undefined,
    ),
  );
  const nearbyActivities = await planNearbyActivities();
  const inTown = wantedByDay.flat();
  const spare = toPlace.filter((p) => wantedSpare.has(p.placeId));
  for (const p of toPlace)
    if (inTown.includes(p) || wantedLeft.has(p.placeId))
      usedPlaceIds.delete(p.placeId);
  const {
    stopsByDay,
    themeByDay,
    coreIdsByDay = [],
  } = await generateThemedDayStops(
    cityName,
    count,
    ctx.currency,
    Array.from(usedPlaceIds),
    ctx.budget,
    preferenceIntent,
    input.firstDayStartMinute,
    lodging,
    input.firstThemeIndex,
    sightseeingEvents.map((e) => e.fixed),
    seasonalByDay,
    conditionsByDay,
    ownTitleDays,
    datesByDay,
    mustSee,
    ...(leaveGaps || inTown.length > 0 || spare.length > 0
      ? [{ byDay: wantedByDay, spare, only: leaveGaps }]
      : []),
  );
  for (const dayStops of stopsByDay) {
    for (const stop of dayStops) {
      if (typeof stop.placeId === "string") usedPlaceIds.add(stop.placeId);
    }
  }
  // One the day had no time for is left to the next city.
  for (const [group, placeId] of nearbyActivities)
    if (!usedPlaceIds.has(placeId)) ctx.activitiesLeft.add(group);
  await noteActivitiesDone(ctx, usedPlaceIds);
  for (const p of [...inTown, ...spare])
    if (usedPlaceIds.has(p.placeId)) wantedLeft.delete(p.placeId);
    else wantedLeft.set(p.placeId, "no_room");

  // Lunch by the day's sights, not back by the lodging (ADR-0051). One day at
  // a time, so two days don't get the same restaurant.
  addMeals(
    ctx.tripMeals,
    sightseeingEvents.map((e) => e.meals),
  );
  const missedMeals = (i: number): ReadonlySet<MealType> =>
    (i === 0 ? input.firstDayMissedMeals : undefined) ?? new Set();
  const lunchOutByDay: unknown[] = [];
  for (const [i, stops] of stopsByDay.entries()) {
    const planned = { ...(mealsByDay[i] ?? {}), ...sightseeingEvents[i].meals };
    const settled = sightseeingEvents[i].meals.lunch ?? dayTrips.get(i)?.lunch;
    lunchOutByDay.push(
      settled || leaveGaps || missedMeals(i).has("lunch")
        ? planned.lunch
        : (
            await withLunchNearSights(
              stops,
              planned,
              lunchContextOf(ctx, datesByDay[i]),
              ctx.tripMeals,
            )
          ).lunch,
    );
  }

  const reminderSource = requestPlaceSource();
  const askedIds = new Set(
    [...wanted, ...(input.mustSee ?? [])].map((p) => p.placeId),
  );
  const tripIds = new Set([
    ...nearbyActivities.values(),
    ...[...dayTrips.values()].flatMap((trip) =>
      trip.events.flatMap((e) => (e.stop ? [String(e.stop.placeId)] : [])),
    ),
  ]);
  const days = stopsByDay.map((plannedStops, i) => {
    const stops = withVisitReminders(
      plannedStops,
      reminderSource,
      askedIds,
      tripIds,
    );
    const dayTheme = themeByDay[i];
    const trip = dayTrips.get(i);
    // Only with a highlight on it: the scheduler can have had no time for any (#780).
    const seasonal =
      seasonalDay?.dayIndex === i && hasHighlight(seasonalDay, stops)
        ? seasonalDay
        : undefined;
    const film = filmDay?.dayIndex === i ? filmDay : undefined;
    const note = weatherNote(conditionsByDay[i]);
    const plannedMeals: Record<string, unknown> = {
      ...(mealsByDay[i] ?? {}),
      ...(lunchOutByDay[i] ? { lunch: lunchOutByDay[i] } : {}),
      ...sightseeingEvents[i].meals,
      ...(trip?.lunch ? { lunch: trip.lunch } : {}),
      // 市場美食: lunch is had walking round the day's market.
      ...(dayTheme === "food" &&
      !trip &&
      !seasonal &&
      !film &&
      marketOf(stops, coreIdsByDay[i])
        ? { lunch: marketLunch(marketOf(stops, coreIdsByDay[i])!) }
        : {}),
      ...(nightMarketByDay.has(i) ? { dinner: nightMarketByDay.get(i) } : {}),
    };
    // Booked meals stay whatever the time.
    const dayMeals =
      missedMeals(i).size > 0
        ? {
            ...withoutMeals(plannedMeals, missedMeals(i)),
            ...sightseeingEvents[i].meals,
          }
        : plannedMeals;
    const { meals, mealPositions } =
      nightDistrict?.dayIndex === i
        ? withEveningOut(stops, dayMeals, nightDistrict.placeId)
        : { meals: dayMeals, mealPositions: undefined };
    return {
      id: crypto.randomUUID(),
      theme: trip
        ? `${cityName} ${trip.kind === "day" ? "一日遊" : "半日遊"}：${trip.name}`
        : seasonal
          ? `${cityName} 季節限定：${seasonal.label}`
          : film
            ? `${cityName} 影劇朝聖：${film.label}`
            : `${cityName} ${dayTheme ? THEMES[dayTheme].label : "探索"}`,
      waypointCity: cityName,
      stops: seasonal || film ? withSeasonalNotes(stops, seasonalNotes) : stops,
      accommodation: campNight?.dayIndex === i ? campNight.stay : accommodation,
      meals,
      ...(mealPositions ? { mealPositions } : {}),
      // A whole day out stays as planned when the trip is restructured.
      ...(trip?.kind === "day" ? { isLocked: true } : {}),
      ...(note ? { weatherNote: note } : {}),
      // Places people often visit on a tour (tourLinks.ts): the day trip's town, the seasonal theme.
      ...(trip
        ? { tourKeyword: trip.name }
        : seasonal
          ? { tourKeyword: `${cityName} ${seasonal.label}` }
          : {}),
    };
  });
  return { days, themedDays: count - ownTitleDays.size, wantedLeft };
}

/**
 * Which of the stay's days each wanted place is on (assignWantedPlaces): in
 * town for the scheduler, out of town as a day trip of its own, with a sight
 * or two around it as on the product's (ADR-0055); a theme park takes a day by
 * itself, in town too (wholeDayParks.ts). Booked events come first.
 */
async function planWantedDays(
  places: PlaceCandidate[],
  { cityName, count, firstDayNumber, firstDayStartMinute }: StayDaysInput,
  ctx: StayContext,
  fixedByDay: readonly DayFixedEvents[],
): Promise<{
  inTownByDay: PlaceCandidate[][];
  trips: DayTrip[];
  left: Map<string, WantedLeftReason>;
  /** Of those left, the ones in town without room. */
  spare: Set<string>;
}> {
  const { preferenceIntent } = ctx;
  const placeSource = requestPlaceSource();
  const center =
    placeSource &&
    (await getCityCenter(cityName, placeSource).catch(() => null));
  if (!placeSource || !center)
    return {
      inTownByDay: fixedByDay.map(() => []),
      trips: [],
      left: new Map(places.map((p) => [p.placeId, "no_room"])),
      spare: new Set(),
    };

  const dayStart = dayStartFor(preferenceIntent);
  const dayEnd = dayEndFor(preferenceIntent);
  const dates = Array.from({ length: count }, (_, i) =>
    dateOfTripDay(ctx.departureDate, firstDayNumber + i),
  );
  const candidateTypes = placeCandidatesToStopCandidates(places).candidates.map(
    (c) => c.type,
  );
  const kmOut = (p: PlaceCandidate) =>
    haversineKm(center.lat, center.lng, p.lat, p.lng);
  // Round a bay the distance says little about the way there (ADR-0076).
  const isDetour = (p: PlaceCandidate) =>
    placeSource.name === "osm" && goesRoundBay(center, p);
  // By the longest way, so no day out is given more than it has time for.
  const longestRide = Math.max(
    0,
    ...places.map((p) => travelMinutes(kmOut(p), isDetour(p))),
  );
  const outingCapacity = Math.max(
    1,
    sightsThatFit(longestRide, dayEnd - dayStart),
  );
  const stayDays = dates.map((date, i) => {
    const start = i === 0 ? (firstDayStartMinute ?? dayStart) : dayStart;
    return {
      date,
      capacity: estimateStopCapacity({
        pace: preferenceIntent.pace ?? "moderate",
        dayStartMinute: start,
        dayEndMinute: dayEnd,
        candidateTypes,
        fixedBlocks: fixedByDay[i].map((e) => e.block),
      }),
      // A whole day, so not the day the traveler arrives nor one with a booking.
      outingCapacity:
        start <= dayStart && fixedByDay[i].length === 0 ? outingCapacity : 0,
    };
  });
  const assign = (wholeDay: ReadonlySet<PlaceCandidate>) =>
    assignWantedPlaces(places, stayDays, {
      center,
      outskirtsKm: LANDMARK_MIN_KM,
      apartKm: DAY_APART_KM,
      wholeDay,
    });
  const parks = new Set<PlaceCandidate>();
  for (const p of places)
    if (await isWholeDayPark(p, placeSource).catch(() => false)) parks.add(p);
  let assigned = assign(parks);
  // Without a whole day for it, a park in town is a stop like any other
  // rather than left out.
  const withoutDay = assigned.left.filter(
    ({ place, reason }) => reason === "no_room" && parks.has(place),
  );
  if (withoutDay.length > 0) {
    for (const { place } of withoutDay) parks.delete(place);
    assigned = assign(parks);
  }
  const { days, left } = assigned;

  const chosenIds = new Set(places.map((p) => p.placeId));
  const trips: DayTrip[] = [];
  for (const [dayIndex, day] of days.entries()) {
    if (!day.outing) continue;
    // The furthest out sets the way there and names the day.
    const [main] = [...day.places].sort((a, b) => kmOut(b) - kmOut(a));
    const chosen = [main, ...day.places.filter((p) => p !== main)];
    const alone = {
      km: kmOut(main),
      detour: isDetour(main),
      sights: chosen,
    };
    const isPark = parks.has(main);
    const trip =
      ctx.leaveGaps || isPark
        ? alone
        : await dayTripAround(
            chosen,
            center,
            placeSource,
            new Set([...chosenIds, ...ctx.usedSuburbIds]),
            DAY_APART_KM,
            async (place) =>
              !isInOtherCity(
                place,
                await ctx.otherCityCenters(cityName, placeSource),
              ) &&
              isClosedOn(place.openingHours, dates[dayIndex]) !== true &&
              !isInClosedArea(place, dates[dayIndex]) &&
              (await isInSeason(place, dates[dayIndex])),
          ).catch(() => alone);
    for (const s of trip.sights) ctx.usedSuburbIds.add(s.placeId);
    trips.push({
      dayIndex,
      kind: "day",
      name: main.name,
      events: isPark
        ? wholeDayParkEvents(
            main,
            dayStart,
            dayEnd,
            ctx.dayTripTravel(cityName),
          )
        : landmarkTripEvents(
            trip,
            cityName,
            dayStart,
            dayEnd,
            ctx.dayTripTravel(cityName),
          ),
      lunch: ctx.leaveGaps
        ? undefined
        : await dayTripLunch(
            {
              placeId: main.placeId,
              name: main.name,
              lat: main.lat,
              lng: main.lng,
            },
            ctx.eventMealContext,
            main.name,
            `在${main.name}附近吃午餐`,
          ),
    });
  }
  return {
    inTownByDay: days.map((d) => (d.outing ? [] : d.places)),
    trips,
    left: new Map(left.map(({ place, reason }) => [place.placeId, reason])),
    spare: new Set(
      left
        .filter(
          ({ place, reason }) =>
            reason === "no_room" && kmOut(place) <= LANDMARK_MIN_KM,
        )
        .map(({ place }) => place.placeId),
    ),
  };
}

/** A day's sunset, heat and rain in a city (dayConditions.ts) — for the transit and return days. */
export async function conditionsIn(
  cityName: string,
  date: string,
): Promise<DayConditions | undefined> {
  const placeSource = requestPlaceSource();
  const center = placeSource
    ? await getCityCenter(cityName, placeSource).catch(() => null)
    : null;
  return center
    ? conditionsOf(await getClimate(center.lat, center.lng, date), date)
    : undefined;
}

// A lodging picked from real candidates carries coordinates; one the LLM
// invented (no candidates) doesn't, and the generators then fall back to the
// city center.
export function locationOf(
  accommodation: Record<string, unknown> | undefined,
): { lat: number; lng: number } | undefined {
  const lat = accommodation?.lat;
  const lng = accommodation?.lng;
  return typeof lat === "number" && typeof lng === "number"
    ? { lat, lng }
    : undefined;
}

// The day's market, 橫丁 or food street: as the scheduler typed it, else by its name.
const marketOf = (
  stops: Array<Record<string, unknown>>,
  coreIds: string[] = [],
) =>
  stops.find((s) => coreIds.includes(String(s.placeId))) ??
  stops.find(
    (s) =>
      typeof s.name === "string" && isCoreOfTheme(undefined, "food", s.name),
  );

/** Lunch on a 市場美食 day: at the market itself, as a night market stands in for dinner (domesticInterests.ts). */
export function marketLunch(
  stop: Record<string, unknown>,
): Record<string, unknown> {
  return {
    name: stop.name,
    description: `在${String(stop.name)}邊逛邊吃當午餐`,
    placeId: stop.placeId,
    lat: stop.lat,
    lng: stop.lng,
    address: stop.address,
    ...osmFieldsOf(stop),
  };
}

/** A highlight's timing note after the stop's own description: 「通常在 11 月中下旬最美」. */
function withSeasonalNotes(
  stops: Array<Record<string, unknown>>,
  notes: Map<string, string>,
): Array<Record<string, unknown>> {
  return stops.map((stop) => {
    const note =
      typeof stop.placeId === "string" ? notes.get(stop.placeId) : undefined;
    if (!note) return stop;
    const description =
      typeof stop.description === "string" && stop.description
        ? `${stop.description} ${note}`
        : note;
    return { ...stop, description };
  });
}

/**
 * Lunch on a day out, near where the day is spent: within 3km, then 10km —
 * a national park's coordinate is the middle of the park, and 支笏洞爺國立公園
 * had nothing within 3km, so lunch fell back to a sushi place in 札幌. With
 * nothing either way, the day says to eat out there, not back in town.
 */
async function dayTripLunch(
  venue: { placeId: string; name: string; lat: number; lng: number },
  context: Parameters<typeof restaurantNear>[1],
  area: string,
  description: string,
): Promise<Record<string, unknown>> {
  for (const radius of [3000, 10000]) {
    const meal = await restaurantNear(
      venue,
      context,
      description,
      radius,
    ).catch(() => undefined);
    if (meal) return meal;
  }
  return {
    name: `${area}附近用餐`,
    description: "附近餐廳不多，可以在園區或沿途找地方吃，或自備便當",
  };
}
