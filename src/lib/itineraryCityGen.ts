import {
  mockDayStopsReply,
  mockMealsAndLodgingReply,
  mockTransitDayStopsReply,
  mockTransitPlanReply,
} from "@/lib/mockAi";
import { generateObject, llmModel } from "@/lib/llm";
import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";
import { z } from "zod";
import { getCityCenter, sightAreasFor } from "@/lib/placesTextSearch";
import {
  fetchNearbyPlaceCandidates,
  fetchLodgingCandidates,
  fetchLuxuryRestaurants,
  getMealPlaceTypes,
  searchTextCandidates,
  type BudgetLevel,
  type PlaceCandidate,
  type PlaceDetail,
  type TypeMatch,
} from "@/lib/fetchCityRestaurants";
import {
  byBreakfastHours,
  hasAnyCandidates,
  MEAL_MINUTE,
  pickAccommodation,
  pickHistoryAfter,
  pickMeals,
  type MealLodgingPools,
} from "@/lib/mealLodgingPicks";
import { fetchFullOsmPool } from "@/lib/osm/fullPool";
import { placeCandidatesToStopCandidates } from "@/lib/scheduler/placeCandidatesToStopCandidates";
import {
  scoreCandidate,
  type StopCandidate,
} from "@/lib/scheduler/selectAndOrderStops";
import {
  distributeStopsPerDay,
  fillShortDays,
  partitionCandidatesWithSeeds,
} from "@/lib/scheduler/partitionCandidatesByDay";
import {
  buildDaySkeleton,
  type SkeletonStop,
} from "@/lib/scheduler/buildDaySkeleton";
import {
  computeDepartureDayBudget,
  stopsBeforeCutoff,
} from "@/lib/scheduler/departureDayBudget";
import { estimateStopCapacity } from "@/lib/scheduler/stopCapacity";
import {
  LAST_STOP_NOTE,
  buildStopCopy,
  type StopCopy,
} from "@/lib/skeletonCopy";
import {
  NEUTRAL_PREFERENCE_INTENT,
  type PreferenceIntent,
} from "@/lib/schemas";
import {
  getDistancesForStopPairs,
  pickModeForDistance,
  describeTransport,
  modePickerFor,
} from "@/lib/distanceMatrix";
import { forSoloTraveler, nearStationFirst } from "@/lib/soloTravel";
import { haversineKm } from "@/lib/geo";
import { rideCityName } from "@/lib/regionCities";
import { findHotSpringLodging, isHotSpringStay } from "@/lib/domesticInterests";
import { crossingBetween, isIslandCity, islandNamed } from "@/lib/islandGroups";
import { isBloomOutOfSeason } from "@/lib/bloomSeasons";
import { notVisited, withoutSamePlace } from "@/lib/samePlace";
import {
  findPetFriendlyLodging,
  findPetFriendlyRestaurants,
  noPetLodging,
} from "@/lib/petFriendly";
import { estimateAttractionCost } from "@/lib/priceLevelCost";
import { isFoodPlace } from "@/lib/foodPlace";
import { getTwdRates } from "@/lib/exchangeRate";
import { rankMainMealsByBudget } from "@/lib/mealBudget";
import {
  fitsCafeMealSlot,
  fitsMainMeal,
  splitCafePool,
} from "@/lib/cafeMealSlots";
import { stayAreaFor } from "@/lib/stayAreas";
import {
  DRINKS,
  DRINK_MIN_RATING,
  NIGHTCAP_TYPES,
  barsFirst,
  interleave,
  isNightcapPlace,
  selectDrinkPlaces,
  type DrinkChoice,
  type DrinkKey,
} from "@/lib/drinkPlaces";
import {
  exposureOf,
  indoorFirstPool,
  isNotADaytimeSight,
} from "@/lib/indoorOutdoor";
import type { DayConditions } from "@/lib/dayConditions";
import { dateOfTripDay, type DayFixedEvents } from "@/lib/fixedEvents";
import { RETURN_CAR_MINUTES } from "@/lib/carRental";
import {
  THEMES,
  dayThemeKeys,
  interestWeightsOf,
  isCoreOfTheme,
  isOnTheme,
  popularSlots,
  themesOf,
  type ThemeKey,
} from "@/lib/dayThemes";
import {
  dietPromptLine,
  dietRequiredTypes,
  excludeByDiet,
} from "@/lib/dietaryFilter";
import { TRANSIT_STOP_KIND, withoutZeroFare } from "@/lib/transitStop";
import type { PlaceSource } from "@/lib/placeSource";
import {
  requestPlaceSource,
  requestPlaceSourceAssumingKey,
} from "@/lib/requestSources";
import { osmFieldsOf } from "@/lib/placeStorage";
import { isClosedOn, isOpenAt } from "@/lib/osm/openingHours";
import { DISTRICT_TYPE } from "@/lib/osm/placeTypes";
import { claudeSightScore } from "@/lib/osm/ranking";
import { estimateLeg } from "@/lib/estimateTravelTimeSource";
import {
  typicalStopMinutes,
  type FixedBlock,
  type Pace,
} from "@/lib/scheduler/assignTimeSlots";
import { getsDayFirst, parkStayMinutes } from "@/lib/parkStay";

/**
 * Whether the place behind a stop is closed all of `date` by its OSM
 * opening_hours (ADR-0033). False when that isn't known: no date, a Google
 * place (no opening hours) or hours outside the parser's subset.
 */
/** At most one district a day (ADR-0034): partitionCandidatesByDay's onePerDay. */
function isDistrictStop(
  candidateById: Map<string, PlaceCandidate>,
  c: StopCandidate,
): boolean {
  return candidateById.get(c.id)?.types?.includes(DISTRICT_TYPE) === true;
}

function closedOnDate(
  candidateById: Map<string, PlaceCandidate>,
  c: StopCandidate,
  date: string | undefined,
): boolean {
  return (
    date !== undefined &&
    isClosedOn(candidateById.get(c.id)?.openingHours, date) === true
  );
}

/**
 * Whether the day has an unbroken stretch for a long stay (stayMinutes). Any
 * other stop passes: the day is trimmed to what fits.
 */
function hasTimeForStay(
  stayMinutes: number | undefined,
  dayStartMinute: number,
  dayEndMinute: number,
  blocks: readonly FixedBlock[],
): boolean {
  if (!stayMinutes) return true;
  let from = dayStartMinute;
  for (const b of [...blocks].sort((x, y) => x.startMinute - y.startMinute)) {
    if (b.startMinute - from >= stayMinutes) return true;
    from = Math.max(from, b.endMinute);
  }
  return dayEndMinute - from >= stayMinutes;
}

/** How finely noTimeOnDate tries the day's start times. */
const VISIT_START_STEP_MINUTES = 15;

/**
 * Closed on `date`, or open too briefly for a whole visit in the day's hours,
 * which buildDaySkeleton would drop: 胡志明紀念堂 shuts at 10:30 on weekdays,
 * so a day from 09:00 never has it, and what's around it was planned there
 * without it (#656).
 */
function noTimeOnDate(
  candidateById: Map<string, PlaceCandidate>,
  c: StopCandidate,
  date: string | undefined,
  pace: Pace,
  dayStartMinute: number,
  dayEndMinute: number,
): boolean {
  if (closedOnDate(candidateById, c, date)) return true;
  const closedAt = closedAtOn(candidateById, date);
  if (!closedAt || !candidateById.get(c.id)?.openingHours) return false;
  const stay = c.stayMinutes ?? typicalStopMinutes(c.type, pace);
  for (
    let start = dayStartMinute;
    start + stay <= dayEndMinute;
    start += VISIT_START_STEP_MINUTES
  )
    if (!closedAt(c, start) && !closedAt(c, start + stay - 1)) return false;
  return true;
}

/**
 * For buildDaySkeleton: whether the place behind a stop is closed at a
 * minute of `date` by its OSM opening_hours (ADR-0033), false when that isn't
 * known. Undefined without a date, so the day is planned as before.
 */
function closedAtOn(
  candidateById: Map<string, PlaceCandidate>,
  date: string | undefined,
): ((c: StopCandidate, minute: number) => boolean) | undefined {
  if (date === undefined) return undefined;
  return (c, minute) =>
    isOpenAt(candidateById.get(c.id)?.openingHours, date, minute) === false;
}

/**
 * The pool without places closed on `date`, when enough are left for the
 * `needed` stops; otherwise the whole pool, rather than a short day.
 */
function withoutClosedOn(
  pool: StopCandidate[],
  needed: number,
  candidateById: Map<string, PlaceCandidate>,
  date: string | undefined,
): StopCandidate[] {
  const open = pool.filter((c) => !closedOnDate(candidateById, c, date));
  return open.length >= needed ? open : pool;
}

// Reply shapes of the calls where the model names places itself (each
// prompt describes the same fields).
// City names can be typed by the traveler (restructure), so they ride in the
// user message as tagged data, never in a system prompt (untrustedInput.ts).
// The day counts, also from the request there, ride in the user message too:
// a system prompt holds only our own text.
function transitCities(fromCity: string, toCity: string): string {
  return `出發城市：\n${wrapUntrusted(rideCityName(fromCity) || "出發地")}\n目的地城市：\n${wrapUntrusted(rideCityName(toCity))}`;
}

// The model filled the ride's description with made-up place names
// (「沖繩市（舊地名古宇利沖繩市）」, #734). Told to leave out only what it wasn't
// sure of, it still offered a city monorail for 名護 and the wrong highway, so
// no route at all. Shared by both transit prompts.
const RIDE_TEXT_RULE = `
- 交通的名稱與描述只寫交通工具、大約多久，以及需要旅客確認的班次；不寫走哪條路、經過哪裡，不寫地名的由來、舊名或別名，不介紹沿途風景；不確定的站名不寫
- 只寫一種走法，不列替代選項，必須真的能從出發城市到目的地城市；需要轉乘時寫出轉乘的交通工具；只在市區內行駛的電車、單軌、地鐵不能用來往返兩個城市
- 交通的出發地與目的地用使用者訊息裡的城市名稱，不換成其他城市`;

function cityLine(cityName: string): string {
  return `城市：\n${wrapUntrusted(cityName)}`;
}

const LlmStopSchema = z.object({
  name: z.string(),
  description: z.string(),
  duration_minutes: z.number(),
  time_of_day: z.enum(["morning", "afternoon", "evening"]),
  transport_from_prev: z.string(),
  estimated_cost: z.number(),
});
export const TransitDayStopsReplySchema = z.object({
  stops: z.array(LlmStopSchema),
});
export const TransitPlanReplySchema = z.object({
  transitStop: LlmStopSchema,
  arrivalTime: z.string(),
});
export const DayStopsReplySchema = z.object({
  days: z.array(z.object({ stops: z.array(LlmStopSchema) })),
});
const LlmMealSchema = z.object({
  name: z.string(),
  description: z.string(),
  estimated_cost: z.number(),
});
export const MealsAndLodgingReplySchema = z.object({
  accommodation: z.object({ name: z.string(), area: z.string() }),
  meals: z.array(
    z.object({
      breakfast: LlmMealSchema,
      lunch: LlmMealSchema,
      dinner: LlmMealSchema,
      snack: LlmMealSchema,
    }),
  ),
});

// Shared AI-generation helpers for building out a city's worth of itinerary
// content (transit day, sightseeing days, accommodation + meals). Used by the
// restructure endpoint to generate new-city content without duplicating
// these prompts.

// Falls back to this pure-LLM implementation whenever the rule-engine path
// (generateTransitDayStopsViaScheduler, below) can't produce a real arrival-
// city candidate pool (see plan/hybrid-rule-engine-scheduling.md Phase 4).
async function generateTransitDayStopsWithLLM(
  fromCity: string,
  toCity: string,
  currency: string,
): Promise<Array<Record<string, unknown>>> {
  const reply = await generateObject({
    system: `你是專業的旅遊規劃專家。請為旅行者規劃一個從出發城市前往目的地城市的移動日行程（兩個城市名稱在使用者訊息裡）。

【重要】請先評估兩城市之間的實際地理距離與交通時間，再規劃行程（涵蓋各大洲的城市對，依實際距離判斷，不要只套用單一地區的直覺）：
- 短程（車程＜90 分鐘，如大阪→京都 30min、東京→橫濱 30min、布拉格→布拉迪斯拉發 1hr）：抵達後幾乎是一整個白天都空著，務必安排 2-4 個抵達城市的真實熱門景點填滿下午（甚至傍晚），不可只寫「入住/晚餐」帶過
- 中程（車程 90 分鐘－4 小時，如維也納→布達佩斯 2.5hr、大阪→廣島 1.5hr）：抵達後仍有半天，安排 1-2 個抵達城市的真實景點；若抵達已近傍晚則僅安排晚餐
- 長程（車程＞4 小時或需過夜，如布達佩斯→捷克克魯姆洛夫 8-11hr）：交通佔全天，抵達已是傍晚甚至深夜，不安排觀光，只需 Check-in 或附近晚餐

抵達時間必須用「出發時間＋交通 stop 的 duration_minutes」實際推算，不可憑感覺寫「已是下午/晚上」——如果推算出抵達時間是上午或中午，就必須安排下午的真實景點，不能用长程模板的措辭。

回傳嚴格的 JSON 格式（不要其他文字）：
{
  "stops": [
    {
      "name": "景點或活動名稱（繁體中文）",
      "description": "描述（繁體中文，1-2 句話）",
      "duration_minutes": 60,
      "time_of_day": "morning",
      "transport_from_prev": "步行約 10 分鐘",
      "estimated_cost": 0
    }
  ]
}

規則：
- 依序為：
  1. ${fromCity ? `出發城市出發前早晨微行程（車站附近早餐或快速景點，09:30 前完成，time_of_day: "morning"）` : `出發準備（time_of_day: "morning"）`}
  2. 交通本身（須填入真實交通工具、實際出發/抵達時間、正確車程時數，duration_minutes 必須反映真實車程）
  3. 抵達後活動（依上方短/中/長程規則決定要安排幾個真實景點，短程至少 2 個，中程 1-2 個，長程 1 個 check-in/晚餐）
- 除了短程規則要求的多個景點外，總 stop 數不設死上限，依實際可安排內容決定
- time_of_day 只能是 "morning"、"afternoon"、"evening" 之一
- duration_minutes 為整數（分鐘），交通 stop 必須填入真實車程分鐘數
- transport_from_prev 必須包含預估時間，例如「步行約 10 分鐘」、「搭乘計程車約 15 分鐘」，不可只寫交通方式（如「步行」、「火車」）
- estimated_cost 為 ${currency} 整數，免費填 0
- 所有地點必須真實存在${RIDE_TEXT_RULE}${UNTRUSTED_INPUT_RULE}`,
    user: `${transitCities(fromCity, toCity)}\n請規劃這段移動日行程。`,
    schema: TransitDayStopsReplySchema,
    mock: () => mockTransitDayStopsReply(fromCity, toCity),
  });

  return reply.stops.map((s) => ({ ...s, id: crypto.randomUUID() }));
}

// 國內 (domesticTrips.ts): Taiwan's own trains and buses, the traveler's own car.
const DOMESTIC_TRANSIT_RULE = `

【台灣國內旅遊】城市之間用高鐵、台鐵或客運（西部城市之間優先高鐵），自駕就是開旅客自己的車；
去離島（澎湖、金門、馬祖、綠島、蘭嶼、小琉球）要搭飛機或船，transitStop 寫清楚從哪個機場或港口出發，提醒出發前確認航班、船班。
estimated_cost 用新台幣。`;
const DOMESTIC_DRIVE_RULE = `

【旅客開自己的車】城市之間開車，transitStop 寫「開車前往○○」，不用租車、取車或還車。`;

// No morning stops before the ride: the model named them itself, so they had
// no place behind them, and breakfast now comes from the city's own meal
// picks instead (ADR-0009).
type TransitPlan = {
  transitStop: Record<string, unknown>;
  arrivalMinute: number;
};

const DEFAULT_ARRIVAL_MINUTE = 14 * 60;

// Shared by planTransitDay's arrivalTime and generateDepartureDayStops'
// returnDepartureTime — both parse the same "HH:MM" shape the LLM/FlightInfo
// give, just with different fallback defaults.
export function parseTimeString(raw: unknown, fallbackMinute: number): number {
  if (typeof raw !== "string") return fallbackMinute;
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallbackMinute;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return fallbackMinute;
  return hour * 60 + minute;
}

/**
 * Narrower LLM call for a transit day: keeps the real-world-knowledge parts
 * an LLM is actually needed for (inter-city distance/mode judgment — no
 * rule-engine data source covers flights/trains across countries, unlike the
 * short intra-day hops distanceMatrix.ts handles) but stops asking it to
 * invent named arrival-city attractions. Returns null on any parse failure
 * so the caller falls back to the full pure-LLM implementation.
 */
// 自駕: the move between cities is a drive in the rental car, not a train.
const SELF_DRIVE_TRANSIT_RULE = `

【旅客自駕】旅客在當地租車，城市之間開車移動，不搭火車或巴士：transitStop 寫成「開車前往○○」，
transport_from_prev 寫開車時間，arrivalTime 依開車時間推算。`;

// Getting to the pier and on board, as for a boat day out (islandDayTrips.ts).
const ISLAND_BOARDING_MINUTES = 30;

/** An island hop's transit day: the morning boat, then the day on the new island. */
export function islandHopPlan(
  fromCity: string,
  toCity: string,
  dayStartMinute: number,
): TransitPlan | null {
  const crossing = crossingBetween(fromCity, toCity);
  if (!crossing) return null;
  const from = islandNamed(fromCity)?.name ?? fromCity;
  const to = islandNamed(toCity)?.name ?? toCity;
  const minutes = ISLAND_BOARDING_MINUTES + crossing.minutes;
  return {
    transitStop: {
      id: crypto.randomUUID(),
      kind: TRANSIT_STOP_KIND,
      name: `從${from}前往${to}`,
      description: `${crossing.how}約 ${crossing.minutes} 分（估計）。出發前確認船班，會依季節和海象調整${
        crossing.infrequent ? "；船班少，也先確認回程的船" : ""
      }`,
      duration_minutes: minutes,
      time_of_day: "morning",
    },
    arrivalMinute: dayStartMinute + minutes,
  };
}

/**
 * What a day's weather does to its schedule, as on a sightseeing day
 * (generateDayStopsViaScheduler): a rainy month scores indoor places up, a
 * hot one keeps outdoor places off midday, and outdoor places go before
 * sunset. The transit and return days had none of it. An indoor-first
 * traveler's own outdoor rule (shelterFor) is spread after this and wins.
 */
function weatherOptions(
  conditions: DayConditions | undefined,
  interestWeights: Record<string, number>,
  candidateById: Map<string, PlaceCandidate>,
): {
  interestWeights: Record<string, number>;
  isOutdoor?: (c: { id: string }) => boolean;
  sunsetMinute?: number;
  isOutdoorInDark?: (c: { id: string }) => boolean;
} {
  const outdoorOf = (c: { id: string }) =>
    exposureOf(candidateById.get(c.id)?.types) === "outdoor";
  return {
    interestWeights: conditions?.rainy
      ? withIndoorBoost(interestWeights)
      : interestWeights,
    ...(conditions?.hot ? { isOutdoor: outdoorOf } : {}),
    ...(conditions
      ? { sunsetMinute: conditions.sunsetMinute, isOutdoorInDark: outdoorOf }
      : {}),
  };
}

async function planTransitDay(
  fromCity: string,
  toCity: string,
  currency: string,
  model: string,
  selfDrive = false,
  domestic = false,
): Promise<TransitPlan | null> {
  try {
    const reply = await generateObject({
      model,
      system: `你是專業的旅遊規劃專家。請為旅行者規劃一個從出發城市前往目的地城市的移動日行程裡「交通本身」的部分，並推算抵達時間（兩個城市名稱在使用者訊息裡）。

【重要】請先評估兩城市之間的實際地理距離與交通時間（涵蓋各大洲的城市對，依實際距離判斷，不要只套用單一地區的直覺）：
- 短程（車程＜90 分鐘，如大阪→京都 30min、東京→橫濱 30min、布拉格→布拉迪斯拉發 1hr）
- 中程（車程 90 分鐘－4 小時，如維也納→布達佩斯 2.5hr、大阪→廣島 1.5hr）
- 長程（車程＞4 小時或需過夜，如布達佩斯→捷克克魯姆洛夫 8-11hr）

抵達時間（arrivalTime）必須用「出發時間＋交通時長」實際推算，不可憑感覺。${selfDrive ? (domestic ? DOMESTIC_DRIVE_RULE : SELF_DRIVE_TRANSIT_RULE) : ""}${domestic ? DOMESTIC_TRANSIT_RULE : ""}

回傳嚴格的 JSON 格式（不要其他文字）：
{
  "transitStop": {
    "name": "交通方式名稱（例如「搭乘新幹線前往京都」）",
    "description": "描述（繁體中文，1-2 句話）",
    "duration_minutes": 90,
    "time_of_day": "morning",
    "transport_from_prev": "搭乘新幹線約 1 小時30分",
    "estimated_cost": 0
  },
  "arrivalTime": "14:30"
}

規則：
- transitStop：交通本身，須填入真實交通工具、正確車程時數，duration_minutes 必須反映真實車程，transport_from_prev 必須包含預估時間（例如「搭乘新幹線約 1 小時30分」），不可只寫交通方式
- arrivalTime："HH:MM" 格式的 24 小時制時間，代表抵達目的地城市後可以開始活動的時間
- time_of_day 只能是 "morning"、"afternoon"、"evening" 之一
- estimated_cost 為 ${currency} 整數：每人單程票價，開車則是油錢與過路費；城市之間的交通不會免費，不可以填 0，不確定時依距離估算${RIDE_TEXT_RULE}${UNTRUSTED_INPUT_RULE}`,
      user: `${transitCities(fromCity, toCity)}\n請規劃這段移動日的「交通」部分，並推算抵達時間。`,
      schema: TransitPlanReplySchema,
      mock: () => mockTransitPlanReply(fromCity, toCity),
    });

    return {
      transitStop: withoutZeroFare({
        ...reply.transitStop,
        id: crypto.randomUUID(),
        kind: TRANSIT_STOP_KIND,
      }),
      arrivalMinute: parseTimeString(reply.arrivalTime, DEFAULT_ARRIVAL_MINUTE),
    };
  } catch (err) {
    console.warn("[planTransitDay] falling back to LLM:", err);
    return null;
  }
}

/**
 * Rule-engine path for generateTransitDayStops (plan/hybrid-rule-engine-scheduling.md
 * Phase 4): keeps the LLM's distance/transport-mode judgment (planTransitDay,
 * above) but replaces its invented arrival-city attractions with a real
 * candidate pool run through the same buildDaySkeleton/buildStopCopy
 * pipeline as generateDayStopsViaScheduler. Returns null on any failure (LLM
 * parse failure, no city center, no candidates) so the caller falls back to
 * the full pure-LLM implementation for this transit day.
 */
async function generateTransitDayStopsViaScheduler(
  fromCity: string,
  toCity: string,
  currency: string,
  budget: BudgetLevel | undefined,
  preferenceIntent: PreferenceIntent,
  lockedPlaceIds: string[],
  fixed: DayFixedEvents,
  conditions?: DayConditions,
  date?: string,
  leaveGaps = false,
  fullDaysAfter?: number,
): Promise<Array<Record<string, unknown>> | null> {
  try {
    // Between two islands of 馬祖 or 澎湖, the boat from the group's data:
    // asked, the LLM wrote 「從福澳港搭渡輪前往南竿」 from 南竿 itself.
    const plan =
      islandHopPlan(fromCity, toCity, dayStartFor(preferenceIntent)) ??
      (await planTransitDay(
        fromCity,
        toCity,
        currency,
        llmModel(),
        preferenceIntent.selfDrive,
        preferenceIntent.domestic,
      ));
    if (!plan) return null;
    if (leaveGaps)
      return [
        plan.transitStop,
        ...(await eventStopsWithLegs(
          fixed,
          currency,
          preferenceIntent,
          toCity,
        )),
      ];

    // How many arrival-city stops fit is clock arithmetic from the arrival
    // time, same as a sightseeing day — not a count the LLM guesses. Checked
    // with no candidate types first so a late arrival skips the Places call.
    const pace = preferenceIntent.pace ?? "moderate";
    const fixedBlocks = fixed.map((e) => e.block);
    const dayEndMinute = dayEndFor(preferenceIntent);
    const capacityFor = (candidateTypes: (string | undefined)[]) =>
      estimateStopCapacity({
        pace,
        dayStartMinute: plan.arrivalMinute,
        dayEndMinute,
        candidateTypes,
        fixedBlocks,
      });
    if (capacityFor([]) === 0) {
      return [plan.transitStop, ...fixedEventStopsOnly(fixed)];
    }

    const placeSource = requestPlaceSourceAssumingKey();
    const coords = await getCityCenter(toCity, placeSource);
    if (!coords) return null;

    const places = await fetchCitySights(toCity, coords, placeSource);
    if (places.length === 0) return null;

    const lockedIds = new Set(lockedPlaceIds);
    const visited = places.filter((p) => lockedIds.has(p.placeId));
    const pool = await withSupplementalAttractions(
      coords,
      placeSource,
      places.filter((p) => !lockedIds.has(p.placeId)),
      lockedIds,
      capacityFor([]),
      visited,
    );
    const converted = placeCandidatesToStopCandidates(pool);
    const { candidateById } = converted;
    const candidates = converted.candidates.filter((c) =>
      hasTimeForStay(
        c.stayMinutes,
        plan.arrivalMinute,
        dayEndMinute,
        fixedBlocks,
      ),
    );
    if (candidates.length === 0) return null;

    const shelter = shelterFor(preferenceIntent, candidateById);
    const interestWeights = shelter.weights(
      interestWeightsOf(preferenceIntent.interestBoost),
    );
    const count = capacityFor(candidates.map((c) => c.type));
    // The arrival stops bend to the weather like a sightseeing day's (dayConditions.ts).
    const weather = weatherOptions(conditions, interestWeights, candidateById);

    // Picked like one sightseeing day: no two stops more than DAY_APART_KM
    // apart, and topped up around the first one when short. Back from 箱根, an intensive
    // day's 6 arrival stops went 皇居 → 台場 → 東京巨蛋 → 合羽橋 → teamLab
    // Planets → 東京鐵塔, up to 8.7km a leg (plan/attraction-candidate-pool.md).
    // With `landmark`, the day starts from it instead.
    const sheltered = shelter.pool(candidates, count);
    const planArrival = async (
      landmark?: StopCandidate,
    ): Promise<SkeletonStop[]> => {
      const firstPass = partitionCandidatesWithSeeds(
        sheltered,
        [count],
        weather.interestWeights,
        coords,
        {
          ...(landmark
            ? {
                themes: [
                  {
                    onTheme: (c: StopCandidate) => c.id === landmark.id,
                    themeCount: 1,
                  },
                ],
              }
            : {}),
          maxApartKm: DAY_APART_KM,
          closedOn: (c) => closedOnDate(candidateById, c, date),
          onePerDay: (c) => isDistrictStop(candidateById, c),
          ...nearRulesFor(placeSource),
          elsewhere: visited,
        },
      );
      let [arrivalGroup] = firstPass.days;
      const [seed] = firstPass.seeds;
      if (seed && arrivalGroup.length < count) {
        const aroundSeed = await placesAroundSeeds(
          [seed],
          placeSource,
          new Set([...candidateById.keys(), ...lockedIds]),
          [...pool, ...visited],
          conditions ? [conditions.month] : [],
        );
        if (aroundSeed.length > 0) {
          const extra = placeCandidatesToStopCandidates(aroundSeed);
          for (const [id, place] of extra.candidateById)
            candidateById.set(id, place);
          [arrivalGroup] = fillShortDays(
            firstPass.days,
            firstPass.seeds,
            [count],
            shelter.pool(extra.candidates, count - arrivalGroup.length),
            weather.interestWeights,
            {
              maxApartKm: DAY_APART_KM,
              closedOn: (c) => closedOnDate(candidateById, c, date),
              onePerDay: (c) => isDistrictStop(candidateById, c),
              ...nearRulesFor(placeSource),
              elsewhere: visited,
            },
          );
        }
      }

      return withinDayEnd(
        buildDaySkeleton(arrivalGroup, {
          count: arrivalGroup.length,
          pace,
          dayStartMinute: plan.arrivalMinute,
          dayEndMinute,
          ...weather,
          // The lodging isn't picked yet when the transit day is planned (it
          // runs alongside meal/lodging generation), so score from the center.
          anchor: coords,
          origin: coords,
          ...(shelter.isOutdoor ? { isOutdoor: shelter.isOutdoor } : {}),
          fixedBlocks,
          closedAt: closedAtOn(candidateById, date),
        }),
        dayEndMinute,
      );
    };
    // Only when there are more of them than whole days to come: 曼徹斯特's one,
    // 老特拉福德球場, is better with a day and the museums around it (#798).
    const leftOut = topSightsLeftOut(
      places,
      sheltered,
      coords,
      interestWeights,
      placeSource,
    );
    const skeleton = await withTopSight(
      await planArrival(),
      fullDaysAfter !== undefined && leftOut.length > fullDaysAfter
        ? leftOut
        : [],
      planArrival,
    );

    // Arrival stops and the day's events, in time order (stopsWithFixedEvents).
    const arrivalStops = await stopsWithFixedEvents(
      skeleton,
      fixed,
      buildStopCopy(skeleton),
      candidateById,
      currency,
      shelter.pickMode,
      preferenceIntent.selfDrive,
      isIslandCity(toCity),
    );
    return [plan.transitStop, ...arrivalStops];
  } catch (err) {
    console.warn(
      "[generateTransitDayStopsViaScheduler] falling back to LLM:",
      err,
    );
    return null;
  }
}

export async function generateTransitDayStops(
  fromCity: string,
  toCity: string,
  currency: string,
  budget?: BudgetLevel,
  preferenceIntent: PreferenceIntent = NEUTRAL_PREFERENCE_INTENT,
  // Places already used in toCity this trip — a round-trip loop arrives back
  // in a city it already visited (札幌 → 函館 → 札幌), and without this the
  // arrival stops repeated day 1's 札幌市時計台.
  lockedPlaceIds: string[] = [],
  // The day's 固定行程 in toCity — arrival stops are planned around them.
  fixed: DayFixedEvents = [],
  // Names of the places already on the trip in fromCity: the morning before
  // leaving 小樽 went back to 小樽運河 (「小樽運河散步」) after two days there.
  // Only the pure-LLM fallback still plans that morning.
  visitedInFromCity: string[] = [],
  // The day's sunset, heat and rain in toCity (dayConditions.ts).
  conditions?: DayConditions,
  // The day's date (YYYY-MM-DD): places closed that day are left out (ADR-0033).
  date?: string,
  // 留白 (ADR-0056): the ride and the booked events only.
  leaveGaps = false,
  // How many whole days in toCity follow. Without it, no best known sight is
  // looked for: the caller doesn't know what those days have.
  fullDaysAfter?: number,
): Promise<Array<Record<string, unknown>>> {
  const scheduled = await generateTransitDayStopsViaScheduler(
    fromCity,
    toCity,
    currency,
    budget,
    preferenceIntent,
    lockedPlaceIds,
    fixed,
    conditions,
    date,
    leaveGaps,
    fullDaysAfter,
  );
  if (scheduled) return scheduled;
  // The model would add stops of its own (ADR-0056).
  if (leaveGaps) throw new Error("couldn't plan the ride of a transit day");
  // The fallback can't plan around them, but the booked events still show.
  const llmStops = await generateTransitDayStopsWithLLM(
    fromCity,
    toCity,
    currency,
  );
  return [
    ...withoutRevisits(llmStops, visitedInFromCity),
    ...fixedEventStopsOnly(fixed),
  ];
}

/**
 * The city's best known sights the trip has left out (#798), best first, for
 * the day it arrives or leaves: near `anchor`, as those days don't allow for
 * the way there and back. None on a Google trip, whose places have no fame.
 */
function topSightsLeftOut(
  places: PlaceCandidate[],
  choosable: StopCandidate[],
  anchor: { lat: number; lng: number },
  interestWeights: Record<string, number>,
  placeSource: PlaceSource,
): StopCandidate[] {
  if (placeSource.name !== "osm") return [];
  // One already on the trip still sets how famous the best are.
  const topFame = Math.max(0, ...places.map((p) => p.fame ?? 0));
  if (topFame === 0) return [];
  const topIds = new Set(
    places.filter((p) => p.fame === topFame).map((p) => p.placeId),
  );
  const score = (c: StopCandidate) =>
    scoreCandidate(c, interestWeights, anchor);
  return choosable
    .filter(
      (c) =>
        topIds.has(c.id) &&
        haversineKm(anchor.lat, anchor.lng, c.lat, c.lng) <= DAY_APART_KM,
    )
    .sort((a, b) => score(b) - score(a));
}

/**
 * `usual`, or when it has none of `landmarks`, the day `planAround` makes for
 * the first of them that it has time for without losing a stop.
 */
async function withTopSight<S extends { id: string }>(
  usual: S[],
  landmarks: StopCandidate[],
  planAround: (landmark: StopCandidate) => S[] | Promise<S[]>,
): Promise<S[]> {
  const has = (stops: S[], c: StopCandidate) =>
    stops.some((s) => s.id === c.id);
  if (landmarks.some((c) => has(usual, c))) return usual;
  for (const landmark of landmarks) {
    const stops = await planAround(landmark);
    if (has(stops, landmark) && stops.length >= usual.length) return stops;
  }
  return usual;
}

const normalizeName = (name: string) =>
  name.replace(/[\s・·()（）「」]/g, "").toLowerCase();

/**
 * Stops not already visited, judged by name since the model's morning stops
 * have no placeId: 「小樽運河散步」 contains 「小樽運河」. Names under 2
 * characters aren't compared — they'd match too much.
 */
export function withoutRevisits<T extends Record<string, unknown>>(
  stops: T[],
  visited: string[],
): T[] {
  const seen = visited.map(normalizeName).filter((n) => n.length >= 2);
  if (seen.length === 0) return stops;
  return stops.filter((stop) => {
    const name = typeof stop.name === "string" ? normalizeName(stop.name) : "";
    return (
      name.length < 2 || !seen.some((v) => name.includes(v) || v.includes(name))
    );
  });
}

/**
 * The trip's final day (the return flight itself) still has a free morning/
 * early afternoon in its last city — plan/hybrid-rule-engine-scheduling.md
 * Phase 5(a)'s one genuinely new piece (no Phase 3/4 precedent, and no prior
 * "pure LLM" implementation to fall back to). Unlike a transit day's arrival
 * activities, how many stops fit here is pure clock arithmetic against
 * `returnDepartureTime` (computeDepartureDayBudget), not a real-world
 * distance judgment call — no LLM involvement in the scheduling decision
 * itself, only in the text copy. Meals for this day are still
 * generateMealsAndAccommodation's job, unconverted — out of scope here.
 * Not wired into any route yet; returns [] (not null) on any failure since
 * there's no LLM fallback to defer to — an empty return day is itself a
 * valid outcome (e.g. a very early flight leaves no time for anything).
 */
export async function generateDepartureDayStops(
  cityName: string,
  currency: string,
  returnDepartureTime: string | undefined,
  budget: BudgetLevel | undefined,
  preferenceIntent: PreferenceIntent = NEUTRAL_PREFERENCE_INTENT,
  // Places already used elsewhere in this city's block this request (its own
  // transit-arrival stops and/or sightseeing days) — assembleItineraryDays.ts
  // is the first caller that can generate more than one batch of stops for
  // the same city in one request, so without this the same top-rated
  // landmark can get suggested twice in the same trip.
  lockedPlaceIds: string[] = [],
  // Where the traveler stayed; scores and routes from here. Defaults to the city center.
  lodging?: { lat: number; lng: number },
  // The day's 固定行程 — kept clear of other stops and slotted in by time.
  dayEvents: DayFixedEvents = [],
  // A self-driver's car return (carRental.ts), made for the time it falls at:
  // right after the stops, 30 minutes earlier than heading to the airport.
  carReturn?: (startMinute: number) => Record<string, unknown>,
  // How long before leaving the stops end: 3 hours for a flight; a 國內 trip less.
  departureBufferMinutes?: number,
  // Of that, the way out to the airport (airportTransfer.ts) — the car goes back after it.
  transferMinutes = 0,
  // The day's sunset, heat and rain (dayConditions.ts).
  conditions?: DayConditions,
  // The day's date (YYYY-MM-DD): places closed that day are left out (ADR-0033).
  date?: string,
  // 留白 (ADR-0056): the booked events and the car's return only.
  leaveGaps = false,
): Promise<Array<Record<string, unknown>>> {
  let fixed = dayEvents;
  try {
    const dayStartMinute = dayStartFor(preferenceIntent);
    const returnDepartureMinute = returnDepartureTime
      ? parseTimeString(returnDepartureTime, DEFAULT_ARRIVAL_MINUTE)
      : undefined;
    const { cutoffMinute, estimatedCount } = computeDepartureDayBudget(
      returnDepartureMinute,
      dayStartMinute,
      carReturn ? RETURN_CAR_MINUTES : 0,
      departureBufferMinutes,
    );
    // The car goes back at the airport, after the drive out to it.
    const returnMinute = cutoffMinute + transferMinutes;
    fixed = carReturn
      ? [
          ...dayEvents,
          {
            block: {
              startMinute: returnMinute,
              endMinute: returnMinute + RETURN_CAR_MINUTES,
            },
            stop: carReturn(returnMinute),
          },
        ]
      : dayEvents;
    if (leaveGaps)
      return await eventStopsWithLegs(
        fixed,
        currency,
        preferenceIntent,
        cityName,
      );
    if (estimatedCount === 0) return fixedEventStopsOnly(fixed);

    const placeSource = requestPlaceSourceAssumingKey();
    const coords = await getCityCenter(cityName, placeSource);
    if (!coords) return fixedEventStopsOnly(fixed);

    // The full pool, not just the top few: the most popular places are the
    // ones earlier days already used, so slicing before excluding them left
    // the return day empty (Stockholm day 14, Sapporo day 7). Same cost — the
    // cache always holds 20.
    const places = await fetchCitySights(cityName, coords, placeSource);
    if (places.length === 0) return fixedEventStopsOnly(fixed);

    const lockedIds = new Set(lockedPlaceIds);
    const pool = await withSupplementalAttractions(
      coords,
      placeSource,
      places.filter((p) => !lockedIds.has(p.placeId)),
      lockedIds,
      estimatedCount,
      places.filter((p) => lockedIds.has(p.placeId)),
    );
    const converted = placeCandidatesToStopCandidates(pool);
    const { candidateById } = converted;
    const candidates = converted.candidates.filter((c) =>
      hasTimeForStay(
        c.stayMinutes,
        dayStartMinute,
        cutoffMinute,
        fixed.map((e) => e.block),
      ),
    );
    if (candidates.length === 0) return fixedEventStopsOnly(fixed);

    const anchor = lodging ?? coords;
    const shelter = shelterFor(preferenceIntent, candidateById);
    const interestWeights = shelter.weights(
      interestWeightsOf(preferenceIntent.interestBoost),
    );
    const dayPool = shelter.pool(
      withoutClosedOn(candidates, estimatedCount, candidateById, date),
      estimatedCount,
    );
    const skeletonOptions = {
      pace: preferenceIntent.pace ?? undefined,
      dayStartMinute,
      dayEndMinute: cutoffMinute,
      ...weatherOptions(conditions, interestWeights, candidateById),
      anchor,
      origin: anchor,
      ...(shelter.isOutdoor ? { isOutdoor: shelter.isOutdoor } : {}),
      fixedBlocks: fixed.map((e) => e.block),
      closedAt: closedAtOn(candidateById, date),
    };
    const skeleton = buildDaySkeleton(dayPool, {
      ...skeletonOptions,
      count: estimatedCount,
    });
    // The stops the day picked, rescheduled without the least wanted one
    // when they run past the cutoff (departureDayBudget.ts).
    const poolById = new Map(dayPool.map((c) => [c.id, c]));
    const scheduleAll = (stops: StopCandidate[]) =>
      buildDaySkeleton(stops, { ...skeletonOptions, count: stops.length });
    const scoreOf = (stop: StopCandidate) =>
      scoreCandidate(stop, interestWeights, anchor);
    const usual = stopsBeforeCutoff(
      skeleton.flatMap((s) => poolById.get(s.id) ?? []),
      scheduleAll,
      scoreOf,
      cutoffMinute,
    );
    const byScore = [...dayPool].sort((a, b) => scoreOf(b) - scoreOf(a));
    const withinCutoff = await withTopSight(
      usual,
      topSightsLeftOut(places, dayPool, anchor, interestWeights, placeSource),
      (landmark) => {
        const near = (c: StopCandidate) =>
          c !== landmark &&
          haversineKm(landmark.lat, landmark.lng, c.lat, c.lng) <= DAY_APART_KM;
        const others = byScore.filter(near);
        const kept = byScore.filter(
          (c) => near(c) && usual.some((s) => s.id === c.id),
        );
        // The best beside it, or the usual day with it for one of its stops:
        // 愛丁堡城堡 and the cathedral both open too late to come first, and only
        // 瑪麗金街 left time for the castle after it.
        const options = [
          ...Array.from({ length: estimatedCount }, (_, n) =>
            others.slice(0, n),
          ).reverse(),
          ...kept.map((_, i) => kept.filter((_, k) => k !== i)).reverse(),
        ];
        return options
          .map((beside) =>
            scheduleAll([landmark, ...beside]).filter(
              (s) => s.endMinute <= cutoffMinute,
            ),
          )
          .filter((stops) => stops.some((s) => s.id === landmark.id))
          .reduce<SkeletonStop[]>(
            (most, stops) => (stops.length > most.length ? stops : most),
            [],
          );
      },
    );
    if (withinCutoff.length === 0) return fixedEventStopsOnly(fixed);

    return await stopsWithFixedEvents(
      withinCutoff,
      fixed,
      buildStopCopy(withinCutoff),
      candidateById,
      currency,
      shelter.pickMode,
      preferenceIntent.selfDrive,
      isIslandCity(cityName),
    );
  } catch (err) {
    console.warn("[generateDepartureDayStops] returning no extra stops:", err);
    return fixedEventStopsOnly(fixed);
  }
}

// Search radius around the city center for meal/lodging candidates — same
// 3km the accommodation regenerate route uses for its hotel pool.
const MEAL_LODGING_RADIUS_M = 3000;
const MEAL_LODGING_MAX_COUNT = 20;

const isBrunchPlace = (p: PlaceCandidate) =>
  p.types?.[0] === "brunch_restaurant";

function uniqueByPlaceId(places: PlaceCandidate[]): PlaceCandidate[] {
  const seen = new Set<string>();
  return places.filter((p) => !seen.has(p.placeId) && seen.add(p.placeId));
}

/** Traveler preferences that change which places meals come from (plan/form-preference-wiring.md 1d). */
export type MealPreferences = {
  dietaryRestrictions?: string[];
  startTimePreference?: PreferenceIntent["startTimePreference"];
  /** From the form only — the free-text parse has no drinks. */
  drinks?: DrinkChoice[];
  /** Renting a car: the 小酌 gets a don't-drink-and-drive reminder. */
  selfDrive?: boolean;
  /** 親子: child-friendly restaurants first, no hostels. */
  kids?: boolean;
  /** 長輩: no hostels. */
  seniors?: boolean;
  /** 獨旅: places easy to eat at alone first, lodging near a station. */
  solo?: boolean;
  /** 溫泉 (國內): hot-spring hotels first (domesticInterests.ts). */
  hotSpring?: boolean;
  /** 寵物 (國內): pet-friendly lodging only, pet-friendly restaurants first (petFriendly.ts). */
  pets?: boolean;
};

/**
 * `drinks` comes from the stored form preferences — the free-text parse has
 * none. A trip with children has no 小酌, whatever the request says: the
 * form hides 酒 for 親子, and this holds even if it's sent anyway.
 */
export function mealPreferencesOf(
  intent: PreferenceIntent,
  drinks?: DrinkChoice[],
): MealPreferences {
  return {
    dietaryRestrictions: intent.dietaryRestrictions,
    startTimePreference: intent.startTimePreference,
    drinks: intent.kids ? drinks?.filter((d) => d !== "alcohol") : drinks,
    ...(intent.selfDrive ? { selfDrive: true } : {}),
    ...(intent.kids ? { kids: true } : {}),
    ...(intent.seniors ? { seniors: true } : {}),
    ...(intent.solo ? { solo: true } : {}),
    ...(intent.interestBoost.includes("hot_spring") ? { hotSpring: true } : {}),
    ...(intent.pets ? { pets: true } : {}),
  };
}

// Ramen is fine with children when the soup is mild: chicken (鶏白湯) or
// tonkotsu. Google has no broth field, so it's read from the name — 一蘭 and
// 一風堂 are tonkotsu chains; a spicy name (辣麻味噌, 担々) isn't for children.
const MILD_RAMEN_NAME =
  /鶏|雞|鸡|白湯|豚骨|tonkotsu|toripaitan|chicken|一蘭|ichiran|一風堂|ippudo/i;
const SPICY_NAME = /辣|激辛|担々|擔擔|担担|麻辣|spicy|tantan/i;

/**
 * Restaurants for a trip with children: those Google says suit children
 * first — and ramen with a mild soup by its name — then those it says
 * nothing about (many places don't fill it in), in their order. Left out:
 * places it says don't suit children and have no children's menu (a ramen
 * bar marked that way was a 親子 return-day lunch), and spicy-sounding ones.
 */
export function childFriendlyFirst(places: PlaceCandidate[]): PlaceCandidate[] {
  const isRamen = (p: PlaceCandidate) =>
    Boolean(p.types?.includes("ramen_restaurant"));
  const mildRamen = (p: PlaceCandidate) =>
    isRamen(p) && MILD_RAMEN_NAME.test(p.name);
  const suits = (p: PlaceCandidate) =>
    p.goodForChildren === true || p.menuForChildren === true || mildRamen(p);
  const ruledOut = (p: PlaceCandidate) =>
    SPICY_NAME.test(p.name) ||
    (p.goodForChildren === false &&
      p.menuForChildren !== true &&
      !mildRamen(p));
  const kept = places.filter((p) => !ruledOut(p));
  return [...kept.filter(suits), ...kept.filter((p) => !suits(p))];
}

// 親子: a maid or concept café is a grown-up's Tokyo experience, and Google
// types it as a plain café (at-home cafe 秋葉原本店: [cafe, food]), so only
// the name gives it away. Everyone else still gets it.
const CONCEPT_CAFE_NAME =
  /maid|メイド|めいど|女僕|at-?home ?cafe|@ほぉ|maidreamin/i;
// Sweets a child wants for the afternoon snack.
const SWEETS_TYPES = new Set([
  "dessert_shop",
  "ice_cream_shop",
  "bakery",
  "pastry_shop",
  "cake_shop",
  "donut_shop",
  "chocolate_shop",
  "confectionery",
]);

/** For a trip with children: no maid or concept cafés; for the snack, sweets first. */
export function forChildren<T extends { name: string; types?: string[] }>(
  places: T[],
  sweetsFirst = false,
): T[] {
  const kept = places.filter((p) => !CONCEPT_CAFE_NAME.test(p.name));
  if (!sweetsFirst) return kept;
  const sweets = (p: T) => Boolean(p.types?.some((t) => SWEETS_TYPES.has(t)));
  return [...kept.filter(sweets), ...kept.filter((p) => !sweets(p))];
}

// When the lunch/dinner search runs short: restaurants by their own main
// type only. The usual search takes any place with a restaurant among its
// types, and around 新宿 half its 20 were 高島屋, LUMINE, a cinema, hotels
// and 新宿黃金街 — 8 real restaurants for 8 meals, so a solo or 親子 trip,
// leaving a few out, repeated day 1's. Only types seen in cached results:
// one Google doesn't know fails the whole search.
const MAIN_MEAL_PRIMARY_TYPES = [
  "ramen_restaurant",
  "japanese_restaurant",
  "sushi_restaurant",
  "japanese_curry_restaurant",
  "tonkatsu_restaurant",
  "yakitori_restaurant",
  "seafood_restaurant",
  "family_restaurant",
  "chinese_restaurant",
  "korean_restaurant",
  "taiwanese_restaurant",
  "italian_restaurant",
  "french_restaurant",
  "spanish_restaurant",
  "american_restaurant",
  "pizza_restaurant",
  "hamburger_restaurant",
  "western_restaurant",
];

const DRINK_DRIVE_NOTE = "開車的話請不要喝酒，可以把車留在住宿";

/** A self-driver's 小酌 keeps its place, with a reminder not to drive after it. */
function withDrinkDriveNote(
  meals: Record<string, unknown>,
): Record<string, unknown> {
  const nightcap = meals.nightcap as Record<string, unknown> | undefined;
  if (!nightcap) return meals;
  const description =
    typeof nightcap.description === "string" && nightcap.description
      ? `${nightcap.description}。`
      : "";
  return {
    ...meals,
    nightcap: { ...nightcap, description: `${description}${DRINK_DRIVE_NOTE}` },
  };
}

// Exported for tests: what each meal slot picks from, in order. `firstDate`
// is the stay's first meal day; without it opening hours don't count.
export async function fetchMealLodgingPools(
  cityName: string,
  budget: BudgetLevel | undefined,
  currency: string,
  stayDays: number,
  {
    dietaryRestrictions = [],
    startTimePreference,
    drinks = [],
    kids = false,
    seniors = false,
    solo = false,
    hotSpring = false,
    pets = false,
  }: MealPreferences,
  firstDate?: string,
): Promise<MealLodgingPools | null> {
  const placeSource = requestPlaceSource();
  if (!placeSource) return null;
  // In a city with a known stay district for this budget (Tokyo), lodging and
  // meals are searched there rather than around the city center.
  const stayArea = stayAreaFor(cityName, budget);
  const coords = stayArea
    ? { lat: stayArea.lat, lng: stayArea.lng }
    : await getCityCenter(cityName, placeSource);
  if (!coords) return null;

  // A vegetarian/vegan/halal traveler gets one extra search for restaurants
  // of exactly that type, put first — a real filter, not just a prompt hint.
  // Anyone else gets vegetarian-only restaurants lower on an OSM trip (#646).
  const dietTypes = dietRequiredTypes(dietaryRestrictions);

  // Only lunch/dinner needs Enterprise fields (its budget ranking reads
  // priceRange, plan/form-preference-wiring.md 1c-2); breakfast/snack have no
  // budget cap and lodging tiers by type and brand (fetchLodgingCandidates),
  // so those stay on Pro.
  const search = async (
    types: string[],
    tier: PlaceDetail,
    keep: (p: PlaceCandidate) => boolean = () => true,
    match: TypeMatch = "any",
  ) =>
    (
      await fetchNearbyPlaceCandidates(
        coords,
        placeSource,
        types,
        MEAL_LODGING_RADIUS_M,
        MEAL_LODGING_MAX_COUNT,
        tier,
        match,
        { vegetarianLast: dietTypes.length === 0 },
      )
    ).filter(keep);

  // One Text Search per chosen drink (Pro fields; minRating is applied by Google).
  const searchDrink = async (drink: DrinkKey) => {
    const places = await searchTextCandidates(
      DRINKS[drink].query,
      coords,
      placeSource,
      MEAL_LODGING_RADIUS_M,
      undefined,
      {
        minRating: DRINK_MIN_RATING,
      },
    );
    return selectDrinkPlaces(
      excludeByDiet(places.filter(isFoodPlace), dietaryRestrictions),
      drink,
    );
  };

  // Breakfast and snack share one café search, split locally (cafeMealSlots.ts).
  const snackDrinks = drinks.filter((d): d is DrinkKey => d !== "alcohol");
  const mainTier = kids ? "kids" : "price";
  const [
    cafes,
    main,
    dietMain,
    luxuryMain,
    stayPool,
    twdPerUnit,
    bars,
    stations,
    hotSprings,
    petStays,
    petMain,
    ...drinkPools
  ] = await Promise.all([
    search(getMealPlaceTypes("breakfast", budget), "basic", isFoodPlace),
    search(
      getMealPlaceTypes("lunch", budget),
      kids ? "kids" : "price",
      isFoodPlace,
    ),
    dietTypes.length > 0
      ? search(dietTypes, kids ? "kids" : "price", isFoodPlace)
      : Promise.resolve([]),
    budget === "luxury"
      ? fetchLuxuryRestaurants(
          coords,
          placeSource,
          MEAL_LODGING_RADIUS_M,
          currency,
        )
      : Promise.resolve([]),
    fetchLodgingCandidates(
      coords,
      placeSource,
      budget,
      MEAL_LODGING_RADIUS_M,
      MEAL_LODGING_MAX_COUNT,
    ),
    budget ? getTwdRates() : Promise.resolve({}),
    // Bars and izakaya in one Nearby Search (Pro, popularity-ranked) — Text
    // Search's rating filter would need one query per kind.
    drinks.includes("alcohol")
      ? search(NIGHTCAP_TYPES, "basic", isNightcapPlace, "primary")
      : Promise.resolve([]),
    // 獨旅: one station search for the whole stay area, not one per hotel.
    solo
      ? search(["train_station", "subway_station"], "basic")
      : Promise.resolve([]),
    // 溫泉: one text search for hot-spring hotels, which can sit outside town (北投, 礁溪).
    hotSpring
      ? findHotSpringLodging(coords, placeSource)
      : Promise.resolve([] as PlaceCandidate[]),
    // 寵物: lodging and restaurants that take dogs, one text search each.
    pets
      ? findPetFriendlyLodging(coords, placeSource)
      : Promise.resolve([] as PlaceCandidate[]),
    pets
      ? findPetFriendlyRestaurants(coords, placeSource, mainTier)
      : Promise.resolve([] as PlaceCandidate[]),
    ...snackDrinks.map(searchDrink),
  ]);
  // With a dog, only stays that take one — a hot-spring one among them first.
  const lodging = pets
    ? [
        ...petStays.filter((p) => isHotSpringStay(p.name) && hotSpring),
        ...petStays.filter((p) => !(isHotSpringStay(p.name) && hotSpring)),
      ]
    : hotSpring
      ? uniqueByPlaceId([...hotSprings, ...stayPool])
      : stayPool;
  // One breakfast and one snack per day of the stay.
  const split = splitCafePool(
    excludeByDiet(cafes, dietaryRestrictions),
    stayDays,
  );
  // The best known cafés mostly open at 10:00 or later, so on an OSM trip
  // breakfast picks from every café around, by opening hours first (#578).
  const everyCafe = firstDate
    ? excludeByDiet(
        (
          await fetchFullOsmPool(
            coords,
            placeSource,
            getMealPlaceTypes("breakfast", budget),
            MEAL_LODGING_RADIUS_M,
          )
        ).filter(isFoodPlace),
        dietaryRestrictions,
      )
    : [];
  let breakfastPool = split.breakfast;
  let snackPool = split.snack;
  if (firstDate && everyCafe.length > 0) {
    const hours = byBreakfastHours(
      everyCafe.filter((p) => fitsCafeMealSlot(p, "breakfast")),
      firstDate,
      breakfastMinuteFor(startTimePreference),
    );
    breakfastPool = [...hours.open, ...hours.unknown, ...hours.closed];
    // Few cafés open early, so a snack takes one only after the others. Most
    // are open by a late start: then only the ones breakfast gets to are kept.
    const forBreakfast = new Set(
      (startTimePreference === "late"
        ? hours.open.slice(0, stayDays)
        : hours.open
      ).map((p) => p.placeId),
    );
    snackPool = [
      ...everyCafe
        .filter(
          (p) => fitsCafeMealSlot(p, "snack") && !forBreakfast.has(p.placeId),
        )
        .slice(0, MEAL_LODGING_MAX_COUNT),
      ...split.snack.filter((p) => forBreakfast.has(p.placeId)),
    ];
  }
  // Getting up late means brunch, so brunch places lead the breakfast list.
  const breakfast =
    startTimePreference === "late"
      ? [
          ...breakfastPool.filter(isBrunchPlace),
          ...breakfastPool.filter((p) => !isBrunchPlace(p)),
        ]
      : breakfastPool;

  // Diet-specific places first (the stronger constraint), then price-filtered
  // luxury places, then the regular popularity pool; budget ranking below
  // still orders them by fit.
  const kidsOnly = <T extends PlaceCandidate>(
    list: T[],
    sweetsFirst = false,
  ) => (kids ? forChildren(list, sweetsFirst) : list);
  const usableMain = (found: PlaceCandidate[]) => {
    const all = excludeByDiet(uniqueByPlaceId(found), dietaryRestrictions)
      .filter(isFoodPlace)
      .filter(fitsMainMeal);
    // Lunch + dinner each day draw from the same pool.
    const budgetRanked = rankMainMealsByBudget(
      all,
      budget,
      currency,
      twdPerUnit,
      stayDays * 2,
    );
    return {
      all,
      ranked: kids
        ? childFriendlyFirst(budgetRanked)
        : solo
          ? forSoloTraveler(budgetRanked)
          : budgetRanked,
    };
  };
  let mainPools = [...dietMain, ...petMain, ...luxuryMain, ...main];
  let { all: allMain, ranked: rankedMain } = usableMain(mainPools);
  // Not enough for every lunch and dinner: one more search, real restaurants only.
  if (rankedMain.length < stayDays * 2) {
    const more = await search(
      MAIN_MEAL_PRIMARY_TYPES,
      mainTier,
      isFoodPlace,
      "primary",
    );
    mainPools = [...mainPools, ...more];
    ({ all: allMain, ranked: rankedMain } = usableMain(mainPools));
  }
  // Coffee and tea alternate by day (mealLodgingPicks.ts enforces it); a
  // drink with no places in this city just drops out. A coffee lover's
  // breakfast also starts with the coffee places that serve one.
  const seenDrink = new Set<string>();
  const drinkLists = drinkPools.map((pool) =>
    pool.filter((p) => !seenDrink.has(p.placeId) && seenDrink.add(p.placeId)),
  );
  const snackRotation = drinkLists.filter((pool) => pool.length > 0);
  const coffee = snackDrinks.includes("coffee")
    ? drinkLists[snackDrinks.indexOf("coffee")]
    : [];
  const coffeeBreakfast = coffee.filter((p) =>
    fitsCafeMealSlot(p, "breakfast"),
  );
  // Pick history is keyed by object, so a café both searches found must be
  // one object, or it could be breakfast and snack on the same day.
  const drinkById = new Map(drinkLists.flat().map((p) => [p.placeId, p]));
  const canonical = (list: PlaceCandidate[]) =>
    list.map((p) => drinkById.get(p.placeId) ?? p);
  return {
    breakfast: kidsOnly(
      uniqueByPlaceId([...coffeeBreakfast, ...canonical(breakfast)]),
    ),
    main: rankedMain,
    snack: kidsOnly(
      uniqueByPlaceId([...interleave(snackRotation), ...canonical(snackPool)]),
      true,
    ),
    // Families and older travelers stay in a guest house rather than a hostel dorm (plan 1.5).
    lodging:
      kids || seniors
        ? lodging.filter((p) => !p.types?.includes("hostel"))
        : solo
          ? nearStationFirst(lodging, stations)
          : lodging,
    // An izakaya can come up in the dinner search too; it's dinner then, not
    // a second visit the same evening.
    nightcap: barsFirst(
      bars.filter((p) => !allMain.some((m) => m.placeId === p.placeId)),
      stayDays,
    ),
    ...(snackRotation.length > 0
      ? { snackRotation: snackRotation.map((pool) => kidsOnly(pool)) }
      : {}),
  };
}

export async function generateMealsAndAccommodation(
  cityName: string,
  stayDays: number,
  currency: string,
  budget?: BudgetLevel,
  preferences: MealPreferences = {},
  // Days picked after the stay from the same candidates, with no extra
  // search: the breakfast before leaving for the next city, or a transit
  // day's meals on arriving (ADR-0009).
  // earlierDays: meal days of earlier stays in this city on the trip (a loop
  // back to it). They're picked again and dropped, so this stay goes on to
  // places those didn't use instead of repeating them (#312).
  // usedPlaceIds: restaurants already on days kept in this city (restructure),
  // which the new days skip while the pool has others (#316).
  // firstDate: the date (YYYY-MM-DD) of the stay's first meal day, the rest
  // and the extra days following it: meals skip places closed then (ADR-0033).
  // extraDates: the extra days' own dates, when they don't follow the stay
  // (重新規劃 puts the first one on the transit day before it).
  {
    extraDays = 0,
    earlierDays = 0,
    usedPlaceIds = [],
    firstDate,
    extraDates,
  }: {
    extraDays?: number;
    earlierDays?: number;
    usedPlaceIds?: Iterable<string>;
    firstDate?: string;
    extraDates?: Array<string | undefined>;
  } = {},
): Promise<{
  accommodation: Record<string, unknown>;
  mealsByDay: Array<Record<string, unknown>>;
  extraMealsByDay?: Array<Record<string, unknown>>;
}> {
  // Real candidates, picked by rule (mealLodgingPicks.ts): no Google name
  // goes to the model (ADR-0008). Only when the city has none at all does
  // the model name places of its own, which enrich then looks up.
  const pools = await fetchMealLodgingPools(
    cityName,
    budget,
    currency,
    stayDays,
    preferences,
    firstDate,
  ).catch(() => null);
  if (pools === null || !hasAnyCandidates(pools)) {
    const parsed = await askMealsAndLodging(
      llmModel(),
      cityName,
      stayDays,
      currency,
      mealPreferenceRules(preferences),
    );
    return {
      accommodation: parsed.accommodation ?? {},
      mealsByDay: Array.from(
        { length: stayDays },
        (_, i) => parsed.meals?.[i] ?? {},
      ),
    };
  }

  // With a dog and no stay that takes one, none is suggested.
  const accommodation =
    preferences.pets && pools.lodging.length === 0
      ? noPetLodging(cityName)
      : pickAccommodation(pools, currency, cityName);
  // 獨旅: the 小酌 only within a walk of the lodging (plan 1.5), once the lodging is known.
  const mealPools = preferences.solo
    ? withNightcapNear(pools, accommodation)
    : pools;
  // pickMeals goes day by day, so extra days leave the stay's own days
  // exactly as they'd be without them.
  const picked = pickMeals(
    mealPools,
    earlierDays + stayDays + extraDays,
    currency,
    pickHistoryAfter(usedPlaceIds),
    0,
    // Earlier stays' days are only replayed for the history: no dates.
    Array.from({ length: earlierDays + stayDays + extraDays }, (_, i) =>
      extraDates && i >= earlierDays + stayDays
        ? extraDates[i - earlierDays - stayDays]
        : firstDate && i >= earlierDays
          ? dateOfTripDay(firstDate, i - earlierDays + 1)
          : undefined,
    ),
    breakfastMinuteFor(preferences.startTimePreference),
  ).slice(earlierDays);
  // None that close: no 小酌 that night.
  const finished = (days: Array<Record<string, unknown>>) => {
    const meals =
      preferences.solo && mealPools.nightcap.length === 0
        ? days.map(withoutNightcapSlot)
        : days;
    return preferences.selfDrive ? meals.map(withDrinkDriveNote) : meals;
  };
  return {
    accommodation,
    mealsByDay: finished(picked.slice(0, stayDays)),
    ...(extraDays > 0
      ? { extraMealsByDay: finished(picked.slice(stayDays)) }
      : {}),
  };
}

/** The traveler's preferences as prompt lines, for the model naming places itself. */
function mealPreferenceRules(preferences: MealPreferences): string {
  const lateRiser =
    preferences.startTimePreference === "late"
      ? "\n- 旅客晚起（約 11:00 出門），早餐請選早午餐"
      : "";
  const hotSpring = preferences.hotSpring
    ? "\n- 旅客想泡溫泉：住宿選溫泉飯店"
    : "";
  const kids = preferences.kids
    ? "\n- 有小孩同行：午餐、晚餐選適合兒童的店，避開居酒屋、酒吧；拉麵可以，優先雞湯系或豚骨，避開辣的"
    : "";
  const solo = preferences.solo
    ? "\n- 一個人旅行：午餐、晚餐選一個人吃也自在的店（拉麵、壽司、定食、有吧檯座位的店），避開雙人套餐、大份量火鍋、燒肉吃到飽；住宿選離車站近的"
    : "";
  const pets = preferences.pets ? "\n- 帶狗同行：午餐、晚餐選寵物友善餐廳" : "";
  return (
    dietPromptLine(preferences.dietaryRestrictions ?? []) +
    lateRiser +
    kids +
    solo +
    hotSpring +
    pets
  );
}

// A walk back to the lodging after a drink, for someone on their own.
const SOLO_NIGHTCAP_KM = 1;

function withNightcapNear(
  pools: MealLodgingPools,
  accommodation: Record<string, unknown>,
): MealLodgingPools {
  const { lat, lng } = accommodation;
  if (typeof lat !== "number" || typeof lng !== "number") return pools;
  return {
    ...pools,
    nightcap: pools.nightcap.filter(
      (p) => haversineKm(lat, lng, p.lat, p.lng) <= SOLO_NIGHTCAP_KM,
    ),
  };
}

function withoutNightcapSlot(
  meals: Record<string, unknown>,
): Record<string, unknown> {
  const rest = { ...meals };
  delete rest.nightcap;
  return rest;
}

/**
 * Meals and lodging named by the model itself, for a city with no real
 * candidates at all; enrich looks the names up afterwards.
 */
async function askMealsAndLodging(
  model: string,
  cityName: string,
  stayDays: number,
  currency: string,
  preferenceRules: string,
): Promise<z.infer<typeof MealsAndLodgingReplySchema>> {
  return generateObject({
    model,
    system: `你是專業的旅遊規劃專家。請為旅行者在這座城市停留期間推薦住宿和每日四餐（早餐、午餐、晚餐、點心）；城市名稱與停留天數在使用者訊息裡。

回傳嚴格的 JSON 格式（不要其他文字）：
{
  "accommodation": { "name": "住宿名稱（使用原文或英文）", "area": "所在區域" },
  "meals": [
    {
      "breakfast": { "name": "餐廳名稱", "description": "一句話簡介", "estimated_cost": 0 },
      "lunch": { "name": "餐廳名稱", "description": "一句話簡介", "estimated_cost": 0 },
      "dinner": { "name": "餐廳名稱", "description": "一句話簡介", "estimated_cost": 0 },
      "snack": { "name": "咖啡館或甜點店名稱", "description": "一句話簡介", "estimated_cost": 0 }
    }
  ]
}

規則：
- accommodation 為整個在這座城市停留期間的住宿，必須是真實存在且可在 Booking.com 找到的飯店
- meals 陣列的元素數等於停留天數，每天一個，推薦不同的餐廳
- 所有餐廳必須是這座城市真實存在的知名店家；snack 須為咖啡館、甜點店或冰淇淋店，不可填正餐型餐廳
- estimated_cost 為 ${currency} 整數，代表每人平均消費${preferenceRules}${UNTRUSTED_INPUT_RULE}`,
    user: `${cityLine(cityName)}\n請為旅行者在這座城市停留 ${stayDays} 天推薦住宿和每日四餐（早餐、午餐、晚餐、點心）。`,
    schema: MealsAndLodgingReplySchema,
    mock: () => mockMealsAndLodgingReply(cityName, stayDays),
  });
}

// Falls back to this pure-LLM implementation whenever the rule-engine path
// (generateDayStopsViaScheduler, below) can't produce a real candidate pool
// for the city (see plan/hybrid-rule-engine-scheduling.md Phase 3).
async function generateDayStopsWithLLM(
  cityName: string,
  stayDays: number,
  currency: string,
): Promise<Array<Array<Record<string, unknown>>>> {
  const reply = await generateObject({
    system: `你是專業的旅遊規劃專家。請為旅行者規劃在這座城市停留期間的景點行程；城市名稱與停留天數在使用者訊息裡。

回傳嚴格的 JSON 格式（不要其他文字）：
{
  "days": [
    {
      "stops": [
        {
          "name": "景點名稱（繁體中文）",
          "description": "景點描述（繁體中文，1-2 句話）",
          "duration_minutes": 120,
          "time_of_day": "morning",
          "transport_from_prev": "步行約 10 分鐘",
          "estimated_cost": 0
        }
      ]
    }
  ]
}

規則：
- days 陣列的元素數等於停留天數，每天 3-4 個景點
- time_of_day 只能是 "morning"、"afternoon"、"evening" 之一
- duration_minutes 為整數（分鐘）
- estimated_cost 為 ${currency} 貨幣的整數，免費景點填 0
- transport_from_prev 必須包含預估時間，例如「步行約 10 分鐘」、「搭乘地鐵約 15 分鐘」，不可只寫交通方式（如「步行」、「地鐵」）
- 所有景點必須是這座城市真實存在的知名地點${UNTRUSTED_INPUT_RULE}`,
    user: `${cityLine(cityName)}\n請規劃在這座城市停留 ${stayDays} 天的景點行程。`,
    schema: DayStopsReplySchema,
    mock: () => mockDayStopsReply(cityName, stayDays),
  });
  const aiDays = reply.days;

  return Array.from({ length: stayDays }, (_, i) => {
    const stops = aiDays[i]?.stops;
    if (!stops || stops.length === 0) {
      console.warn(
        `[generateDayStopsWithLLM] ${cityName} day ${i + 1}/${stayDays} came back with no stops`,
      );
      return [];
    }
    return stops.map((stop) => ({ ...stop, id: crypto.randomUUID() }));
  });
}

// When a sightseeing day starts, by the form's 出門時間 (plan/form-preference-
// wiring.md 1.6): early = out before 8:00, normal = 9:00, late = after 11:00.
// "normal" is also the default when nothing was chosen.
const START_TIME_MINUTE: Record<
  NonNullable<PreferenceIntent["startTimePreference"]>,
  number
> = {
  early: 7 * 60 + 30,
  normal: 9 * 60,
  late: 11 * 60,
};

export function dayStartFor(preferenceIntent: PreferenceIntent): number {
  return START_TIME_MINUTE[preferenceIntent.startTimePreference ?? "normal"];
}

/** When breakfast is eaten: a late riser's is brunch, on the way out (#581). */
export function breakfastMinuteFor(
  startTimePreference: PreferenceIntent["startTimePreference"] | undefined,
): number {
  return startTimePreference === "late"
    ? START_TIME_MINUTE.late
    : MEAL_MINUTE.breakfast;
}

// Sightseeing stops spread out until dinner (assignTimeSlots' dinner window
// opens at 18:00) instead of all finishing before lunch.
export const SIGHTSEEING_DAY_END_MINUTE = 18 * 60;
// With children the day winds down an hour earlier (plan 1.5).
const KIDS_DAY_END_MINUTE = 17 * 60;

export function dayEndFor(preferenceIntent: PreferenceIntent): number {
  return preferenceIntent.kids || preferenceIntent.seniors
    ? KIDS_DAY_END_MINUTE
    : SIGHTSEEING_DAY_END_MINUTE;
}

// 長輩 (plan 1.5): an accessible entrance scores a sight up — not a filter,
// since many places don't say — and a day's places stay closer together.
const ACCESSIBLE_BOOST = 1.3;
const SENIORS_SPREAD_KM = 1.5;

function withAccessibleBoost(
  candidates: StopCandidate[],
  candidateById: Map<string, PlaceCandidate>,
): StopCandidate[] {
  return candidates.map((c) =>
    candidateById.get(c.id)?.accessibleEntrance
      ? { ...c, boost: ACCESSIBLE_BOOST }
      : c,
  );
}

// How far past SIGHTSEEING_DAY_END_MINUTE the last stop may still end — dinner
// runs until 20:00. Without it, a culture trip lost a 3-hour museum that ran
// to 18:15. Replaying every cached pool, 30 minutes kept 46 of 56 dropped
// stops while adding only about 1% more stops overall, so the pace levels stay
// apart. Only the trimming uses it: capacity and stretching still aim for 18:00.
const DAY_END_GRACE_MINUTES = 30;

// A second look at a city once its 20 tourist_attraction results run out —
// a 14-day Stockholm trip had 1 stop a day from day 8 and an empty return
// day. Nearby Search has no paging, so this asks for a different mix of
// types instead (Pro fields, cached like any pool).
const SUPPLEMENT_ATTRACTION_TYPES = [
  "museum",
  "art_gallery",
  "park",
  "historical_landmark",
  "observation_deck",
];

// How far apart any two of a day's places may be (partitionCandidatesByDay's
// maxApartKm). Simulated on cached pools: 4km from the first place still let
// a day centred on 皇居 span 6.5km; 5km between every pair kept each day
// within 4.5km and placed as many stops or more, 4km between every pair left
// an intensive 東京 day with 3 of 6 (plan/attraction-candidate-pool.md).
export const DAY_APART_KM = 5;

// OSM trips only (#656): partitionCandidatesByDay's
// sameSiteKm and nextDoorKm. 玉山祠 and its bridge are 16m apart, and the
// sights around 胡志明紀念堂 up to 285m from it.
const SAME_SITE_KM = 0.05;
const NEXT_DOOR_KM = 0.3;
const nearRulesFor = (placeSource: PlaceSource) =>
  placeSource.name === "osm"
    ? { sameSiteKm: SAME_SITE_KM, nextDoorKm: NEXT_DOOR_KM }
    : {};

// OSM trips (ADR-0049): how much more famous than the best sight of the
// stay's weakest day the city's best known one must be to take that day over,
// on ranking.ts's 2-10 scale. At 3, 鹿兒島 still went without 仙巖園.
const LANDMARK_FAME_GAP = 2;
// Further than DAY_APART_KM from the lodging, Claude's 9 of 10 counts as a
// best known sight too: distance keeps it off the other days whatever its
// fame (徐尼格觀景台, 皮拉圖斯山, #779).
const FAR_LANDMARK_MIN_FAME = claudeSightScore(9);
// Fewer stops than this and the day stays as it was without the landmark,
// unless it had fewer already.
const LANDMARK_DAY_MIN_STOPS = 2;
// How much later, in minutes, a day can start for a park to have opened.
const LONG_STAY_DELAYS = [0, 30, 60, 90, 120];
// How many times a day left empty by opening hours is planned again.
const EMPTY_DAY_ATTEMPTS = 3;

// How far out of town a seasonal highlight must be for its day to be left
// without the DAY_APART_KM limit, so it can be the suburb in the morning and
// the city after (箕面, ~20km from 大阪). Inside town (釜山大學, 6.8km) the
// day keeps to the highlight's area like any other.
const SUBURB_HIGHLIGHT_KM = 15;

// A day short of its capacity looks again around its own first place, for
// any kind of sight, so what's added is in that day's area.
const SEED_SUPPLEMENT_TYPES = [
  "tourist_attraction",
  ...SUPPLEMENT_ATTRACTION_TYPES,
];
const SEED_SUPPLEMENT_RADIUS_M = 3000;

/**
 * `places` (already free of used ones) plus, only when fewer than `needed`
 * are left, places from SUPPLEMENT_ATTRACTION_TYPES that aren't in the pool
 * or used yet. Short trips never pay for the extra search. Every day's
 * sights come through here, so it's also where what isn't a daytime sight is
 * left out (indoorOutdoor.ts): bar streets (新宿黃金街) and night markets are
 * for the evening — a 酒 traveler's 小酌 can still go to one — and stations
 * and information centres aren't sights at all.
 */
// A restaurant or a hotel among a theme's text results (「購物商圈」 brings
// both). Not a café: 銀座 伊東屋, the stationery store, is typed one first.
export const isMealOrStay = (p: PlaceCandidate) =>
  Boolean(p.types?.includes("lodging")) ||
  /(^|_)restaurant$/.test(p.types?.[0] ?? "");

// The shop to go to for each thing the traveler wants to buy (「家電」 →
// Bic Camera): the first Text Search result within 10km, not one used yet.
async function findWantedShops(
  cityName: string,
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
  wants: string[],
  usedIds: Set<string>,
): Promise<PlaceCandidate[]> {
  const found = await Promise.all(
    wants.map((item) =>
      searchTextCandidates(`${cityName} ${item}`, coords, placeSource, 10000)
        .then((places) =>
          places.find(
            (p) =>
              !usedIds.has(p.placeId) &&
              !isMealOrStay(p) &&
              haversineKm(coords.lat, coords.lng, p.lat, p.lng) <= 10,
          ),
        )
        .catch(() => undefined),
    ),
  );
  return uniqueByPlaceId(
    found.filter((p): p is PlaceCandidate => p !== undefined),
  );
}

async function withSupplementalAttractions(
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
  places: PlaceCandidate[],
  usedIds: Set<string>,
  needed: number,
  // The trip's places so far, as listed: 北海坑道搖櫓 is 北海坑道 under another id.
  visited: PlaceCandidate[] = [],
  // Places the traveler asked for: kept even inside a sight already visited.
  keepIds: ReadonlySet<string> = new Set(),
): Promise<PlaceCandidate[]> {
  const isSeenWithin = insideAnyOf(usedIds, placeSource);
  // One sight listed twice (北海坑道 and its 搖櫓) counts once (samePlace.ts).
  const sights = withoutSamePlace(
    notVisited(
      places.filter(
        (p) =>
          !isNotADaytimeSight(p) &&
          (keepIds.has(p.placeId) || !isSeenWithin(p)),
      ),
      visited,
    ),
  );
  if (sights.length >= needed) return sights;
  const extra = await fetchNearbyPlaceCandidates(
    coords,
    placeSource,
    SUPPLEMENT_ATTRACTION_TYPES,
    10000,
    20,
  );
  const inPool = new Set(sights.map((p) => p.placeId));
  return withoutSamePlace([
    ...sights,
    ...notVisited(
      extra.filter(
        (p) =>
          !inPool.has(p.placeId) &&
          !usedIds.has(p.placeId) &&
          !isSeenWithin(p) &&
          !isNotADaytimeSight(p),
      ),
      visited,
    ),
  ]);
}

/**
 * Whether a place lies inside one of `ids`, so seeing that one covers it
 * (#656): 奎文閣 once 文廟 is on the trip, whichever day. OSM trips only: the
 * place file lists only sights worth no stop of their own (osm/partOf.ts),
 * while Google's containingPlaces also names parks and malls.
 */
function insideAnyOf(
  ids: ReadonlySet<string>,
  placeSource: PlaceSource,
): (p: PlaceCandidate) => boolean {
  if (placeSource.name !== "osm") return () => false;
  return (p) => p.containingPlaceIds?.some((id) => ids.has(id)) ?? false;
}

/**
 * Where a sightseeing day's route starts: where the traveler sleeps, unless
 * the day holds a reserved place (a seasonal highlight) more than
 * DAY_APART_KM out — then that place, the furthest one, so the day goes
 * there first and comes back. Starting from the lodging, the route went
 * 大阪城 → 阿倍野 HARUKAS → 箕面公園 and ended 20km out of town
 * (plan/attraction-candidate-pool.md to-do 4).
 */
export function dayOrigin(
  group: StopCandidate[],
  isReserved: (c: StopCandidate) => boolean,
  anchor: { lat: number; lng: number },
): { lat: number; lng: number } {
  const far = group
    .filter((c) => isReserved(c))
    .map((c) => ({ c, km: haversineKm(anchor.lat, anchor.lng, c.lat, c.lng) }))
    .filter(({ km }) => km > DAY_APART_KM)
    .sort((a, b) => b.km - a.km)[0];
  return far ? { lat: far.c.lat, lng: far.c.lng } : anchor;
}

/**
 * A city's main sights pool: Nearby Search's 20 most popular within 10 km of
 * its center, or for a city with sight areas (placesTextSearch.ts
 * sightAreasFor — 釜山) the same around each area, merged. Each area is its
 * own cached Nearby, so it costs more only the first time.
 */
async function fetchCitySights(
  cityName: string,
  coords: { lat: number; lng: number },
  placeSource: PlaceSource,
): Promise<PlaceCandidate[]> {
  const areas = sightAreasFor(cityName);
  if (!areas)
    return fetchNearbyPlaceCandidates(
      coords,
      placeSource,
      ["tourist_attraction"],
      10000,
      20,
    );
  const pools = await Promise.all(
    areas.map((area) =>
      fetchNearbyPlaceCandidates(
        area,
        placeSource,
        ["tourist_attraction"],
        10000,
        20,
      ),
    ),
  );
  return interleavePools(pools);
}

/**
 * Several popularity-ranked pools as one: each pool's first, then each one's
 * second, and so on, a place already taken skipped — so every area's best
 * sights rank near the top, not one area's whole list before the next.
 */
export function interleavePools(pools: PlaceCandidate[][]): PlaceCandidate[] {
  const merged: PlaceCandidate[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...pools.map((pool) => pool.length));
  for (let rank = 0; rank < longest; rank++) {
    for (const pool of pools) {
      const place = pool[rank];
      if (place && !seen.has(place.placeId)) {
        seen.add(place.placeId);
        merged.push(place);
      }
    }
  }
  return merged;
}

/**
 * Sights around each short day's seed (plan/attraction-candidate-pool.md):
 * one Nearby per seed, in parallel, Pro fields and cached by the seed's
 * coordinates — a real place, so another trip seeded at 淺草寺 hits the same
 * cache. Left out like withSupplementalAttractions: what's known already, what
 * isn't a daytime sight, restaurants and hotels, and flowers out of bloom.
 */
async function placesAroundSeeds(
  seeds: StopCandidate[],
  placeSource: PlaceSource,
  knownIds: Set<string>,
  // Places already in the pool or the trip: 北海坑道搖櫓 is 北海坑道 under another id.
  visited: PlaceCandidate[],
  stayMonths: number[],
): Promise<PlaceCandidate[]> {
  if (seeds.length === 0) return [];
  const isSeenWithin = insideAnyOf(knownIds, placeSource);
  const found = await Promise.all(
    seeds.map((seed) =>
      fetchNearbyPlaceCandidates(
        { lat: seed.lat, lng: seed.lng },
        placeSource,
        SEED_SUPPLEMENT_TYPES,
        SEED_SUPPLEMENT_RADIUS_M,
        20,
      ).catch(() => [] as PlaceCandidate[]),
    ),
  );
  const fresh = uniqueByPlaceId(found.flat()).filter(
    (p) =>
      !knownIds.has(p.placeId) &&
      !isSeenWithin(p) &&
      !isNotADaytimeSight(p) &&
      !isMealOrStay(p) &&
      (stayMonths.length === 0 ||
        stayMonths.some((m) => !isBloomOutOfSeason(p.name, m))),
  );
  return withoutSamePlace(notVisited(fresh, visited));
}

// estimateStopCapacity only approximates how many stops fit (it uses the
// pool's average stay, and an interest can favor longer ones), so drop
// whatever still ends past the day's end plus DAY_END_GRACE_MINUTES.
// assignTimeSlots schedules strictly in order, so this only ever trims
// trailing stops, never leaves a gap mid-day.
function withinDayEnd(
  skeleton: SkeletonStop[],
  dayEndMinute: number,
): SkeletonStop[] {
  return skeleton.filter(
    (s) => s.endMinute <= dayEndMinute + DAY_END_GRACE_MINUTES,
  );
}

/**
 * 室內行程為主 (plan/form-preference-wiring.md 1.9) for one candidate pool:
 * which candidates are outdoor (kept off midday by buildDaySkeleton), the pool
 * narrowed to sheltered places when enough are left, and a shorter walk
 * before transit. A traveler who also chose an outdoor interest (自然景觀,
 * 冒險戶外) still gets outdoor places, just not at midday. Without the
 * preference, everything is as before.
 */
type Shelter = {
  isOutdoor?: (c: { id: string }) => boolean;
  pool: <T extends { id: string }>(candidates: T[], needed: number) => T[];
  weights: (interestWeights: Record<string, number>) => Record<string, number>;
  pickMode: (km: number) => ReturnType<typeof pickModeForDistance>;
};

// Categories that are indoor once outdoor places are filtered out (museums,
// observation decks). Without the boost, places Google gives no telling type
// — 新宿黃金街, the Shibuya crossing — took most of a Shinjuku stay's slots:
// known-indoor places went from 3 of 8 stops to 5 of 8 with it.
const INDOOR_CATEGORY_BOOST: Record<string, number> = {
  museum: 1.5,
  viewpoint: 1.5,
};

function withIndoorBoost(
  interestWeights: Record<string, number>,
): Record<string, number> {
  const merged = { ...interestWeights };
  for (const [category, boost] of Object.entries(INDOOR_CATEGORY_BOOST)) {
    merged[category] = Math.max(merged[category] ?? 1, boost);
  }
  return merged;
}

function shelterFor(
  preferenceIntent: PreferenceIntent,
  candidateById: Map<string, PlaceCandidate>,
): Shelter {
  if (!preferenceIntent.indoorFirst) {
    return {
      pool: (candidates) => candidates,
      weights: (w) => w,
      pickMode: modePickerFor(preferenceIntent),
    };
  }
  const isOutdoor = (c: { id: string }) =>
    exposureOf(candidateById.get(c.id)?.types) === "outdoor";
  const wantsOutdoor =
    themesOf(preferenceIntent.interestBoost).includes("nature") ||
    ["water", "land", "adventure"].some((tag) =>
      preferenceIntent.interestBoost.includes(tag),
    );
  return {
    isOutdoor,
    pool: <T extends { id: string }>(candidates: T[], needed: number) =>
      wantsOutdoor
        ? candidates
        : indoorFirstPool(candidates, needed, isOutdoor),
    weights: withIndoorBoost,
    pickMode: modePickerFor(preferenceIntent),
  };
}

// Shared by generateDayStopsViaScheduler and generateTransitDayStopsViaScheduler
// — both pick/order/time-slot a candidate pool via buildDaySkeleton and then
// need the exact same Stop-shape assembly (real placeId/name/address from the
// candidate, LLM copy with a fallback, computed transport/cost).
function assembleScheduledStops(
  skeleton: SkeletonStop[],
  candidateById: Map<string, PlaceCandidate>,
  copy: StopCopy,
  distances: Awaited<ReturnType<typeof getDistancesForStopPairs>>,
  currency: string,
): Array<Record<string, unknown>> {
  return skeleton.map((s, i) => {
    const place = candidateById.get(s.id)!;
    const dist = i > 0 ? distances[i - 1] : null;
    const description = copy[s.id] ?? "";

    return {
      // A stop's own id, not the place's: the same place can legitimately
      // appear twice in a trip (e.g. a loop back to the arrival city), and
      // the UI and every stop-editing route look stops up by id.
      id: crypto.randomUUID(),
      placeId: s.id,
      name: place.name,
      description,
      duration_minutes: s.estimatedDurationMinutes,
      time_of_day: s.time_of_day,
      ...(dist
        ? {
            transport_from_prev: describeTransport(
              dist.mode,
              dist.durationSeconds,
              dist.estimated,
            ),
          }
        : {}),
      estimated_cost: estimateAttractionCost(currency, place.priceLevel),
      lat: s.lat,
      lng: s.lng,
      address: place.address,
      rating: place.rating ?? null,
      photoName: place.photoName ?? null,
      ...osmFieldsOf(place),
    };
  });
}

/**
 * A day's scheduled stops with its fixed-event stops (固定行程) slotted in by
 * start time, and transport worked out along that order — the stop after a
 * concert is reached from the concert, not from the stop before it.
 */
async function stopsWithFixedEvents(
  skeleton: SkeletonStop[],
  events: DayFixedEvents,
  copy: StopCopy,
  candidateById: Map<string, PlaceCandidate>,
  currency: string,
  pickMode: (km: number) => ReturnType<typeof pickModeForDistance>,
  selfDrive = false,
  // On an island (islandGroups.ts) the bus barely runs: past a walk, a taxi.
  onIsland = false,
): Promise<Array<Record<string, unknown>>> {
  const islandTaxi = onIsland && !selfDrive;
  const legMode = islandTaxi
    ? (km: number) => (pickMode(km) === "transit" ? "driving" : pickMode(km))
    : pickMode;
  type Item = {
    start: number;
    point: { id: string; lat?: number; lng?: number };
    skeletonIndex?: number;
    stop?: Record<string, unknown>;
  };
  const items: Item[] = [
    ...skeleton.map((s, skeletonIndex) => ({
      start: s.startMinute,
      point: { id: s.id, lat: s.lat, lng: s.lng },
      skeletonIndex,
    })),
    ...events.flatMap((e) =>
      e.stop
        ? [
            {
              start: e.block.startMinute,
              point: {
                id: String(e.stop.id),
                lat: e.stop.lat as number | undefined,
                lng: e.stop.lng as number | undefined,
              },
              stop: e.stop,
            },
          ]
        : [],
    ),
  ].sort((a, b) => a.start - b.start);

  const legsAlong = async (along: Item[]) => {
    const walkOrRide = await getDistancesForStopPairs(
      along.map((i) => i.point),
      legMode,
    );
    // A self-driver walks a hop under 1km as the crow flies, but on 南竿's
    // winding roads one came out 「步行約 29 分鐘」: drive those instead —
    // and on an island, a taxi for anyone without a car (「步行約 39 分鐘」).
    return selfDrive || islandTaxi
      ? Promise.all(
          walkOrRide.map(async (dist, k) =>
            dist &&
            dist.mode === "walking" &&
            dist.durationSeconds > SELF_DRIVE_LONGEST_WALK_SECONDS
              ? ((
                  await getDistancesForStopPairs(
                    [along[k].point, along[k + 1].point],
                    () => "driving",
                  )
                )[0] ?? dist)
              : dist,
          ),
        )
      : walkOrRide;
  };
  const distances = await legsAlong(items);
  // An event after the last scheduled stop (an evening seasonal sight, #311)
  // makes that stop no longer the day's last.
  const lastSkeletonId = skeleton.at(-1)?.id;
  const endsWithEvent =
    items.length > 0 && items[items.length - 1].skeletonIndex === undefined;
  const dayCopy =
    endsWithEvent && lastSkeletonId && copy[lastSkeletonId] === LAST_STOP_NOTE
      ? Object.fromEntries(
          Object.entries(copy).filter(([id]) => id !== lastSkeletonId),
        )
      : copy;
  const scheduled = assembleScheduledStops(
    skeleton,
    candidateById,
    dayCopy,
    skeleton.map(() => null),
    currency,
  );
  return items.map((item, k) => {
    const dist = k > 0 ? distances[k - 1] : null;
    const base =
      item.skeletonIndex !== undefined
        ? scheduled[item.skeletonIndex]
        : { ...item.stop };
    delete base.transport_from_prev;
    return dist
      ? {
          ...base,
          transport_from_prev: describeTransport(
            dist.mode,
            dist.durationSeconds,
            dist.estimated,
            selfDrive,
          ),
        }
      : base;
  });
}

// The longest walk a self-driver is given between stops before taking the car.
const SELF_DRIVE_LONGEST_WALK_SECONDS = 15 * 60;

/** The day's fixed events and the way between them, on a day with nothing else (留白). */
function eventStopsWithLegs(
  events: DayFixedEvents,
  currency: string,
  preferenceIntent: PreferenceIntent,
  cityName: string,
): Promise<Array<Record<string, unknown>>> {
  return stopsWithFixedEvents(
    [],
    events,
    {},
    new Map(),
    currency,
    modePickerFor(preferenceIntent),
    preferenceIntent.selfDrive,
    isIslandCity(cityName),
  );
}

/** Just the day's fixed-event stops, for a day with no room or no pool for anything else. */
function fixedEventStopsOnly(
  events: DayFixedEvents,
): Array<Record<string, unknown>> {
  return events
    .filter((e) => e.stop)
    .sort((a, b) => a.block.startMinute - b.block.startMinute)
    .map((e) => ({ ...e.stop! }));
}

/**
 * Rule-engine path for generateDayStops (plan/hybrid-rule-engine-scheduling.md
 * Phase 3, section 0.1 point 6's京都 end-to-end chain, now wired into a real
 * caller): builds a real candidate pool via Google Places, lets the pure
 * scheduler modules pick/order/time-slot each day, and only asks the LLM to
 * fill in text copy. Returns null whenever the pool can't be built (no city
 * center, no candidates, or any unexpected error) so the caller falls back to
 * the pure-LLM implementation instead of surfacing a half-built day.
 */
async function generateDayStopsViaScheduler(
  cityName: string,
  dayCount: number,
  currency: string,
  lockedPlaceIds: string[],
  budget: BudgetLevel | undefined,
  preferenceIntent: PreferenceIntent,
  firstDayStartMinute: number | undefined,
  lodging: { lat: number; lng: number } | undefined,
  firstThemeIndex: number,
  fixedByDay: DayFixedEvents[],
  seasonalByDay: (PlaceCandidate[] | undefined)[] = [],
  conditionsByDay: (DayConditions | undefined)[] = [],
  ownTitleDays: ReadonlySet<number> = new Set(),
  datesByDay: (string | undefined)[] = [],
  mustSeeByDay: (PlaceCandidate[] | undefined)[] = [],
  { byDay: wantedByDay, spare, only = false }: WantedStops = NO_WANTED_STOPS,
): Promise<ThemedDayStops | null> {
  const allWanted = [...wantedByDay.flat(), ...spare];
  const wantedIds = new Set(allWanted.map((p) => p.placeId));
  try {
    const placeSource = requestPlaceSourceAssumingKey();

    const coords = await getCityCenter(cityName, placeSource);
    if (!coords) return null;

    const dayThemes = dayThemeKeys(
      only ? [] : themesOf(preferenceIntent.interestBoost),
      dayCount,
      firstThemeIndex,
      ownTitleDays,
    );
    const cityThemes = [
      ...new Set(dayThemes.filter((t): t is ThemeKey => t !== undefined)),
    ];

    // Always the full pool: how many stops a day gets now depends on pace and
    // candidate types (estimateStopCapacity), not a fixed count, and the
    // Nearby cache stores 20 regardless, so asking for fewer saves nothing.
    // Each theme used in this city adds its own pool (cached like any other).
    const [places, ...themePools] = await Promise.all([
      only ? [] : fetchCitySights(cityName, coords, placeSource),
      ...cityThemes.map(async (theme) => {
        const { textSearches, searchTypes } = THEMES[theme];
        const [byType, ...byText] = await Promise.all([
          searchTypes.length > 0
            ? fetchNearbyPlaceCandidates(
                coords,
                placeSource,
                searchTypes,
                10000,
                20,
              )
            : [],
          // Text Search only biases towards the circle (宜蘭's 老街 search came
          // back with 新竹's 湖口老街), so each is held to its own distance.
          ...(
            textSearches?.(cityName, Boolean(preferenceIntent.domestic)) ?? []
          ).map(({ query, km, osmType }) =>
            (osmType && placeSource.name === "osm"
              ? fetchNearbyPlaceCandidates(
                  coords,
                  placeSource,
                  [osmType],
                  km * 1000,
                  20,
                )
              : searchTextCandidates(query, coords, placeSource, km * 1000)
            )
              .then((found) =>
                found.filter(
                  (p) =>
                    haversineKm(coords.lat, coords.lng, p.lat, p.lng) <= km &&
                    !isMealOrStay(p),
                ),
              )
              .catch(() => [] as PlaceCandidate[]),
          ),
        ]);
        return uniqueByPlaceId([...byType, ...byText.flat()]);
      }),
    ]);
    if (places.length === 0 && allWanted.length === 0 && !only) return null;
    const popularIds = new Set(places.map((p) => p.placeId));
    // 想買什麼 (購物): a shop for each, kept for the stay's first shopping day
    // like a seasonal highlight, but the day stays 購物散策.
    const shoppingDay = dayThemes.indexOf("shopping");
    const wanted =
      shoppingDay !== -1 && preferenceIntent.shoppingWants?.length
        ? await findWantedShops(
            cityName,
            coords,
            placeSource,
            preferenceIntent.shoppingWants,
            new Set(lockedPlaceIds),
          )
        : [];
    // The traveler's must-see places (ADR-0037) are kept for their day the
    // same way, as ordinary stops: the day keeps its own title.
    const reservedByDay =
      wanted.length || allWanted.length || mustSeeByDay.some((m) => m?.length)
        ? Array.from({ length: dayCount }, (_, i) => {
            const reserved = [
              ...(seasonalByDay[i] ?? []),
              ...(i === shoppingDay ? wanted : []),
              ...(mustSeeByDay[i] ?? []),
              ...(wantedByDay[i] ?? []),
            ];
            return reserved.length ? uniqueByPlaceId(reserved) : undefined;
          })
        : seasonalByDay;
    // Each place's best rank in a search it came from — Google ranks by
    // popularity — counting only places that are what one of the city's
    // themes is about (東京鐵塔 led the culture search as an observation deck).
    // The city's own sights search says best what it's known for, so it comes
    // first, a theme search's rank half a place after: both had a first place,
    // 淺草寺 and teamLab Borderless, and the nearer one to 新宿 won the tie.
    const popularityRank = new Map<string, number>();
    [places, ...themePools].forEach((pool, poolIdx) => {
      pool
        .filter((p) =>
          cityThemes.some((theme) => isCoreOfTheme(p.types, theme, p.name)),
        )
        .forEach((p, i) => {
          const rank = poolIdx === 0 ? i : i + 0.5;
          popularityRank.set(
            p.placeId,
            Math.min(popularityRank.get(p.placeId) ?? Infinity, rank),
          );
        });
    });
    const merged = [...places];
    const themeOnlyIds = new Set<string>();
    // A seasonal day's highlights (seasonalHighlights.ts) join the pool, kept for that day only.
    const seasonalDayOf = new Map<string, number>();
    reservedByDay.forEach((highlights, dayIdx) =>
      highlights?.forEach((p) => seasonalDayOf.set(p.placeId, dayIdx)),
    );
    for (const place of [
      ...themePools.flat(),
      ...reservedByDay.flatMap((h) => h ?? []),
    ]) {
      if (merged.some((p) => p.placeId === place.placeId)) continue;
      merged.push(place);
      themeOnlyIds.add(place.placeId);
    }

    const lockedIds = new Set(lockedPlaceIds);
    const pace = preferenceIntent.pace ?? "moderate";
    const dayStartMinute = dayStartFor(preferenceIntent);
    const dayEndMinute = dayEndFor(preferenceIntent);
    const dayStarts = Array.from({ length: dayCount }, (_, dayIdx) =>
      dayIdx === 0 ? (firstDayStartMinute ?? dayStartMinute) : dayStartMinute,
    );
    // Estimated without the theme pools: a culture pool is mostly 3-hour
    // museums, which cut the estimate to 2 stops a day, while the places
    // actually picked near the lodging were 2-hour sights — culture days ended
    // by 15:00. Longer days than estimated get trimmed at the day's end anyway.
    const blocksOf = (dayIdx: number) =>
      (fixedByDay[dayIdx] ?? []).map((e) => e.block);
    // `travelMinutes`: the way there and back, on a day out to a far landmark.
    const capacitiesFor = (pool: PlaceCandidate[], travelMinutes = 0) => {
      const estimateFrom = pool.filter((p) => !themeOnlyIds.has(p.placeId));
      const candidateTypes = placeCandidatesToStopCandidates(
        estimateFrom,
      ).candidates.map((c) => c.type);
      return dayStarts.map((start, dayIdx) =>
        estimateStopCapacity({
          pace,
          dayStartMinute: start,
          dayEndMinute: dayEndMinute - travelMinutes,
          candidateTypes,
          fixedBlocks: blocksOf(dayIdx),
        }),
      );
    };

    // A flower place out of bloom for the whole stay (bloomSeasons.ts): a kapok avenue in November.
    const stayMonths = [
      ...new Set(conditionsByDay.flatMap((c) => (c ? [c.month] : []))),
    ];
    const available = merged.filter(
      (p) =>
        !lockedIds.has(p.placeId) &&
        (wantedIds.has(p.placeId) ||
          stayMonths.length === 0 ||
          stayMonths.some((m) => !isBloomOutOfSeason(p.name, m))),
    );
    const neededStops = capacitiesFor(available).reduce((sum, n) => sum + n, 0);
    const visited = merged.filter((p) => lockedIds.has(p.placeId));
    // What the traveler asked for, or a day is kept for, stays a stop even
    // inside another sight (#656).
    const keepIds: ReadonlySet<string> =
      placeSource.name === "osm"
        ? new Set([...wantedIds, ...seasonalDayOf.keys()])
        : new Set();
    const found = only
      ? available
      : await withSupplementalAttractions(
          coords,
          placeSource,
          available,
          lockedIds,
          neededStops,
          visited,
          keepIds,
        );

    // A well-known park needs most of a day (parkStay.ts). On a stay without
    // one it is left out before it can stand in for what it is inside.
    const canStay = (stay: number | undefined, dayIdx: number) =>
      hasTimeForStay(stay, dayStarts[dayIdx], dayEndMinute, blocksOf(dayIdx));
    const pool = found.filter((p) => {
      const stay = keepIds.has(p.placeId)
        ? undefined
        : parkStayMinutes(p, found);
      return dayStarts.some((_, dayIdx) => canStay(stay, dayIdx));
    });

    // The traveler's own come first: of two places with one name, the first stays.
    const converted = placeCandidatesToStopCandidates(
      allWanted.length
        ? [...allWanted, ...pool.filter((p) => !wantedIds.has(p.placeId))]
        : pool,
      keepIds,
    );
    const { candidateById } = converted;
    // Before any top-up adds to candidateById.
    const poolIds = [...candidateById.keys()];
    const candidates = preferenceIntent.seniors
      ? withAccessibleBoost(converted.candidates, candidateById)
      : converted.candidates;
    if (candidates.length === 0 && !only) return null;

    const shelter = shelterFor(preferenceIntent, candidateById);
    const baseWeights = shelter.weights(
      interestWeightsOf(preferenceIntent.interestBoost),
    );
    // A rainy month (dayConditions.ts) scores indoor places up, as 室內行程為主 does; outdoor ones still come.
    const interestWeights = conditionsByDay.some((c) => c?.rainy)
      ? withIndoorBoost(baseWeights)
      : baseWeights;
    const outdoorOf = (c: { id: string }) =>
      exposureOf(candidateById.get(c.id)?.types) === "outdoor";
    const capacities = capacitiesFor(pool);

    // rating × preference × distance from where the traveler sleeps (the
    // city center when the lodging isn't known), and each day's route starts
    // there too.
    const anchor = lodging ?? coords;
    const sheltered = shelter.pool(
      candidates,
      capacities.reduce((sum, n) => sum + n, 0),
    );
    // Highlights stay even on an indoor-first trip: the traveler kept 季節限定 on.
    // The traveler's spare places wait until every day is scheduled, below.
    const spareIds = new Set(spare.map((p) => p.placeId));
    const dayCandidates = [
      ...sheltered,
      ...candidates.filter(
        (c) => seasonalDayOf.has(c.id) && !sheltered.includes(c),
      ),
    ].filter((c) => !spareIds.has(c.id));
    const counts = distributeStopsPerDay(dayCandidates.length, capacities);
    const onTheme = (theme: ThemeKey) => (c: { id: string }) => {
      const place = candidateById.get(c.id);
      return isOnTheme(place?.types, theme, place?.name);
    };
    const spreadKm = preferenceIntent.seniors ? SENIORS_SPREAD_KM : undefined;
    const reach = {
      ...(spreadKm !== undefined ? { spreadKm } : {}),
      maxApartKm: DAY_APART_KM,
      // A day's seasonal highlight may be far off; the top-up keeps to the rest.
      reservedDay: (c: StopCandidate) => seasonalDayOf.get(c.id),
      closedOn: (c: StopCandidate, dayIdx: number) =>
        !canStay(c.stayMinutes, dayIdx) ||
        noTimeOnDate(
          candidateById,
          c,
          datesByDay[dayIdx],
          pace,
          dayStarts[dayIdx],
          dayEndMinute,
        ),
      onePerDay: (c: StopCandidate) => isDistrictStop(candidateById, c),
      getsDayFirst: (c: StopCandidate) => getsDayFirst(c.id),
      ...nearRulesFor(placeSource),
    };
    // Every stop a day can have, its top-ups (below) included.
    const stopById = new Map(candidates.map((c) => [c.id, c]));
    // Which places go on which day: `dayCounts[i]` of `from` on day i, topped
    // up to `targets[i]`. `usedIds` are taken already. With `landmark`, its
    // day starts from it and fills up around it.
    const groupByDay = async (
      from: StopCandidate[],
      dayCounts: number[],
      targets: number[],
      usedIds: Set<string>,
      landmark?: { id: string; dayIdx: number },
    ): Promise<StopCandidate[][]> => {
      const elsewhere = [
        ...visited,
        ...[...usedIds].flatMap((id) => candidateById.get(id) ?? []),
      ];
      const firstPass = partitionCandidatesWithSeeds(
        from,
        dayCounts,
        interestWeights,
        anchor,
        {
          themes: dayThemes.map((theme, dayIdx) => {
            if (landmark?.dayIdx === dayIdx)
              return {
                onTheme: (c: { id: string }) => c.id === landmark.id,
                themeCount: 1,
              };
            const highlights = reservedByDay[dayIdx];
            if (highlights?.length) {
              const ids = new Set(highlights.map((p) => p.placeId));
              return {
                onTheme: (c: { id: string }) => ids.has(c.id),
                themeCount: Math.min(ids.size, dayCounts[dayIdx]),
              };
            }
            return theme
              ? {
                  onTheme: onTheme(theme),
                  themeCount:
                    dayCounts[dayIdx] - popularSlots(dayCounts[dayIdx]),
                }
              : undefined;
          }),
          isPopular: (c) => popularIds.has(c.id),
          popularityRank: (c) => popularityRank.get(c.id),
          suburbReservedKm: SUBURB_HIGHLIGHT_KM,
          ...reach,
          elsewhere,
        },
      );

      if (only) return firstPass.days;

      // A day left short of its capacity, by the reach limit or a pool that ran
      // out, looks again around its own seed and tops up from there.
      const shortSeeds = firstPass.seeds.filter(
        (seed, dayIdx): seed is StopCandidate =>
          seed !== undefined && firstPass.days[dayIdx].length < targets[dayIdx],
      );
      const aroundSeeds = await placesAroundSeeds(
        shortSeeds,
        placeSource,
        new Set([...poolIds, ...usedIds]),
        [...pool, ...elsewhere],
        stayMonths,
      );
      if (aroundSeeds.length === 0) return firstPass.days;
      const extra = placeCandidatesToStopCandidates(aroundSeeds);
      for (const [id, place] of extra.candidateById)
        candidateById.set(id, place);
      const extraCandidates = preferenceIntent.seniors
        ? withAccessibleBoost(extra.candidates, candidateById)
        : extra.candidates;
      for (const c of extraCandidates) stopById.set(c.id, c);
      const shortfall = firstPass.days.reduce(
        (sum, day, dayIdx) => sum + Math.max(0, targets[dayIdx] - day.length),
        0,
      );
      return fillShortDays(
        firstPass.days,
        firstPass.seeds,
        targets,
        shelter.pool(extraCandidates, shortfall),
        interestWeights,
        { ...reach, elsewhere },
      );
    };

    // OSM trips only (ADR-0049): a day whose first stop is this far from the
    // lodging starts later and ends earlier, by the way there and back.
    const onOsm = placeSource.name === "osm";
    const isFarOut = (stop: { lat: number; lng: number } | undefined) =>
      onOsm &&
      stop !== undefined &&
      haversineKm(anchor.lat, anchor.lng, stop.lat, stop.lng) > DAY_APART_KM;
    const minutesFromLodging = (stop: { lat: number; lng: number }) => {
      const km = haversineKm(anchor.lat, anchor.lng, stop.lat, stop.lng);
      const { durationSeconds } = estimateLeg(
        anchor,
        stop,
        shelter.pickMode(km),
      );
      return Math.ceil(durationSeconds / 300) * 5;
    };
    const scheduleOnce = (
      group: StopCandidate[],
      dayIdx: number,
      startLaterBy = 0,
    ): SkeletonStop[] => {
      if (group.length === 0) return [];
      const dayStart = dayStarts[dayIdx] + startLaterBy;
      const between = (startMinute: number, endMinute: number) =>
        withinDayEnd(
          buildDaySkeleton(group, {
            count: group.length,
            pace,
            dayStartMinute: startMinute,
            dayEndMinute: endMinute,
            interestWeights,
            anchor,
            origin: dayOrigin(
              group,
              (c) => seasonalDayOf.get(c.id) === dayIdx,
              anchor,
            ),
            // A hot month keeps outdoor places off midday too, without narrowing the pool.
            isOutdoor:
              shelter.isOutdoor ??
              (conditionsByDay[dayIdx]?.hot ? outdoorOf : undefined),
            fixedBlocks: blocksOf(dayIdx),
            sunsetMinute: conditionsByDay[dayIdx]?.sunsetMinute,
            isOutdoorInDark: outdoorOf,
            closedAt: closedAtOn(candidateById, datesByDay[dayIdx]),
          }),
          endMinute,
        );
      const skeleton = between(dayStart, dayEndMinute);
      const [first] = skeleton;
      const last = skeleton.at(-1);
      return first && last && isFarOut(first)
        ? between(
            dayStart + minutesFromLodging(first),
            dayEndMinute - minutesFromLodging(last),
          )
        : skeleton;
    };

    // A park opening later than the day starts would be dropped as closed, so
    // the day waits for it, without its other stop if need be.
    const scheduleDay = (
      group: StopCandidate[],
      dayIdx: number,
      startLaterBy = 0,
    ): SkeletonStop[] => {
      const skeleton = scheduleOnce(group, dayIdx, startLaterBy);
      const park = group.find((c) => c.stayMinutes);
      const hasPark = (stops: SkeletonStop[]) =>
        stops.some((s) => s.id === park?.id);
      if (!park || hasPark(skeleton)) return skeleton;
      for (const stops of [group, [park]])
        for (const delay of LONG_STAY_DELAYS) {
          const later = scheduleOnce(stops, dayIdx, startLaterBy + delay);
          if (hasPark(later)) return later;
        }
      return skeleton;
    };

    const dayGroups = await groupByDay(
      dayCandidates,
      counts,
      capacities,
      lockedIds,
    );
    const skeletonsByDay = dayGroups.map((group, dayIdx) =>
      scheduleDay(group, dayIdx),
    );

    // The places the traveler wants to go to (ADR-0056) come before what the
    // product adds: a day too full for all of them gives up its other stops,
    // the least fitting first, and one that still has no time for a place
    // hands it to another day that does.
    const candidateOf = new Map(candidates.map((c) => [c.id, c]));
    const candidatesOf = (chosen: readonly PlaceCandidate[]) =>
      chosen.flatMap((p) => candidateOf.get(p.placeId) ?? []);
    const wantedOn = skeletonsByDay.map((_, dayIdx) =>
      candidatesOf(wantedByDay[dayIdx] ?? []),
    );
    const holds = (skeleton: SkeletonStop[], stops: StopCandidate[]) =>
      stops.filter((c) => skeleton.some((s) => s.id === c.id)).length;
    const scheduleWanted = (stops: StopCandidate[], dayIdx: number) => {
      const others = dayGroups[dayIdx].filter((c) => !wantedIds.has(c.id));
      const room = Math.max(0, capacities[dayIdx] - stops.length);
      let best: SkeletonStop[] = [];
      // Starting later when that takes one not open yet first thing, with
      // nothing else on the day to come before it.
      for (const startLaterBy of WANTED_DAY_DELAYS)
        for (let n = Math.min(room, others.length); n >= 0; n--) {
          const skeleton = scheduleDay(
            [...stops, ...others.slice(0, n)],
            dayIdx,
            startLaterBy,
          );
          if (holds(skeleton, stops) === stops.length) return skeleton;
          if (holds(skeleton, stops) > holds(best, stops)) best = skeleton;
        }
      return best.length > 0
        ? best
        : scheduleDay(others.slice(0, capacities[dayIdx]), dayIdx);
    };
    wantedOn.forEach((stops, dayIdx) => {
      if (stops.length > 0)
        skeletonsByDay[dayIdx] = scheduleWanted(stops, dayIdx);
    });
    const isIn = (dayIdx: number, c: StopCandidate) =>
      holds(skeletonsByDay[dayIdx], [c]) === 1;
    // To the first day that takes it without giving up one already there.
    const moveIn = (stop: StopCandidate, from?: number) =>
      wantedOn.some((others, to) => {
        if (
          to === from ||
          capacities[to] === 0 ||
          ownTitleDays.has(to) ||
          closedOnDate(candidateById, stop, datesByDay[to])
        )
          return false;
        const kept = others.filter((c) => isIn(to, c));
        const skeleton = scheduleWanted([...kept, stop], to);
        if (holds(skeleton, [...kept, stop]) <= kept.length) return false;
        skeletonsByDay[to] = skeleton;
        others.push(stop);
        return true;
      });
    for (const [from, stops] of wantedOn.entries()) {
      for (const stop of [...stops]) {
        // Asked each time: one moving out can have let the next back in.
        if (isIn(from, stop) || !moveIn(stop, from)) continue;
        stops.splice(stops.indexOf(stop), 1);
        // The day it left has room for its other stops again.
        if (stops.length > 0)
          skeletonsByDay[from] = scheduleWanted(stops, from);
      }
    }
    for (const stop of candidatesOf(spare)) moveIn(stop);

    // The city's best known sights, when the whole stay left them out: scored
    // by distance from the lodging, 日光東照宮 lost to the small sights near the
    // hotel. One takes over the day with the least to see that is better for it
    // (ADR-0049, ADR-0053). The other days stay as they are.
    const fameOf = (id: string) => candidateById.get(id)?.fame ?? 0;
    const choosable = new Map(dayCandidates.map((c) => [c.id, c]));
    // Fame is capped, so a big city has several at the top: any of them left
    // out is missing, the most famous first, then in the pool's order.
    const missingLandmarks = (): StopCandidate[] => {
      // One already on the trip still sets how famous the best are.
      const known = places.filter(
        (p) => choosable.has(p.placeId) || lockedIds.has(p.placeId),
      );
      const topFame = Math.max(0, ...known.map((p) => p.fame ?? 0));
      const planned = new Set(skeletonsByDay.flat().map((s) => s.id));
      const isLandmark = (p: PlaceCandidate) =>
        (p.fame ?? 0) === topFame ||
        ((p.fame ?? 0) >= FAR_LANDMARK_MIN_FAME && isFarOut(p));
      const missing = known.flatMap((p) => {
        const landmark = choosable.get(p.placeId);
        return landmark &&
          isLandmark(p) &&
          !lockedIds.has(p.placeId) &&
          !seasonalDayOf.has(p.placeId) &&
          !planned.has(p.placeId)
          ? [landmark]
          : [];
      });
      return missing.sort((a, b) => fameOf(b.id) - fameOf(a.id));
    };
    // A day planned around something else (a day trip, a seasonal highlight, a
    // must-see place, one the traveler wants) keeps it. A wanted place that
    // was meant for the day and isn't on it after all doesn't count.
    // Nor does a seasonal or film day that got none of its places (#780).
    const lostItsPlaces = (dayIdx: number) => {
      const own = seasonalByDay[dayIdx] ?? [];
      return (
        own.length > 0 &&
        !own.some((p) => skeletonsByDay[dayIdx].some((s) => s.id === p.placeId))
      );
    };
    const isReplaceable = (dayIdx: number) =>
      capacities[dayIdx] > 0 &&
      (!ownTitleDays.has(dayIdx) || lostItsPlaces(dayIdx)) &&
      !reservedByDay[dayIdx]?.some(
        (p) =>
          !wantedIds.has(p.placeId) &&
          !(lostItsPlaces(dayIdx) && seasonalByDay[dayIdx]?.includes(p)),
      ) &&
      !skeletonsByDay[dayIdx].some((s) => wantedIds.has(s.id));
    // One day planned again from what the other days don't visit. A sight that
    // was only meant for another day, and didn't fit there, is free too.
    const replanDay = async (
      dayIdx: number,
      capacity: number,
      landmark?: StopCandidate,
      leftOut: ReadonlySet<string> = new Set(),
    ): Promise<{ group: StopCandidate[]; skeleton: SkeletonStop[] }> => {
      const taken = new Set([
        ...lockedIds,
        ...leftOut,
        ...skeletonsByDay.flatMap((skeleton, i) =>
          i === dayIdx ? [] : skeleton.map((s) => s.id),
        ),
      ]);
      const onlyThatDay = capacities.map((_, i) =>
        i === dayIdx ? capacity : 0,
      );
      const groups = await groupByDay(
        dayCandidates.filter((c) => !taken.has(c.id)),
        onlyThatDay,
        onlyThatDay,
        taken,
        landmark && { id: landmark.id, dayIdx },
      );
      return {
        group: groups[dayIdx],
        skeleton: scheduleDay(groups[dayIdx], dayIdx),
      };
    };
    // `dayIdx` around `landmark`, when that leaves it at least `minStops`.
    const dayAround = async (
      landmark: StopCandidate,
      dayIdx: number,
      minStops: number,
    ): Promise<SkeletonStop[] | undefined> => {
      if (closedOnDate(candidateById, landmark, datesByDay[dayIdx]))
        return undefined;
      // As many stops as usual first, whatever ends too late being left out.
      // When that is the landmark itself (last on the way), as many as fit
      // beside the way there and back.
      const travel = isFarOut(landmark) ? 2 * minutesFromLodging(landmark) : 0;
      for (const travelMinutes of travel > 0 ? [0, travel] : [0]) {
        const { skeleton } = await replanDay(
          dayIdx,
          capacitiesFor(pool, travelMinutes)[dayIdx],
          landmark,
        );
        if (
          skeleton.length >= minStops &&
          skeleton.some((s) => s.id === landmark.id)
        )
          return skeleton;
      }
      return undefined;
    };
    // A day whose places all close too early for it (a museum shut at 17:00,
    // after a noon arrival) had nothing: a missing landmark first, else
    // whatever is open. It isn't taken from anything, so it doesn't count as
    // the stay's one swap below.
    const fillEmptyDay = async (dayIdx: number): Promise<SkeletonStop[]> => {
      for (const landmark of missingLandmarks()) {
        const skeleton = await dayAround(landmark, dayIdx, 1);
        if (skeleton) return skeleton;
      }
      const shut = new Set(dayGroups[dayIdx].map((c) => c.id));
      for (let attempt = 0; attempt < EMPTY_DAY_ATTEMPTS; attempt++) {
        const { group, skeleton } = await replanDay(
          dayIdx,
          capacities[dayIdx],
          undefined,
          shut,
        );
        if (skeleton.length > 0 || group.length === 0) return skeleton;
        group.forEach((c) => shut.add(c.id));
      }
      return [];
    };
    const swapInLandmark = async (): Promise<void> => {
      const weakestFirst = skeletonsByDay
        .map((skeleton, dayIdx) => ({
          dayIdx,
          fame: Math.max(0, ...skeleton.map((s) => fameOf(s.id))),
        }))
        .filter(({ dayIdx }) => isReplaceable(dayIdx))
        .sort((a, b) => a.fame - b.fame);
      const missing = missingLandmarks();
      for (const { dayIdx, fame } of weakestFirst)
        for (const landmark of missing) {
          if (fameOf(landmark.id) - fame < LANDMARK_FAME_GAP) break;
          // A short day (a late arrival) had only one stop to begin with.
          const minStops = Math.min(
            landmark.stayMinutes ? 1 : LANDMARK_DAY_MIN_STOPS,
            Math.max(1, skeletonsByDay[dayIdx].length),
          );
          const skeleton = await dayAround(landmark, dayIdx, minStops);
          if (skeleton) {
            skeletonsByDay[dayIdx] = skeleton;
            return;
          }
        }
    };
    // What is still missing then takes the place of single minor stops, the
    // least known first, on days that stay as they are otherwise (#798): with
    // one best known sight on it, a day was never weak enough to be taken over.
    const swapMinorStops = (): void => {
      for (const landmark of missingLandmarks()) {
        const minorFirst = skeletonsByDay
          .flatMap((skeleton, dayIdx) =>
            isReplaceable(dayIdx)
              ? skeleton.map((s) => ({ id: s.id, dayIdx, fame: fameOf(s.id) }))
              : [],
          )
          .filter(({ fame }) => fameOf(landmark.id) - fame >= LANDMARK_FAME_GAP)
          .sort((a, b) => a.fame - b.fame);
        for (const { id, dayIdx } of minorFirst) {
          const skeleton = withStopSwapped(dayIdx, id, landmark);
          if (!skeleton) continue;
          skeletonsByDay[dayIdx] = skeleton;
          break;
        }
      }
    };
    // `dayIdx` with `landmark` for the stop `id`, unless that costs it a stop,
    // its theme or its reach.
    const withStopSwapped = (
      dayIdx: number,
      id: string,
      landmark: StopCandidate,
    ): SkeletonStop[] | undefined => {
      const before = skeletonsByDay[dayIdx];
      const others = before.flatMap((s) =>
        s.id === id ? [] : (stopById.get(s.id) ?? []),
      );
      const theme = dayThemes[dayIdx];
      if (
        others.length !== before.length - 1 ||
        closedOnDate(candidateById, landmark, datesByDay[dayIdx]) ||
        (theme &&
          before.some(onTheme(theme)) &&
          ![...others, landmark].some(onTheme(theme))) ||
        (isDistrictStop(candidateById, landmark) &&
          others.some((c) => isDistrictStop(candidateById, c))) ||
        others.some(
          (c) =>
            haversineKm(c.lat, c.lng, landmark.lat, landmark.lng) >
            DAY_APART_KM,
        )
      )
        return undefined;
      const skeleton = scheduleDay([...others, landmark], dayIdx);
      return skeleton.length === before.length ? skeleton : undefined;
    };
    // Neither for 留白 (ADR-0056): its empty days are meant to be empty.
    if (onOsm && !only) {
      for (let dayIdx = 0; dayIdx < dayCount; dayIdx++)
        if (skeletonsByDay[dayIdx].length === 0 && isReplaceable(dayIdx))
          skeletonsByDay[dayIdx] = await fillEmptyDay(dayIdx);
      await swapInLandmark();
      swapMinorStops();
    }

    // A day only claims its theme when it actually got an on-theme stop.
    const themeByDay = skeletonsByDay.map((skeleton, dayIdx) => {
      // A seasonal day is titled by its highlights, not the rotation.
      const theme = seasonalByDay[dayIdx]?.length
        ? undefined
        : dayThemes[dayIdx];
      return theme && skeleton.some(onTheme(theme)) ? theme : undefined;
    });
    const stopsByDay = await Promise.all(
      skeletonsByDay.map((skeleton, dayIdx) =>
        stopsWithFixedEvents(
          skeleton,
          fixedByDay[dayIdx] ?? [],
          buildStopCopy(skeleton, {
            themeLabel: themeByDay[dayIdx] && THEMES[themeByDay[dayIdx]].label,
            markLast: true,
          }),
          candidateById,
          currency,
          shelter.pickMode,
          preferenceIntent.selfDrive,
          isIslandCity(cityName),
        ),
      ),
    );

    return {
      stopsByDay,
      coreIdsByDay: skeletonsByDay.map((skeleton, dayIdx) => {
        const theme = dayThemes[dayIdx];
        if (!theme) return [];
        return skeleton
          .filter((c) => {
            const place = candidateById.get(c.id);
            return isCoreOfTheme(place?.types, theme, place?.name);
          })
          .map((c) => c.id);
      }),
      themeByDay,
    };
  } catch (err) {
    console.warn("[generateDayStopsViaScheduler] falling back to LLM:", err);
    return null;
  }
}

/** The places in town the traveler wants to go to (ADR-0056). */
export type WantedStops = {
  /** Each day's. */
  byDay: readonly PlaceCandidate[][];
  /** Those estimated not to fit: on any day that turns out to have the time. */
  spare: readonly PlaceCandidate[];
  /** 留白: nothing besides them and the fixed events. */
  only?: boolean;
};
/** How much later, in minutes, a day can start for the traveler's places. */
const WANTED_DAY_DELAYS = [0, 30, 60, 90, 120, 180, 240, 300];
const NO_WANTED_STOPS: WantedStops = { byDay: [], spare: [] };

export type ThemedDayStops = {
  stopsByDay: Array<Array<Record<string, unknown>>>;
  /** Each day's theme (plan/form-preference-wiring.md 1.4), undefined for a day without one. */
  themeByDay: (ThemeKey | undefined)[];
  /**
   * Each themed day's stops that are what its theme is about, by place id
   * (isCoreOfTheme, by Google type) — the stops carry no types: 上野阿美橫商店街
   * is a market, which its name doesn't say.
   */
  coreIdsByDay?: string[][];
};

/**
 * generateDayStops plus each day's theme, for callers that title the days.
 * The LLM fallback has no themes.
 */
export async function generateThemedDayStops(
  cityName: string,
  stayDays: number,
  currency: string,
  lockedPlaceIds: string[] = [],
  budget?: BudgetLevel,
  preferenceIntent: PreferenceIntent = NEUTRAL_PREFERENCE_INTENT,
  // Overrides only the first requested day's start time — used for the
  // trip's actual first day (flight arrival), see
  // scheduler/arrivalDayStart.ts and assembleItineraryDays.ts. undefined
  // preserves the existing per-preference/default behavior for every
  // existing caller (restructure/route.ts never passes this).
  firstDayStartMinute?: number,
  // Where the traveler stays in this city — stops are scored by distance from
  // it and each day's route starts there. Defaults to the city center.
  lodging?: { lat: number; lng: number },
  // Where the theme rotation continues from — the trip's sightseeing days so
  // far, so each city doesn't restart at the first theme.
  firstThemeIndex = 0,
  // Each day's 固定行程 — kept clear of other stops and slotted in by time.
  fixedByDay: DayFixedEvents[] = [],
  // Each day's seasonal highlights to see by day (seasonalHighlights.ts), on that day only.
  seasonalByDay: (PlaceCandidate[] | undefined)[] = [],
  // Each day's sunset, heat and rain (dayConditions.ts).
  conditionsByDay: (DayConditions | undefined)[] = [],
  // Days titled by something else (a day trip, a seasonal or film day): no theme, and the rotation skips them.
  ownTitleDays: ReadonlySet<number> = new Set(),
  // Each day's date (YYYY-MM-DD): a place goes on a day it's open (ADR-0033).
  datesByDay: (string | undefined)[] = [],
  // Each day's must-see places the traveler named in chat (ADR-0037), on that day only.
  mustSeeByDay: (PlaceCandidate[] | undefined)[] = [],
  // The places the traveler wants to go to (ADR-0056): kept before anything
  // else, though on another day when theirs has no time for them after all.
  wantedStops: WantedStops = NO_WANTED_STOPS,
): Promise<ThemedDayStops> {
  const scheduled = await generateDayStopsViaScheduler(
    cityName,
    stayDays,
    currency,
    lockedPlaceIds,
    budget,
    preferenceIntent,
    firstDayStartMinute,
    lodging,
    firstThemeIndex,
    fixedByDay,
    seasonalByDay,
    conditionsByDay,
    ownTitleDays,
    datesByDay,
    mustSeeByDay,
    wantedStops,
  );
  if (scheduled) return scheduled;
  // The model would plan its own days, without the traveler's places (ADR-0056).
  if (
    wantedStops.only ||
    wantedStops.byDay.flat().length > 0 ||
    wantedStops.spare.length > 0
  )
    throw new Error("the rule engine couldn't plan the traveler's places");
  const llmDays = await generateDayStopsWithLLM(cityName, stayDays, currency);
  // The fallback can't plan around them, but the booked events still show.
  const stopsByDay = llmDays.map((stops, dayIdx) => [
    ...stops,
    ...fixedEventStopsOnly(fixedByDay[dayIdx] ?? []),
  ]);
  return { stopsByDay, themeByDay: stopsByDay.map(() => undefined) };
}

export async function generateDayStops(
  ...args: Parameters<typeof generateThemedDayStops>
): Promise<Array<Array<Record<string, unknown>>>> {
  return (await generateThemedDayStops(...args)).stopsByDay;
}
