import type { FlightInfo, TripPreferences } from "@/lib/schemas";
import type { BudgetLevel } from "@/lib/fetchCityRestaurants";
import { planTrip, type TripPlan } from "@/lib/tripPlan";
import {
  generateTransitDayStops,
  generateDepartureDayStops,
  generateMealsAndAccommodation,
  mealPreferencesOf,
  parseTimeString,
  breakfastMinuteFor,
} from "@/lib/itineraryCityGen";
import { parsePreferenceIntent } from "@/lib/preferenceIntent";
import { tripSourcesInRequest } from "@/lib/requestSourceContext";
import type { WantedLeftReason } from "@/lib/scheduler/assignWantedPlaces";
import { matchWantedPlaces, type WantedOutcome } from "@/lib/wantedPlaces";
import { transitDayMeals } from "@/lib/transitDayMeals";
import { mergePreferenceIntent } from "@/lib/mergePreferenceIntent";
import { computeArrivalDayStartMinute } from "@/lib/scheduler/arrivalDayStart";
import { computeDepartureDayBudget } from "@/lib/scheduler/departureDayBudget";
import {
  mealsAfterLeaving,
  mealsBeforeArrival,
  withoutMeals,
} from "@/lib/flightDayMeals";
import type { MealType } from "@/types/itinerary";
import { planDayEvents, type PlannedDayEvents } from "@/lib/fixedEventVenues";
import {
  carPickup,
  carReturnStop,
  findCarRental,
  PICKUP_MINUTES,
  RETURN_CAR_MINUTES,
} from "@/lib/carRental";
import {
  DOMESTIC_ARRIVAL_BUFFER_MINUTES,
  DOMESTIC_DEPARTURE_BUFFER_MINUTES,
  domesticJourneyEvents,
  isDomestic,
} from "@/lib/domesticTrips";
import {
  buildStayDays,
  lunchContextOf,
  conditionsIn,
  locationOf,
  stayContextOf,
} from "@/lib/cityStayDays";
import { addMeals, withLunchNearSights } from "@/lib/lunchNearSights";
import { weatherNote } from "@/lib/dayConditions";
import { dateOfTripDay } from "@/lib/fixedEvents";
import {
  airportTransferMinutes,
  ARRIVAL_CLEARANCE_MINUTES,
  CHECK_IN_MINUTES,
} from "@/lib/airportTransfer";

const DEFAULT_ARRIVAL_MINUTE_FALLBACK = 14 * 60;
const NO_MEALS: ReadonlySet<MealType> = new Set();

export type AssembledItinerary = {
  title: string;
  currency: string;
  days: Array<Record<string, unknown>>;
  /** With places the traveler wants to go to (ADR-0056): what came of them. */
  wanted?: WantedOutcome;
};

// Emitted as each piece of the itinerary becomes available, so a caller (the
// SSE route, Phase 5(c)) can stream progress instead of waiting for the
// whole trip. Purely additive — assembleItineraryDays' return value is
// unchanged, onProgress is optional.
export type AssembleProgressEvent =
  | {
      type: "plan";
      title: string;
      currency: string;
      cities: TripPlan["cities"];
    }
  | { type: "day"; day: Record<string, unknown> };

function extractPlaceIds(stops: Array<Record<string, unknown>>): string[] {
  return stops
    .map((s) => (typeof s.placeId === "string" ? s.placeId : undefined))
    .filter((id): id is string => !!id);
}

// The return day ends at the airport, so no 小酌 after dinner.
function withoutNightcap(
  meals: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const rest = { ...(meals ?? {}) };
  delete rest.nightcap;
  return rest;
}

const emptyMealsAndAccommodation = (nights: number) => ({
  accommodation: {} as Record<string, unknown>,
  mealsByDay: Array.from(
    { length: nights },
    () => ({}) as Record<string, unknown>,
  ),
});

/**
 * Plan/hybrid-rule-engine-scheduling.md Phase 5(b)/(c): wires planTrip()
 * (Phase 5(a)) together with the already-shipped, self-fallback-guaranteed
 * generateDayStops/generateTransitDayStops (Phase 3/4) plus
 * generateDepartureDayStops (Phase 5(a)) into one from-scratch full
 * itinerary. Returns null only when planTrip() itself fails (no fallback
 * exists for that specific piece yet — the route caller decides whether to
 * fall back to the old full-LLM flow); every other generation call here
 * already guarantees a usable result on its own (including
 * generateMealsAndAccommodation, wrapped in .catch() below — it's the one
 * call in this pipeline that doesn't already guarantee that itself), so
 * there's nothing else this function needs to retry or catch.
 */
export async function assembleItineraryDays(
  flightInfo: FlightInfo,
  prompt: string | undefined,
  preferences: TripPreferences | undefined,
  model: string,
  onProgress?: (event: AssembleProgressEvent) => void,
): Promise<AssembledItinerary | null> {
  // The free-text parse only feeds per-day scheduling, not planTrip, so it
  // runs alongside it instead of adding a round trip. It never throws (falls
  // back to a neutral intent), so it can't fail the whole plan.
  const [plan, parsedIntent] = await Promise.all([
    planTrip(flightInfo, prompt, preferences, model),
    parsePreferenceIntent(prompt ?? "", model),
  ]);
  if (!plan) return null;
  onProgress?.({
    type: "plan",
    title: plan.title,
    currency: plan.currency,
    cities: plan.cities,
  });

  // 想去的地方 (ADR-0056): matched once the route is known, then offered to
  // each stay in their city until one has a day for them.
  const osmSource = tripSourcesInRequest()?.place;
  const wantedMatches =
    osmSource?.name === "osm" && preferences?.wantedPlaces?.length
      ? await matchWantedPlaces(
          preferences.wantedPlaces,
          plan.cities.map((c) => c.name),
          osmSource,
        )
      : undefined;
  const wantedLeft = new Map<string, WantedLeftReason>();
  // 留白 (ADR-0056): only the traveler's own places and events; no meals.
  const leaveGaps =
    osmSource?.name === "osm" && preferences?.leaveGaps === true;

  const budget = preferences?.budget as BudgetLevel | undefined;
  const domestic = isDomestic(flightInfo);
  // 國內: the traveler's own car or trains and buses (domesticTrips.ts).
  const preferenceIntent = {
    ...mergePreferenceIntent(preferences, parsedIntent),
    ...(domestic ? { domestic: true } : {}),
  };
  const mealPreferences = mealPreferencesOf(
    preferenceIntent,
    preferences?.drinks,
  );

  const arrivalMinute = flightInfo.arrivalTime
    ? parseTimeString(flightInfo.arrivalTime, DEFAULT_ARRIVAL_MINUTE_FALLBACK)
    : undefined;
  // 國內: the way there and home, blocked on the first and last day.
  const journeyEvents = domesticJourneyEvents(
    flightInfo,
    Boolean(preferenceIntent.selfDrive),
    Boolean(preferenceIntent.pets),
  );
  // Abroad, a self-driver rents at the airport; at home they drive their own car.
  const rentsCar = Boolean(preferenceIntent.selfDrive) && !domestic;
  // Abroad, the way between the airport and the city (airportTransfer.ts):
  // 成田 is over an hour from 東京, 羽田 half that.
  const inTransfer = domestic
    ? undefined
    : airportTransferMinutes(flightInfo.arrivalCity);
  const outTransfer = domestic
    ? undefined
    : airportTransferMinutes(flightInfo.returnDepartureCity);
  const arrivalDayStartMinute = computeArrivalDayStartMinute(
    arrivalMinute,
    domestic
      ? DOMESTIC_ARRIVAL_BUFFER_MINUTES
      : inTransfer !== undefined
        ? ARRIVAL_CLEARANCE_MINUTES +
          (rentsCar ? PICKUP_MINUTES : 0) +
          inTransfer
        : undefined,
  );
  const departureBufferMinutes = domestic
    ? DOMESTIC_DEPARTURE_BUFFER_MINUTES
    : outTransfer !== undefined
      ? CHECK_IN_MINUTES + outTransfer
      : undefined;
  // Meals keep to the same hours as the sights (#697). Without a flight time
  // the days' hours are only a guess, so every meal stays.
  const breakfastMinute = breakfastMinuteFor(
    preferenceIntent.startTimePreference,
  );
  const missedOnArrival =
    arrivalMinute !== undefined
      ? mealsBeforeArrival(arrivalDayStartMinute, breakfastMinute)
      : NO_MEALS;
  const missedOnReturn = flightInfo.returnDepartureTime
    ? mealsAfterLeaving(
        computeDepartureDayBudget(
          parseTimeString(
            flightInfo.returnDepartureTime,
            DEFAULT_ARRIVAL_MINUTE_FALLBACK,
          ),
          undefined,
          rentsCar ? RETURN_CAR_MINUTES : 0,
          departureBufferMinutes,
        ).cutoffMinute,
        breakfastMinute,
      )
    : NO_MEALS;
  // The car is picked up once through immigration; the drive into the city follows.
  const pickupMinute =
    arrivalMinute !== undefined && inTransfer !== undefined
      ? arrivalMinute + ARRIVAL_CLEARANCE_MINUTES
      : arrivalDayStartMinute;

  const days: Array<Record<string, unknown>> = [];
  let nextDayNumber = 1;
  // Names of the stops already on the trip in a city, for the morning before leaving it.
  const visitedIn = (cityName: string) =>
    days
      .filter((d) => d.waypointCity === cityName || d.transitTo === cityName)
      .flatMap((d) => (Array.isArray(d.stops) ? d.stops : []))
      .map((s) => (s as Record<string, unknown>).name)
      .filter((name): name is string => typeof name === "string");

  function pushDay(day: Record<string, unknown>) {
    const numbered = { ...day, day: nextDayNumber++ };
    days.push(numbered);
    onProgress?.({ type: "day", day: numbered });
  }

  const usedPlaceIdsByCity = new Map<string, Set<string>>();
  // Meal days already picked in each city, so a loop back to one goes on
  // to restaurants the first stay didn't use (#312).
  const mealDaysByCity = new Map<string, number>();
  // Where the traveler stayed in each city: back in it after a loop (南竿 →
  // 北竿 → 南竿), the same lodging rather than a new one.
  const stayByCity = new Map<string, Record<string, unknown>>();
  // Sightseeing days so far, so the theme rotation runs across the whole trip.
  let themedDaysSoFar = 0;
  // What every city's sightseeing days share (cityStayDays.ts).
  const stay = stayContextOf({
    preferences,
    preferenceIntent,
    mealPreferences,
    budget,
    currency: plan.currency,
    model,
    departureDate: flightInfo.departureDate,
    returnDate: flightInfo.returnDate,
    routeCityNames: plan.cities.map((c) => c.name),
    tripAirports: [flightInfo.arrivalCity, flightInfo.returnDepartureCity],
    leaveGaps,
  });
  // 固定行程 (plan/form-preference-wiring.md 1.11) by the trip day they fall on.
  const { eventsOn, eventMealContext } = stay;
  const eventStops = (planned: PlannedDayEvents) =>
    planned.fixed.flatMap((e) => (e.stop ? [e.stop] : []));

  // 自駕: the rental counters at both airports, looked up once (cached).
  const [pickupRental, returnRental] = rentsCar
    ? await Promise.all([
        findCarRental(flightInfo.arrivalCity).catch(() => undefined),
        findCarRental(flightInfo.returnDepartureCity).catch(() => undefined),
      ])
    : [undefined, undefined];

  // Breakfast before the next transit day's ride, picked in the city being
  // left: the ride used to bring its own model-named breakfast (ADR-0009).
  let breakfastBeforeLeaving: Record<string, unknown> | undefined;

  for (let cityIdx = 0; cityIdx < plan.cities.length; cityIdx++) {
    const city = plan.cities[cityIdx];
    const isFirst = cityIdx === 0;
    const isLast = cityIdx === plan.cities.length - 1;

    // Places already used in this city this request — without tracking this,
    // the transit-arrival stops, sightseeing days, and (for the last city)
    // departure stops each independently query the same small
    // tourist_attraction candidate pool and can suggest the same top-rated
    // landmark more than once in the same trip (caught in manual verification:
    // Kyoto's transit-arrival stops and its sightseeing day both picked
    // 清水寺/伏見稻荷大社; Osaka's transit-arrival and departure stops were
    // identical). Keyed by city, not by block: a round-trip loop visits the
    // arrival city twice (札幌 → 富良野 → 札幌).
    const usedPlaceIds = usedPlaceIdsByCity.get(city.name) ?? new Set<string>();
    usedPlaceIdsByCity.set(city.name, usedPlaceIds);

    const sightseeingCount = city.days - (isFirst ? 0 : 1);
    // Days that need meals from this city: its sightseeing days, the return
    // day for the last city, and — for every city after the first — the
    // transit day into it (lunch, dinner and snack happen after arriving).
    // Transit days used to get no meals at all; a round-trip loop has
    // several, which left half a week without restaurants.
    const transitMealDays = isFirst ? 0 : 1;
    const mealDays = transitMealDays + sightseeingCount + (isLast ? 1 : 0);

    // Meals/accommodation don't depend on which attractions get picked, so
    // this can run alongside the transit day's generation below rather than
    // waiting on it. Sightseeing does wait on it: stops are scored by
    // distance from the chosen lodging. Unlike generateDayStops/generateTransitDayStops/
    // generateDepartureDayStops, this call has no try/catch of its own — an
    // API error or malformed response would otherwise throw straight through
    // assembleItineraryDays, breaking its "never throws except when planTrip
    // fails" contract. restructure/route.ts already wraps every one of its
    // own call sites with this same degrade-to-empty pattern.
    const extraMealDays = isLast ? 0 : 1;
    const earlierMealDays = mealDaysByCity.get(city.name) ?? 0;
    mealDaysByCity.set(city.name, earlierMealDays + mealDays + extraMealDays);
    const mealsAndAccommodationPromise = generateMealsAndAccommodation(
      city.name,
      mealDays,
      plan.currency,
      budget,
      mealPreferences,
      {
        extraDays: extraMealDays,
        earlierDays: earlierMealDays,
        // The stay's meal days start today: its transit day, or day 1.
        firstDate: dateOfTripDay(flightInfo.departureDate, nextDayNumber),
      },
    )
      .catch((): Awaited<ReturnType<typeof generateMealsAndAccommodation>> =>
        emptyMealsAndAccommodation(mealDays),
      )
      .then((picked) =>
        leaveGaps
          ? {
              ...emptyMealsAndAccommodation(mealDays),
              accommodation: picked.accommodation,
              extraMealsByDay: undefined,
            }
          : picked,
      );

    if (!isFirst) {
      const prevCity = plan.cities[cityIdx - 1];
      // Planned before the lodging is known (transit stops are generated
      // alongside it), so work with no place given has no lodging to go to.
      const [transitEvents, transitConditions] = await Promise.all([
        planDayEvents(
          eventsOn(nextDayNumber),
          city.name,
          undefined,
          eventMealContext,
        ),
        conditionsIn(
          city.name,
          dateOfTripDay(flightInfo.departureDate, nextDayNumber),
        ),
      ]);
      for (const stop of eventStops(transitEvents)) {
        if (typeof stop.placeId === "string") usedPlaceIds.add(stop.placeId);
      }
      const [transitStops, mealsAndAccommodation] = await Promise.all([
        generateTransitDayStops(
          prevCity.name,
          city.name,
          plan.currency,
          budget,
          preferenceIntent,
          Array.from(usedPlaceIds),
          transitEvents.fixed,
          visitedIn(prevCity.name),
          transitConditions,
          dateOfTripDay(flightInfo.departureDate, nextDayNumber),
          leaveGaps,
          sightseeingCount,
        ),
        mealsAndAccommodationPromise,
      ]);
      for (const placeId of extractPlaceIds(transitStops))
        usedPlaceIds.add(placeId);

      const hasAccommodation =
        Object.keys(mealsAndAccommodation.accommodation).length > 0;
      const stayed = stayByCity.get(city.name);
      pushDay({
        id: crypto.randomUUID(),
        theme: `移動日：前往${city.name}`,
        isTransitDay: true,
        transitTo: city.name,
        waypointCity: prevCity.name,
        stops: transitStops,
        // The transit day's own night is spent in the destination city —
        // same accommodation as the sightseeing days that follow it.
        accommodation:
          stayed ??
          (hasAccommodation ? mealsAndAccommodation.accommodation : undefined),
        // Breakfast is still in the city being left, so it comes from there;
        // the rest are the meals after arriving.
        meals: {
          ...transitDayMeals(
            mealsAndAccommodation.mealsByDay[0],
            breakfastBeforeLeaving,
          ),
          ...transitEvents.meals,
        },
        ...(weatherNote(transitConditions)
          ? { weatherNote: weatherNote(transitConditions) }
          : {}),
      });
    }

    const mealsAndAccommodation = await mealsAndAccommodationPromise;
    // The trip's first and last days have no meals outside the flights.
    const returnDayIndex = transitMealDays + sightseeingCount;
    const mealsByDay = mealsAndAccommodation.mealsByDay.map((meals, i) => {
      if (isFirst && i === 0) return withoutMeals(meals, missedOnArrival);
      if (isLast && i === returnDayIndex)
        return withoutMeals(meals, missedOnReturn);
      return meals;
    });
    addMeals(stay.tripMeals, mealsByDay);
    breakfastBeforeLeaving = mealsAndAccommodation.extraMealsByDay?.[0]
      ?.breakfast as Record<string, unknown> | undefined;
    const hasAccommodation =
      Object.keys(mealsAndAccommodation.accommodation).length > 0;
    const accommodation =
      stayByCity.get(city.name) ??
      (hasAccommodation ? mealsAndAccommodation.accommodation : undefined);
    if (accommodation && !stayByCity.has(city.name))
      stayByCity.set(city.name, accommodation);
    const lodging = locationOf(accommodation);

    const placedIds = new Set(
      days.flatMap((d) =>
        extractPlaceIds(d.stops as Array<Record<string, unknown>>),
      ),
    );
    const wantedHere = (wantedMatches?.found ?? [])
      .filter(
        ({ cityName, place }) =>
          cityName === city.name && !placedIds.has(place.placeId),
      )
      .map(({ place }) => place);
    const {
      days: sightseeingDays,
      themedDays,
      wantedLeft: leftHere,
    } = await buildStayDays(
      {
        ...(wantedHere.length > 0 ? { wanted: wantedHere } : {}),
        cityName: city.name,
        count: sightseeingCount,
        firstDayNumber: nextDayNumber,
        accommodation,
        mealsByDay: mealsByDay.slice(transitMealDays, returnDayIndex),
        usedPlaceIds,
        firstThemeIndex: themedDaysSoFar,
        firstDayStartMinute: isFirst ? arrivalDayStartMinute : undefined,
        ...(isFirst ? { firstDayMissedMeals: missedOnArrival } : {}),
        // A self-driver picks up the car first thing on day 1; 國內, the way there opens it.
        firstDayFixed: isFirst
          ? [
              ...(rentsCar
                ? [
                    carPickup(pickupRental, pickupMinute, {
                      arrivalIata: flightInfo.arrivalCity,
                      returnIata: flightInfo.returnDepartureCity,
                    }),
                  ]
                : []),
              ...(journeyEvents.outbound ? [journeyEvents.outbound] : []),
            ]
          : undefined,
      },
      stay,
    );
    themedDaysSoFar += themedDays;
    // Closed only if it was on every stay.
    for (const [placeId, reason] of leftHere)
      wantedLeft.set(
        placeId,
        wantedLeft.get(placeId) === "no_room" ? "no_room" : reason,
      );
    for (const day of sightseeingDays) pushDay(day);

    if (isLast) {
      const [departureEvents, departureConditions] = await Promise.all([
        planDayEvents(
          eventsOn(nextDayNumber),
          city.name,
          lodging,
          eventMealContext,
        ),
        conditionsIn(
          city.name,
          dateOfTripDay(flightInfo.departureDate, nextDayNumber),
        ),
      ]);
      for (const stop of eventStops(departureEvents)) {
        if (typeof stop.placeId === "string") usedPlaceIds.add(stop.placeId);
      }
      const departureStops = await generateDepartureDayStops(
        city.name,
        plan.currency,
        flightInfo.returnDepartureTime,
        budget,
        preferenceIntent,
        Array.from(usedPlaceIds),
        lodging,
        // 國內: the way home closes the last day.
        journeyEvents.homebound
          ? [...departureEvents.fixed, journeyEvents.homebound]
          : departureEvents.fixed,
        rentsCar ? (minute) => carReturnStop(returnRental, minute) : undefined,
        departureBufferMinutes,
        outTransfer ?? 0,
        departureConditions,
        dateOfTripDay(flightInfo.departureDate, nextDayNumber),
        leaveGaps,
      );
      addMeals(stay.tripMeals, [departureEvents.meals]);
      const departureMeals = {
        ...withoutNightcap(mealsByDay[returnDayIndex]),
        ...departureEvents.meals,
      };
      pushDay({
        id: crypto.randomUUID(),
        theme: "返程日",
        waypointCity: city.name,
        stops: departureStops,
        // The last day is a departure day — no accommodation, matching the
        // existing big-prompt rule (itineraryGen.ts buildSystemPrompt rule 7).
        accommodation: null,
        // Lunch by the day's sights too, unless it's booked (ADR-0051).
        meals:
          leaveGaps ||
          departureEvents.meals.lunch ||
          missedOnReturn.has("lunch")
            ? departureMeals
            : await withLunchNearSights(
                departureStops,
                departureMeals,
                lunchContextOf(
                  stay,
                  dateOfTripDay(flightInfo.departureDate, nextDayNumber),
                ),
                stay.tripMeals,
              ),
        ...(weatherNote(departureConditions)
          ? { weatherNote: weatherNote(departureConditions) }
          : {}),
      });
    }
  }

  return {
    title: plan.title,
    currency: plan.currency,
    days,
    ...(wantedMatches
      ? { wanted: { matches: wantedMatches, left: wantedLeft } }
      : {}),
  };
}
