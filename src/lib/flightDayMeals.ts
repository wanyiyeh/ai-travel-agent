import { MEAL_MINUTE } from "@/lib/mealLodgingPicks";
import type { MealType } from "@/types/itinerary";

// A traveler who reaches the city a little after a meal's usual time still
// has it: in town by 13:00, lunch is at 13:00.
const LATE_MEAL_GRACE_MINUTES = 60;

type Meals = Record<string, unknown>;

const mealMinutes = (breakfastMinute: number) =>
  Object.entries({ ...MEAL_MINUTE, breakfast: breakfastMinute }) as [
    MealType,
    number,
  ][];

/** The meals over by the time the traveler is in the city on the arrival day (#697). */
export function mealsBeforeArrival(
  dayStartMinute: number,
  breakfastMinute: number = MEAL_MINUTE.breakfast,
): ReadonlySet<MealType> {
  return new Set(
    mealMinutes(breakfastMinute)
      .filter(([, minute]) => minute + LATE_MEAL_GRACE_MINUTES < dayStartMinute)
      .map(([meal]) => meal),
  );
}

/** The meals that come once the traveler has left for the airport on the return day (#697). */
export function mealsAfterLeaving(
  cutoffMinute: number,
  breakfastMinute: number = MEAL_MINUTE.breakfast,
): ReadonlySet<MealType> {
  return new Set(
    mealMinutes(breakfastMinute)
      .filter(([, minute]) => minute >= cutoffMinute)
      .map(([meal]) => meal),
  );
}

/** A day's meals without the `missed` ones, whose slots stay empty. */
export function withoutMeals(
  meals: Meals | undefined,
  missed: ReadonlySet<MealType>,
): Meals {
  return Object.fromEntries(
    Object.entries(meals ?? {}).filter(
      ([meal]) => !missed.has(meal as MealType),
    ),
  );
}
