import { z } from "zod";
import { LlmToolError } from "@/lib/llm";
import { dayDate } from "@/lib/chat/context";
import { MEAL_LABELS } from "@/lib/mealRepeats";
import { isClosedOn } from "@/lib/osm/openingHours";
import { cuisineLabel, openingHoursLines } from "@/lib/osm/placeDetails";
import { isTransitStop } from "@/lib/transitStop";
import { MEAL_TYPES } from "@/types/itinerary";

// PLAN-012 (ADR-0036): what an OpenStreetMap trip's chat may tell about one
// place, from the fields the stop, meal or stay was saved with. It never
// reads the place file: what the model says matches what the page shows.
// The name and website are left out: places stay 「第N天第K站」 to the model,
// and a reply never carries a link. Whether the place is open that day is
// worked out here, not by the model, from the trip's own date.

/** Said with any opening hours: OSM doesn't know public holidays (#510). */
export const HOLIDAY_NOTE = "國定假日與臨時休館可能不同，以現場為準";

/** What a place without a single fact gets. */
export const NO_PLACE_FACTS = "這個地點沒有營業時間、料理或介紹的資料";

export const GetPlaceInput = z.object({
  dayNumber: z.number().int().describe("第幾天，從 1 開始"),
  item: z
    .enum(["stop", "meal", "lodging"])
    .describe(
      "要查的是第幾站（stop）、某一餐（meal），還是那天的住宿（lodging）",
    ),
  stopNumber: z
    .number()
    .int()
    .nullable()
    .describe("item 是 stop 時填第幾站，從 1 開始；其他填 null"),
  meal: z
    .enum(MEAL_TYPES)
    .nullable()
    .describe("item 是 meal 時填哪一餐；其他填 null"),
});
export type GetPlaceInput = z.infer<typeof GetPlaceInput>;

type Rec = Record<string, unknown>;

function rec(value: unknown): Rec | undefined {
  return value && typeof value === "object" ? (value as Rec) : undefined;
}

function text(r: Rec, key: string): string | undefined {
  const v = r[key];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

/**
 * The facts lines of a saved place, or null when it has none. `date` is the
 * trip day to say the place is open or closed on; null leaves that out.
 */
function factLines(place: Rec, date: string | null): string[] | null {
  const lines: string[] = [];
  const description = text(place, "description");
  if (description) lines.push(`介紹：${description}`);
  const cuisine = text(place, "cuisine");
  if (cuisine) lines.push(`料理：${cuisineLabel(cuisine)}`);
  const hours = text(place, "openingHours");
  if (hours) {
    lines.push(`營業時間：${openingHoursLines(hours).join("；")}`);
    if (date !== null) {
      const closed = date ? isClosedOn(hours, date) : undefined;
      lines.push(
        closed === undefined
          ? "行程這一天有沒有營業：看不懂營業時間的寫法，不確定"
          : `行程這一天（${date}）：${closed ? "公休" : "有營業"}`,
      );
    }
    lines.push(HOLIDAY_NOTE);
  }
  return lines.length ? lines : null;
}

/**
 * The tool result for one place of the trip. Throws LlmToolError for a
 * place the trip doesn't have, so the model can correct itself.
 */
export function placeFacts(
  days: unknown,
  departureDate: string,
  input: GetPlaceInput,
): string {
  const all = Array.isArray(days) ? days : [];
  const day = rec(all[input.dayNumber - 1]);
  if (!day)
    throw new LlmToolError(
      `沒有第${input.dayNumber}天，這趟行程共 ${all.length} 天`,
    );
  const date = dayDate(departureDate, input.dayNumber - 1);
  const where = `第${input.dayNumber}天`;

  if (input.item === "stop") {
    const stops = Array.isArray(day.stops) ? day.stops : [];
    const n = input.stopNumber;
    const stop = n ? rec(stops[n - 1]) : undefined;
    if (!n || !stop)
      throw new LlmToolError(
        `${where}沒有第${n ?? "?"}站，這天共 ${stops.length} 站`,
      );
    const label = `${where}第${n}站`;
    if (isTransitStop(stop, day)) return `${label}是城市間交通，沒有地點資料`;
    if (stop.fixedEvent) return `${label}是旅客預訂的固定行程，沒有地點資料`;
    return [label, ...(factLines(stop, date) ?? [NO_PLACE_FACTS])].join("\n");
  }

  if (input.item === "meal") {
    if (!input.meal)
      throw new LlmToolError("item 是 meal 時要填 meal（哪一餐）");
    const label = `${where}${MEAL_LABELS[input.meal]}`;
    const meal = rec(rec(day.meals)?.[input.meal]);
    if (!meal) throw new LlmToolError(`${label}沒有排`);
    if (meal.fixedEvent) return `${label}是旅客預訂的固定行程，沒有地點資料`;
    return [label, ...(factLines(meal, date) ?? [NO_PLACE_FACTS])].join("\n");
  }

  const label = `${where}的住宿`;
  const stay = rec(day.accommodation);
  if (!stay || !text(stay, "name"))
    throw new LlmToolError(`${where}沒有排住宿`);
  // A stay is about the nights, not a day's visit: no open-that-day line.
  return [label, ...(factLines(stay, null) ?? [NO_PLACE_FACTS])].join("\n");
}
