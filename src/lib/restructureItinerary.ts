import { z } from "zod";
import { iataToCity } from "@/lib/iataCity";
import { estimateAttractionCost } from "@/lib/priceLevelCost";
import { transitDayMeals } from "@/lib/transitDayMeals";
import { fillTransitMeals } from "@/lib/restructureTransitMeals";
import {
  generateTransitDayStops,
  generateMealsAndAccommodation,
  mealPreferencesOf,
  type MealPreferences,
} from "@/lib/itineraryCityGen";
import {
  buildStayDays,
  lunchContextOf,
  noteActivitiesDone,
  stayContextOf,
  type StayContext,
} from "@/lib/cityStayDays";
import { addMeals, withLunchNearSights } from "@/lib/lunchNearSights";
import { blockStartDays } from "@/lib/restructureLayout";
import { parsePreferenceIntent } from "@/lib/preferenceIntent";
import { mergePreferenceIntent } from "@/lib/mergePreferenceIntent";
import { TripPreferencesSchema, type PreferenceIntent } from "@/lib/schemas";
import type { BudgetLevel, PlaceCandidate } from "@/lib/fetchCityRestaurants";
import {
  MAX_CITY_DAYS,
  MAX_NAME_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_TRIP_DAYS,
  MUST_SEE_PER_DAY,
} from "@/lib/inputLimits";
import {
  bookedEventLabel,
  bookedEventOn,
  dateOfTripDay,
} from "@/lib/fixedEvents";
import { llmModel } from "@/lib/llm";
import { isOsmPlaceId, osmFieldsOf } from "@/lib/placeStorage";

// 重新規劃 (ADR-0014): rebuilds a trip's days from the cities it should have,
// in order, without writing anything. restructure/route.ts writes the result
// for the wizard; a chat change plan writes it together with its other steps
// (ADR-0016).

const LockedAttractionSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  placeId: z.string().max(MAX_NAME_LENGTH).optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  address: z.string().max(MAX_TEXT_LENGTH).optional(),
  rating: z.number().nullable().optional(),
  photoName: z.string().max(MAX_TEXT_LENGTH).nullable().optional(),
  priceLevel: z.number().nullable().optional(),
});

// A place the traveler wants to see in a new city (ADR-0037): an
// OpenStreetMap place, whose details may be kept (ADR-0024), planned as an
// ordinary stop. Only OSM trips have them, so only osm: IDs are taken.
const MustSeeSchema = z.object({
  placeId: z
    .string()
    .max(MAX_NAME_LENGTH)
    .refine(isOsmPlaceId, "必去景點只能是 OpenStreetMap 的地點"),
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  originalName: z.string().max(MAX_NAME_LENGTH).optional(),
  lat: z.number(),
  lng: z.number(),
  address: z.string().max(MAX_TEXT_LENGTH).default(""),
  types: z.array(z.string().max(MAX_NAME_LENGTH)).max(20).default([]),
  openingHours: z.string().max(MAX_TEXT_LENGTH).optional(),
  website: z.string().max(MAX_TEXT_LENGTH).optional(),
  placeDescription: z.string().max(MAX_TEXT_LENGTH).optional(),
});

// One entry per city the user wants in the final trip, in final order.
// `targetDays` is the city's total day count — for a new city this includes
// its leading transit day; for an existing city it includes its structural
// (transit/return) days.
export const CitySchema = z
  .object({
    name: z.string().min(1).max(MAX_NAME_LENGTH),
    isNew: z.boolean(),
    targetDays: z.number().int().min(1).max(MAX_CITY_DAYS),
    keepDayIds: z
      .array(z.string().max(MAX_NAME_LENGTH))
      .max(MAX_CITY_DAYS)
      .default([]),
    // Each locked attraction fills a whole day, so a city can't have more of
    // them than days.
    lockedAttractions: z
      .array(LockedAttractionSchema)
      .max(MAX_CITY_DAYS)
      .default([]),
    mustSee: z
      .array(MustSeeSchema)
      .max(MAX_CITY_DAYS * MUST_SEE_PER_DAY)
      .default([]),
  })
  .refine((c) => c.isNew || c.mustSee.length === 0, {
    message: "只有新加入的城市可以指定必去景點",
    path: ["mustSee"],
  });

// Every city and day here is generated in parallel (Claude + Google per
// city), so the whole request is held to the same trip-length cap as a
// fresh generation.
export const RestructureRequestSchema = z.object({
  cities: z
    .array(CitySchema)
    .min(1)
    .refine(
      (cities) =>
        cities.reduce((sum, c) => sum + c.targetDays, 0) <= MAX_TRIP_DAYS,
      {
        message: `整趟行程最多 ${MAX_TRIP_DAYS} 天`,
      },
    ),
});

export type CityInput = z.infer<typeof CitySchema>;
export type MustSeePlace = z.infer<typeof MustSeeSchema>;
type LockedAttraction = z.infer<typeof LockedAttractionSchema>;

function makeLockedStop(
  attraction: LockedAttraction,
  currency: string,
): Record<string, unknown> {
  return {
    id: crypto.randomUUID(),
    name: attraction.name,
    description: `整天鎖定景點：${attraction.name}`,
    duration_minutes: 480,
    time_of_day: "morning",
    placeId: attraction.placeId,
    lat: attraction.lat,
    lng: attraction.lng,
    address: attraction.address,
    rating: attraction.rating ?? null,
    photoName: attraction.photoName ?? null,
    ...osmFieldsOf(attraction),
    estimated_cost: estimateAttractionCost(currency, attraction.priceLevel),
  };
}

function getFromCity(config: Record<string, unknown>): string {
  const fi = config.flightInfo as { arrivalCity?: string } | undefined;
  return iataToCity(fi?.arrivalCity ?? "");
}

// Days carry no date of their own — "day N" is implicitly departureDate +
// (N-1) (see validateItinerary.ts's DAY_COUNT_MISMATCH) — so growing or
// shrinking the trip here must shift returnDate by the same number of days
// to keep that invariant true, rather than leaving it silently stale.
function shiftDateString(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

// A transit day doesn't represent a day actually spent sightseeing in its
// assigned city — it's counted toward a city's targetDays total but not its
// sightseeing budget, and it stays pinned at the end of its city's block
// instead of being pushed around by newly-generated sightseeing days. The
// trip's last day, flying home, is the other such day: it always closes the
// trip and counts toward whichever city is last (#420), so it's left out of
// the blocks and added after them.
function isStructuralDay(day: Record<string, unknown>): boolean {
  return day.isTransitDay === true;
}

// Places already on the kept days and the locked ones, so new days don't repeat them.
function placesIn(
  kept: Record<string, unknown>[],
  lockedPlaceIds: string[],
): Set<string> {
  const ids = new Set(lockedPlaceIds);
  for (const day of kept) {
    for (const stop of Array.isArray(day.stops) ? day.stops : []) {
      const placeId = (stop as Record<string, unknown>).placeId;
      if (typeof placeId === "string") ids.add(placeId);
    }
  }
  return ids;
}

// The trip's last day moved to a new last city: its places, restaurants and
// weather were the old city's, so they go, leaving open slots — how much of
// the day is spent before the airport is the traveler's call (#325). What
// they booked stays.
function returnDayIn(
  day: Record<string, unknown>,
  cityName: string,
): Record<string, unknown> {
  const booked = (item: unknown) =>
    Boolean((item as Record<string, unknown> | null)?.fixedEvent);
  const meals = (day.meals ?? {}) as Record<string, unknown>;
  const moved: Record<string, unknown> = {
    ...day,
    waypointCity: cityName,
    stops: (Array.isArray(day.stops) ? day.stops : []).filter(booked),
    meals: Object.fromEntries(
      Object.entries(meals).filter(([, meal]) => booked(meal)),
    ),
  };
  delete moved.weatherNote;
  delete moved.mealPositions;
  delete moved.skippedMeals;
  return moved;
}

// Restaurants on the days kept in `cityName`, in any of its blocks (a loop
// back to it), so its new days pick other ones first (#316).
function keptMealPlaceIds(
  cityName: string,
  cities: CityInput[],
  daysById: Map<string, Record<string, unknown>>,
): Set<string> {
  const ids = new Set<string>();
  for (const city of cities) {
    if (city.isNew || city.name !== cityName) continue;
    for (const dayId of city.keepDayIds) {
      const meals = daysById.get(dayId)?.meals;
      for (const meal of meals && typeof meals === "object"
        ? Object.values(meals)
        : []) {
        const placeId = (meal as Record<string, unknown> | null)?.placeId;
        if (typeof placeId === "string") ids.add(placeId);
      }
    }
  }
  return ids;
}

// A city's new sightseeing days, planned like a freshly generated trip's
// (cityStayDays.ts): themes, day trips, seasonal days, weather, booked events.
// The theme rotation continues from the trip's days before them.
async function newStayDays(
  cityName: string,
  count: number,
  firstDayNumber: number,
  accommodation: Record<string, unknown> | undefined,
  mealsByDay: Record<string, unknown>[],
  usedPlaceIds: Set<string>,
  stay: StayContext,
  mustSee: PlaceCandidate[] = [],
  otherWholeDays = 0,
): Promise<Record<string, unknown>[]> {
  if (count <= 0) return [];
  const { days } = await buildStayDays(
    {
      cityName,
      count,
      firstDayNumber,
      accommodation,
      mealsByDay,
      usedPlaceIds,
      firstThemeIndex: firstDayNumber - 1,
      ...(mustSee.length ? { mustSee } : {}),
      ...(otherWholeDays > 0 ? { otherWholeDays } : {}),
    },
    stay,
  ).catch((err) => {
    console.error(
      "[Restructure] buildStayDays failed for",
      cityName,
      `(${count} days):`,
      err,
    );
    const fallback: Array<Record<string, unknown>> = Array.from(
      { length: count },
      (_, i) => ({
        id: crypto.randomUUID(),
        theme: `${cityName} 探索`,
        waypointCity: cityName,
        stops: [],
        accommodation,
        meals: mealsByDay[i] ?? {},
      }),
    );
    return { days: fallback };
  });
  return days.map((d) => ({ ...d, day: 0 }));
}

/** The days spent at a place the traveler locked in, lunch near it (ADR-0051). */
async function lockedDaysOf(
  city: CityInput,
  accommodation: Record<string, unknown> | undefined,
  mealsByDay: (Record<string, unknown> | undefined)[],
  dates: (string | undefined)[],
  stay: StayContext,
): Promise<Record<string, unknown>[]> {
  const days: Record<string, unknown>[] = [];
  for (const [i, attraction] of city.lockedAttractions.entries()) {
    const stops = [makeLockedStop(attraction, stay.currency)];
    days.push({
      id: crypto.randomUUID(),
      day: 0,
      theme: attraction.name,
      isLocked: true,
      waypointCity: city.name,
      stops,
      accommodation,
      meals: await withLunchNearSights(
        stops,
        mealsByDay[i] ?? {},
        lunchContextOf(stay, dates[i]),
        stay.tripMeals,
      ),
    });
  }
  return days;
}

async function buildCityBlock(
  city: CityInput,
  idx: number,
  cities: CityInput[],
  daysById: Map<string, Record<string, unknown>>,
  config: Record<string, unknown>,
  currency: string,
  returnDayId: string | undefined,
  budget: BudgetLevel | undefined,
  preferenceIntent: PreferenceIntent,
  mealPreferences: MealPreferences,
  stay: StayContext,
  // The trip day number this city's block starts on, for each new day's date.
  blockStartDay: number,
): Promise<{
  days: Record<string, unknown>[];
  breakfastBeforeLeaving?: unknown;
}> {
  const lockedCount = city.lockedAttractions.length;
  // Keeps the rule-engine candidate pool (generateDayStopsViaScheduler) from
  // re-suggesting a place the user already locked in as its own full day.
  const lockedPlaceIds = city.lockedAttractions
    .map((a) => a.placeId)
    .filter((id): id is string => !!id);
  const nextCity = idx < cities.length - 1 ? cities[idx + 1] : undefined;
  // The last city's count includes the day flying home, added after the blocks.
  const returnSlot = !nextCity && returnDayId ? 1 : 0;
  // A new day's date, so places closed that day are left out (ADR-0033).
  // A trip saved without a departure date plans as before, undated.
  const dateOf = (dayNumber: number) =>
    stay.departureDate
      ? dateOfTripDay(stay.departureDate, dayNumber)
      : undefined;
  // The day leaving for the next city closes this block, right before the
  // next one starts.
  const leavingDate = nextCity
    ? dateOf(blockStartDay + city.targetDays - 1)
    : undefined;

  if (!city.isNew) {
    const kept = city.keepDayIds
      .filter((id) => id !== returnDayId)
      .map((id) => daysById.get(id))
      .filter((d): d is Record<string, unknown> => d != null);
    let structuralKept = kept.filter(isStructuralDay);
    let sightseeingKept = kept.filter((d) => !isStructuralDay(d));
    const reusableAccommodation = kept
      .map((d) => d.accommodation)
      .find(Boolean);

    // A transit day is tagged with its departure city (see the "new city"
    // branch below), so an existing city's own structural day is its
    // *outbound* leg to whichever city originally followed it, not an
    // inbound one. A bucket can end up holding more than one such day after
    // a prior restructure inserted a city right after this one — the new
    // city's freshly-generated leading transit day is tagged with *this*
    // city's name (its departure city) and gets swept back into this bucket
    // on the next regroup, even though it's not this city's own departure.
    // Only the last one in original day order is this city's real, currently
    // active outbound leg; earlier ones are vestiges of an older insertion
    // and are dropped rather than replayed as bogus extra transit days —
    // `extraCount` below picks up the resulting slot with a fresh AI day.
    let lastTransitIdx = -1;
    for (let i = structuralKept.length - 1; i >= 0; i--) {
      if (structuralKept[i].isTransitDay === true) {
        lastTransitIdx = i;
        break;
      }
    }
    structuralKept = structuralKept.filter(
      (d, i) => d.isTransitDay !== true || i === lastTransitIdx,
    );
    const outboundIdx = structuralKept.findIndex(
      (d) => d.isTransitDay === true,
    );

    if (outboundIdx !== -1 && (!nextCity || nextCity.isNew)) {
      // The next city is new, and a new city always generates its own fresh
      // leading transit day from whatever precedes it (see below) — keeping
      // this city's own outbound day too would describe the same leg twice.
      // A city that's now last leaves for the airport on the day flying
      // home instead (#420).
      structuralKept = structuralKept.filter((_, i) => i !== outboundIdx);
    } else if (
      outboundIdx === -1 &&
      nextCity &&
      !nextCity.isNew &&
      returnDayId !== undefined &&
      city.keepDayIds.includes(returnDayId)
    ) {
      // The old last city, moved before an existing one, had no day to leave
      // on (#420). It sleeps in the next city that night. (A trip without
      // transit days between its cities doesn't gain one.)
      const stops = await generateTransitDayStops(
        city.name,
        nextCity.name,
        currency,
        budget,
        preferenceIntent,
        [],
        [],
        [],
        undefined,
        leavingDate,
      ).catch(() => []);
      structuralKept = [
        ...structuralKept,
        {
          id: crypto.randomUUID(),
          day: 0,
          theme: `移動日：前往${nextCity.name}`,
          isTransitDay: true,
          transitTo: nextCity.name,
          waypointCity: city.name,
          stops,
          accommodation: nextCity.keepDayIds
            .map((id) => daysById.get(id)?.accommodation)
            .find(Boolean),
          meals: transitDayMeals(undefined),
        },
      ];
    } else if (
      outboundIdx !== -1 &&
      nextCity &&
      structuralKept[outboundIdx].transitTo !== nextCity.name
    ) {
      // The city after this one changed (cities moved or one was removed):
      // this day still points at the old next city and needs its
      // stops/transitTo refreshed.
      const stops = await generateTransitDayStops(
        city.name,
        nextCity.name,
        currency,
        budget,
        preferenceIntent,
        [],
        [],
        [],
        undefined,
        leavingDate,
      ).catch(() => []);
      structuralKept = structuralKept.map((d, i) =>
        i === outboundIdx
          ? {
              ...d,
              stops,
              transitTo: nextCity.name,
              theme: `移動日：前往${nextCity.name}`,
              // Breakfast is still here; the meals after arriving were for the
              // old destination, so they go back to empty slots (#290).
              meals: transitDayMeals(
                undefined,
                (d.meals as Record<string, unknown> | undefined)?.breakfast as
                  Record<string, unknown> | undefined,
              ),
            }
          : d,
      );
    }

    // Existing cities never store a day describing *arrival* into them (only
    // their own outbound leg, if any — see above). That's fine as long as
    // whoever precedes them is unchanged, but if a new city got dragged in
    // right before this one, nothing else generates that connecting leg — a
    // new city's own block (below) only generates its own *leading* (i.e.
    // incoming) day, never a trailing one, so the leg into this city still
    // needs to be built here.
    const prevCity = idx > 0 ? cities[idx - 1] : undefined;
    let leadingInDay: Record<string, unknown> | null = null;
    if (prevCity?.isNew) {
      const stops = await generateTransitDayStops(
        prevCity.name,
        city.name,
        currency,
        budget,
        preferenceIntent,
        [],
        [],
        [],
        undefined,
        dateOf(blockStartDay),
      ).catch(() => []);
      leadingInDay = {
        id: crypto.randomUUID(),
        day: 0,
        theme: `移動日：前往${city.name}`,
        isTransitDay: true,
        transitTo: city.name,
        waypointCity: prevCity.name,
        stops,
      };
    }

    const structuralUsed =
      structuralKept.length + (leadingInDay ? 1 : 0) + returnSlot;
    // The client is expected to keep keepDayIds within targetDays, but if it
    // sends a stale selection (e.g. days were checked before targetDays was
    // last lowered) that leaves more kept sightseeing days than the city's
    // budget allows, silently keeping all of them would make this city — and
    // the whole trip — longer than targetDays with no extraCount left to
    // absorb the overage. Drop the excess (earliest-first, mirroring the
    // client's own default-keep truncation) rather than exceed the budget.
    const sightseeingCap = Math.max(
      0,
      city.targetDays - structuralUsed - lockedCount,
    );
    if (sightseeingKept.length > sightseeingCap) {
      sightseeingKept = sightseeingKept.slice(0, sightseeingCap);
    }
    const extraCount = Math.max(
      0,
      city.targetDays - structuralUsed - sightseeingKept.length - lockedCount,
    );
    // Both the AI-filled days and the locked-attraction days are brand new
    // nights in this city, so they share one accommodation/meals call — a
    // kept day's accommodation (if any) still wins, to avoid switching
    // hotels mid-stay for no reason.
    const newDaysNeeded = extraCount + lockedCount;
    const mealsAndAccommodation =
      newDaysNeeded > 0
        ? await generateMealsAndAccommodation(
            city.name,
            newDaysNeeded,
            currency,
            budget,
            mealPreferences,
            {
              // One more day from the same candidates for the leading-in day's
              // meals after arriving — no extra search (#290).
              extraDays: leadingInDay ? 1 : 0,
              usedPlaceIds: keptMealPlaceIds(city.name, cities, daysById),
              // The new days follow the leading-in day and the kept
              // sightseeing days; the extra day is the leading-in day itself.
              firstDate: dateOf(
                blockStartDay + (leadingInDay ? 1 : 0) + sightseeingKept.length,
              ),
              extraDates: leadingInDay ? [dateOf(blockStartDay)] : undefined,
            },
          ).catch(
            (): Awaited<ReturnType<typeof generateMealsAndAccommodation>> => ({
              accommodation: {} as Record<string, unknown>,
              mealsByDay: Array.from(
                { length: newDaysNeeded },
                () => ({}) as Record<string, unknown>,
              ),
            }),
          )
        : {
            accommodation: {} as Record<string, unknown>,
            mealsByDay: [] as Record<string, unknown>[],
            extraMealsByDay: undefined,
          };
    const hasGeneratedAccommodation =
      Object.keys(mealsAndAccommodation.accommodation).length > 0;
    const accommodation = (reusableAccommodation ??
      (hasGeneratedAccommodation
        ? mealsAndAccommodation.accommodation
        : undefined)) as Record<string, unknown> | undefined;

    addMeals(stay.tripMeals, [
      ...mealsAndAccommodation.mealsByDay,
      ...(mealsAndAccommodation.extraMealsByDay ?? []),
    ]);
    // The new days come after the leading-in day and the kept sightseeing days.
    const firstKeptDay = blockStartDay + (leadingInDay ? 1 : 0);
    const firstNewDay = firstKeptDay + sightseeingKept.length;
    const extraDays = await newStayDays(
      city.name,
      extraCount,
      firstNewDay,
      accommodation,
      mealsAndAccommodation.mealsByDay.slice(0, extraCount),
      placesIn(kept, lockedPlaceIds),
      stay,
      [],
      // Not the trip's arrival day, nor one spent out of the city or at one place.
      sightseeingKept.filter(
        (d, i) => d.isLocked !== true && firstKeptDay + i > 1,
      ).length,
    );

    // leadingInDay was built above, before this city's accommodation was
    // known — the traveler sleeps in `city.name` (this block) that night,
    // not prevCity, so back-fill it now rather than leaving it null (see the
    // matching comment on the new-city branch's own `transitDay` below).
    // Its meals: from this city's candidates when they were fetched for new
    // days anyway, otherwise empty slots — no search just for it (#290).
    if (leadingInDay) {
      leadingInDay = {
        ...leadingInDay,
        accommodation,
        meals: transitDayMeals(mealsAndAccommodation.extraMealsByDay?.[0]),
      };
    }

    const lockedDays = await lockedDaysOf(
      city,
      accommodation,
      mealsAndAccommodation.mealsByDay.slice(extraCount),
      city.lockedAttractions.map((_, i) =>
        dateOf(firstNewDay + extraCount + i),
      ),
      stay,
    );

    // A leading-in day (if generated above) goes first; transit-out/return
    // days are pinned after the sightseeing content so a newly-added day
    // never gets stranded on the far side of a move.
    return {
      days: [
        ...(leadingInDay ? [leadingInDay] : []),
        ...sightseeingKept,
        ...extraDays,
        ...lockedDays,
        ...structuralKept,
      ],
    };
  }

  // New city: leading transit day + AI sightseeing days + locked days.
  // fromCity chains off the previous city block in the final arrangement,
  // falling back to the trip's arrival city for the very first block.
  const fromCityName = idx === 0 ? getFromCity(config) : cities[idx - 1].name;
  // targetDays includes the leading transit day (and, for the last city, the
  // day flying home), so only the rest are available for AI sightseeing +
  // locked attractions.
  const aiDayCount = Math.max(
    0,
    city.targetDays - 1 - returnSlot - lockedCount,
  );
  const nights = Math.max(1, city.targetDays - 1 - returnSlot);
  const leavesForAnotherCity = idx < cities.length - 1;

  const [transitStops, mealsAndAccommodation] = await Promise.all([
    generateTransitDayStops(
      fromCityName,
      city.name,
      currency,
      budget,
      preferenceIntent,
      [],
      [],
      [],
      undefined,
      dateOf(blockStartDay),
    ).catch((err) => {
      console.error(
        "[Restructure] generateTransitDayStops failed:",
        fromCityName,
        "->",
        city.name,
        err,
      );
      return [];
    }),
    // One more day from the same candidates for the transit day's meals
    // after arriving (#290), and one for the breakfast before leaving for the
    // next city (#295).
    generateMealsAndAccommodation(
      city.name,
      nights,
      currency,
      budget,
      mealPreferences,
      {
        extraDays: leavesForAnotherCity ? 2 : 1,
        usedPlaceIds: keptMealPlaceIds(city.name, cities, daysById),
        // The nights start the day after the transit day, which takes the
        // first extra day; the second is the next city's transit day.
        firstDate: dateOf(blockStartDay + 1),
        extraDates: [
          dateOf(blockStartDay),
          ...(leavesForAnotherCity
            ? [dateOf(blockStartDay + city.targetDays)]
            : []),
        ],
      },
    ).catch((): Awaited<ReturnType<typeof generateMealsAndAccommodation>> => ({
      accommodation: {} as Record<string, unknown>,
      mealsByDay: Array.from(
        { length: nights },
        () => ({}) as Record<string, unknown>,
      ),
    })),
  ]);

  const hasAccommodation =
    Object.keys(mealsAndAccommodation.accommodation).length > 0;
  const accommodation = hasAccommodation
    ? mealsAndAccommodation.accommodation
    : undefined;
  addMeals(stay.tripMeals, [
    ...mealsAndAccommodation.mealsByDay,
    ...(mealsAndAccommodation.extraMealsByDay ?? []),
  ]);
  // The transit day opens the block; the sightseeing days follow it.
  const sightseeingDays = await newStayDays(
    city.name,
    aiDayCount,
    blockStartDay + 1,
    accommodation,
    mealsAndAccommodation.mealsByDay.slice(0, aiDayCount),
    new Set(lockedPlaceIds),
    stay,
    city.mustSee,
  );

  const transitDay = {
    id: crypto.randomUUID(),
    day: 0,
    theme: `移動日：前往${city.name}`,
    isTransitDay: true,
    transitTo: city.name,
    // Tag with the departure city, matching tagWaypointCities' convention —
    // otherwise this day has no waypointCity at all and groupExistingDays
    // puts it in an unnamed block the next time the trip is restructured.
    waypointCity: fromCityName,
    stops: transitStops,
    // The traveler sleeps in transitTo (city.name) that night, not the
    // departure city — validateItinerary.ts's ACCOMMODATION_MISSING rule
    // treats a transit day without this as an error.
    accommodation,
    // The departure city's restaurants aren't searched here, so breakfast is
    // an empty slot to pick (#290).
    meals: transitDayMeals(mealsAndAccommodation.extraMealsByDay?.[0]),
  };

  const lockedDays = await lockedDaysOf(
    city,
    accommodation,
    mealsAndAccommodation.mealsByDay.slice(aiDayCount),
    city.lockedAttractions.map((_, i) =>
      dateOf(blockStartDay + 1 + aiDayCount + i),
    ),
    stay,
  );

  return {
    days: [transitDay, ...sightseeingDays, ...lockedDays],
    ...(leavesForAnotherCity
      ? {
          breakfastBeforeLeaving: (
            mealsAndAccommodation.extraMealsByDay?.[1] as
              Record<string, unknown> | undefined
          )?.breakfast,
        }
      : {}),
  };
}

/**
 * A note for each must-see place (ADR-0037) that isn't on any of the new
 * days, most often because it's closed every day the city has.
 */
export function mustSeeLeftOut(
  cities: CityInput[],
  days: Record<string, unknown>[],
): string[] {
  const planned = new Set(
    days.flatMap((d) =>
      Array.isArray(d.stops)
        ? (d.stops as Record<string, unknown>[]).map((s) => s.placeId)
        : [],
    ),
  );
  return cities.flatMap((city) =>
    city.mustSee
      .filter((p) => !planned.has(p.placeId))
      .map(
        (p) => `「${p.name}」沒有排進${city.name}的行程（可能那幾天都沒營業）`,
      ),
  );
}

/** A restructure worked out in memory, for the caller to write. */
export interface RestructureResult {
  days: Record<string, unknown>[];
  config: Record<string, unknown>;
  /** Days that go to the trash, with where they were. */
  discarded: { originalIndex: number; day: Record<string, unknown> }[];
  addedDayCount: number;
  warnings: string[];
}

/**
 * A booked event's day (固定行程) is always kept (plan/restructure-wizard-ux.md):
 * the message refusing a request that drops one, or null.
 */
export function droppedBookedDay(
  days: unknown,
  config: unknown,
  cities: CityInput[],
): string | null {
  const bookedEvents =
    TripPreferencesSchema.safeParse(
      (config as Record<string, unknown> | null)?.preferences,
    ).data?.fixedEvents ?? [];
  const requestedKeep = new Set(cities.flatMap((c) => c.keepDayIds));
  for (const day of (Array.isArray(days) ? days : []) as Record<
    string,
    unknown
  >[]) {
    const booked = requestedKeep.has(day.id as string)
      ? undefined
      : bookedEventOn(day, bookedEvents);
    if (booked)
      return `第 ${day.day} 天有固定行程（${bookedEventLabel(booked)}），不能移除`;
  }
  return null;
}

/**
 * Rebuilds the itinerary from a list of cities (each either kept-and-resized
 * or newly added), each with optional full-day locked attractions. Plans the
 * new days with Claude and Google; writes nothing. `logId` names the
 * itinerary in logs.
 */
export async function restructureItinerary(
  itineraryDays: unknown,
  itineraryConfig: unknown,
  cities: CityInput[],
  logId: string,
): Promise<RestructureResult> {
  const bookedEvents =
    TripPreferencesSchema.safeParse(
      (itineraryConfig as Record<string, unknown> | null)?.preferences,
    ).data?.fixedEvents ?? [];
  const days = (Array.isArray(itineraryDays) ? itineraryDays : []) as Record<
    string,
    unknown
  >[];
  const config = (itineraryConfig ?? {}) as Record<string, unknown>;
  const currency = (config.currency as string) ?? "EUR";
  // Stored config can predate a schema change — an unparseable value just
  // means "no form preferences", same as a trip generated without them.
  const storedPreferences = TripPreferencesSchema.safeParse(config.preferences);
  const preferences = storedPreferences.success
    ? storedPreferences.data
    : undefined;
  const budget = preferences?.budget as BudgetLevel | undefined;
  const freeText = (config.generatedWith as string) ?? "";
  const model = llmModel();
  // 國內 (domesticTrips.ts): rebuilt transit days stay on Taiwan's trains and the traveler's own car.
  const domestic =
    (config.flightInfo as { tripType?: string } | undefined)?.tripType ===
    "domestic";
  const preferenceIntent = {
    ...mergePreferenceIntent(
      preferences,
      await parsePreferenceIntent(freeText, model),
    ),
    ...(domestic ? { domestic: true } : {}),
  };

  const daysById = new Map(days.map((d) => [d.id as string, d]));
  const keptIds = new Set(cities.flatMap((c) => c.keepDayIds));
  const lastDay = days[days.length - 1];
  // The day flying home (restructureCities.ts returnDayOf, as the wizard sees it).
  const returnDay =
    lastDay && lastDay.isTransitDay !== true ? lastDay : undefined;
  const returnDayId = returnDay?.id as string | undefined;

  // The trip's 飲品 choice, so rebuilt meals keep the coffee/tea snack and 小酌.
  const mealPreferences = mealPreferencesOf(
    preferenceIntent,
    preferences?.drinks,
  );
  // New days are planned like a fresh trip's (cityStayDays.ts). Dates come
  // from where each day lands: a block starts after the cities before it.
  const fi = config.flightInfo as
    | {
        departureDate?: string;
        returnDate?: string;
        arrivalCity?: string;
        returnDepartureCity?: string;
      }
    | undefined;
  const totalAfter = cities.reduce((sum, c) => sum + c.targetDays, 0);
  const stay = stayContextOf({
    preferences,
    preferenceIntent,
    mealPreferences,
    budget,
    currency,
    model,
    departureDate: fi?.departureDate ?? "",
    returnDate: fi?.returnDate
      ? shiftDateString(fi.returnDate, totalAfter - days.length)
      : "",
    routeCityNames: cities.map((c) => c.name),
    tripAirports: [fi?.arrivalCity, fi?.returnDepartureCity].filter(
      (c): c is string => Boolean(c),
    ),
    // A booked event already on a kept day isn't placed again on a new one.
    fixedEvents: bookedEvents.filter(
      (e) =>
        !days.some((d) => keptIds.has(d.id as string) && bookedEventOn(d, [e])),
    ),
    campNightPlanned: days.some(
      (d) =>
        keptIds.has(d.id as string) &&
        String(
          (d.accommodation as { reason?: unknown } | null)?.reason ?? "",
        ).startsWith("露營"),
    ),
  });
  addMeals(
    stay.tripMeals,
    days.filter((d) => keptIds.has(d.id as string)).map((d) => d.meals),
  );
  await noteActivitiesDone(
    stay,
    days
      .filter((d) => keptIds.has(d.id as string))
      .flatMap((d) => (d.stops ?? []) as { placeId?: unknown }[])
      .flatMap((s) => (typeof s.placeId === "string" ? [s.placeId] : [])),
  );
  // Each block's first day (restructureLayout.ts).
  const blockStarts = blockStartDays(cities);

  const blocks = await Promise.all(
    cities.map((city, idx) =>
      buildCityBlock(
        city,
        idx,
        cities,
        daysById,
        config,
        currency,
        returnDayId,
        budget,
        preferenceIntent,
        mealPreferences,
        stay,
        blockStarts[idx],
      ),
    ),
  );
  // Transit days' empty meal slots, from the transit days they replaced and
  // the new cities' own picks — no search for them (#295).
  const breakfastsBeforeLeaving = new Map(
    cities.flatMap((city, idx) =>
      blocks[idx].breakfastBeforeLeaving
        ? [[city.name, blocks[idx].breakfastBeforeLeaving] as const]
        : [],
    ),
  );
  const rawFinalDays = fillTransitMeals(
    blocks.flatMap((block) => block.days),
    days,
    breakfastsBeforeLeaving,
  );

  // The day flying home closes the trip in whichever city is last now, even
  // when its own city moved or was removed (#420). Moved to another city, its
  // places and restaurants were the old city's, so they go (returnDayIn).
  const newLastCity = cities[cities.length - 1];
  if (returnDay && newLastCity) {
    rawFinalDays.push(
      returnDay.waypointCity === newLastCity.name
        ? returnDay
        : returnDayIn(returnDay, newLastCity.name),
    );
  }

  const finalDays = rawFinalDays.map((d, i) => ({ ...d, day: i + 1 }));
  // Days the rebuild left out go to the trash: those not kept, and a kept
  // day a city had no room for after all. A replaced transit day doesn't —
  // a new one describes the same move.
  const finalIds = new Set(
    finalDays.map((d) => (d as Record<string, unknown>).id as string),
  );
  const discardedDays = days.filter(
    (d) =>
      !finalIds.has(d.id as string) &&
      (!keptIds.has(d.id as string) || d.isTransitDay !== true),
  );

  const dayDelta = finalDays.length - days.length;
  const flightInfo = config.flightInfo as Record<string, unknown> | undefined;
  // totalDays is re-synced every restructure regardless of dayDelta, since
  // it can already be stale from a past restructure that grew/shrank the
  // trip before this fix existed (dayDelta===0 here wouldn't otherwise
  // touch it).
  const updatedConfig = {
    ...config,
    totalDays: finalDays.length,
    ...(dayDelta !== 0 && typeof flightInfo?.returnDate === "string"
      ? {
          flightInfo: {
            ...flightInfo,
            returnDate: shiftDateString(flightInfo.returnDate, dayDelta),
          },
        }
      : {}),
  };

  const warnings: string[] = [];
  for (const d of finalDays as Record<string, unknown>[]) {
    const dayNum = d.day as number;
    const isLast = dayNum === finalDays.length;
    if (!isLast && !d.accommodation) {
      warnings.push(`第 ${dayNum} 天缺少住宿`);
    }
    if (
      d.isTransitDay !== true &&
      !d.isLocked &&
      Array.isArray(d.stops) &&
      d.stops.length === 0 &&
      // Left empty on purpose (留白); a new day never is.
      !(preferences?.leaveGaps && daysById.has(d.id as string))
    ) {
      warnings.push(`第 ${dayNum} 天（${d.theme}）沒有任何景點`);
    }
  }
  warnings.push(...mustSeeLeftOut(cities, finalDays));
  if (warnings.length > 0) {
    console.warn("[Restructure] saved with issues:", logId, warnings);
  }

  return {
    days: finalDays,
    config: updatedConfig,
    discarded: discardedDays.map((d) => ({
      originalIndex: days.findIndex((dd) => dd.id === d.id),
      day: d,
    })),
    addedDayCount:
      finalDays.length -
      days.filter((d) => finalIds.has(d.id as string)).length,
    warnings,
  };
}
