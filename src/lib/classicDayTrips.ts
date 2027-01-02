import { z } from "zod";
import { getMockMode } from "@/lib/mockAi";
import { generateObject } from "@/lib/llm";
import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";
import { prisma } from "@/lib/db";
import {
  searchTextCandidates,
  type PlaceCandidate,
} from "@/lib/fetchCityRestaurants";
import { getCityCenter } from "@/lib/placesTextSearch";
import { haversineKm } from "@/lib/geo";
import { pickHighlightMatch } from "@/lib/seasonalHighlights";
import type { DayFixedEvents } from "@/lib/fixedEvents";
import type { DayTripTravel } from "@/lib/passengerRail";
import { claudeSightScore } from "@/lib/osm/ranking";
import type { PlaceSource } from "@/lib/placeSource";
import { parkStayMinutes } from "@/lib/parkStay";
import { osmFieldsOf } from "@/lib/placeStorage";
import { crossesToTaiwanIsland, goesRoundBay } from "@/lib/seaCrossings";

// 經典一日遊 (plan/form-preference-wiring.md 1.4, phase 3c-3): the day trips
// a city is known for — 鎌倉, 箱根, 日光 from 東京 — which lie beyond Nearby
// Search's 50km (suburbTrips.ts only reached 昭和紀念公園). The model lists
// the towns and a few sights in each, Text Search confirms them, and the
// day is spent there: train or car out, 2-3 sights, lunch, back.

// The interests a town can suit, the form's own tags.
const TRIP_INTERESTS = [
  "culture",
  "nature",
  "food",
  "shopping",
  "water",
  "land",
] as const;

export const TripListSchema = z.object({
  trips: z
    .array(
      z.object({
        /** The town, as a map search would find it: 「鎌倉」. */
        town: z.string().min(1),
        /** Its best-known sights, by their own names. */
        sights: z.array(z.string().min(1)).default([]),
        interests: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});
export type TripList = z.infer<typeof TripListSchema>;

const MAX_LISTED = 5;
const MAX_SIGHTS = 3;

function systemPrompt(): string {
  return `你是旅遊規劃專家。請列出從使用者訊息裡的城市出發、最經典的當天來回一日遊目的地。

規則：
- 單程交通（火車或開車）大約 1～2 小時，離這座城市的市中心約 40～150 km；不要列這座城市的市區或近郊
- 最多 ${MAX_LISTED} 個，最有名的排前面
- 每個目的地列 2～${MAX_SIGHTS} 個當地最值得去的景點，寫地圖上搜得到的正式名稱；
  景點要彼此靠近，一天走得完
- interests 從這幾個選適合的：${TRIP_INTERESTS.join("、")}

回傳嚴格的 JSON（不要其他文字）：
{ "trips": [{ "town": "目的地", "sights": ["景點", "景點"], "interests": ["culture"] }] }${UNTRUSTED_INPUT_RULE}`;
}

/**
 * The model's classic day trips from a city, cached per city (not per
 * month — 鎌倉 is a day trip from 東京 all year). A failed call isn't cached.
 */
export async function listClassicDayTrips(
  city: string,
  model: string,
): Promise<TripList | undefined> {
  // MOCK_AI: no day trips, and nothing cached (see listSeasonalHighlights).
  const mock = getMockMode();
  if (mock) return mock === "error" ? undefined : { trips: [] };
  try {
    const cached = await prisma.classicDayTripCache.findUnique({
      where: { city },
    });
    if (cached) return TripListSchema.parse(JSON.parse(cached.list));

    // The city can be typed by the traveler (restructure): tagged data, not instructions.
    const reply = await generateObject({
      model,
      system: systemPrompt(),
      user: wrapUntrusted(city),
      schema: TripListSchema,
    });
    const list = {
      trips: reply.trips
        .slice(0, MAX_LISTED)
        .map((t) => ({ ...t, sights: t.sights.slice(0, MAX_SIGHTS) })),
    };
    await prisma.classicDayTripCache.upsert({
      where: { city },
      create: { city, list: JSON.stringify(list) },
      update: { list: JSON.stringify(list) },
    });
    return list;
  } catch (err) {
    console.warn(`[classicDayTrips] ${city}: failed`, err);
    return undefined;
  }
}

/** Towns that suit the traveler's interests first, otherwise the model's order (most famous first). */
export function byInterest<T extends { interests: string[] }>(
  trips: T[],
  interests: string[],
): T[] {
  const fit = (t: T) => t.interests.filter((i) => interests.includes(i)).length;
  return trips
    .map((t, i) => ({ t, i }))
    .sort((a, b) => fit(b.t) - fit(a.t) || a.i - b.i)
    .map(({ t }) => t);
}

// About an hour to two out (plan 3c-3), straight-line. 鎌倉, the classic
// day trip from 東京, is only ~45km from Tokyo Station as the crow flies.
export const MIN_CLASSIC_KM = 40;
export const MAX_CLASSIC_KM = 150;
// The sights are within walking or a short ride of the town's center.
export const SIGHT_RADIUS_KM = 15;
const MIN_SIGHTS = 2;
/**
 * A sight this famous, the top of Claude's scale, is worth the day by itself
 * (下龍灣 from 河內, #655). Only OpenStreetMap places have a fame.
 */
export const WHOLE_DAY_FAME = claudeSightScore(10);

export type ClassicDayTrip = {
  town: string;
  km: number;
  sights: PlaceCandidate[];
};

/**
 * The first listed town, by the traveler's interests, that is really
 * 50-150km out (getCityCenter, cached), that `accept` takes (not a town the
 * route already stays in, nor, on an OpenStreetMap trip, one a long way round
 * a bay, ADR-0076, or on an island off Taiwan, #787), and where Text Search confirms at least 2 sights
 * (cached Pro requests). When no town has 2, the first with a sight of
 * WHOLE_DAY_FAME, that sight alone, or for which `topSightsOf` knows sights
 * whatever the model called them (ADR-0074). Undefined when none.
 */
export async function findClassicDayTrip(
  city: string,
  center: { lat: number; lng: number },
  placeSource: PlaceSource,
  interests: string[],
  model: string,
  usedPlaceIds: Set<string>,
  acceptTown: (townCenter: {
    lat: number;
    lng: number;
  }) => Promise<boolean> = async () => true,
  acceptSight: (place: PlaceCandidate) => Promise<boolean> = async () => true,
  topSightsOf: (townCenter: {
    lat: number;
    lng: number;
  }) => Promise<PlaceCandidate[] | undefined> = async () => undefined,
): Promise<ClassicDayTrip | undefined> {
  const list = await listClassicDayTrips(city, model);
  let fallback: ClassicDayTrip | undefined;
  for (const trip of byInterest(list?.trips ?? [], interests)) {
    const townCenter = await getCityCenter(trip.town, placeSource).catch(
      () => null,
    );
    if (!townCenter) continue;
    const km = haversineKm(
      center.lat,
      center.lng,
      townCenter.lat,
      townCenter.lng,
    );
    if (
      km < MIN_CLASSIC_KM ||
      km > MAX_CLASSIC_KM ||
      (placeSource.name === "osm" &&
        (goesRoundBay(center, townCenter) ||
          crossesToTaiwanIsland(center, townCenter))) ||
      !(await acceptTown(townCenter))
    )
      continue;

    const taken = new Set(usedPlaceIds);
    const sights: PlaceCandidate[] = [];
    for (const name of trip.sights) {
      const found = await searchTextCandidates(
        name,
        townCenter,
        placeSource,
        SIGHT_RADIUS_KM * 1000,
      ).catch(() => [] as PlaceCandidate[]);
      const place = pickHighlightMatch(
        found.filter(
          (p) =>
            haversineKm(townCenter.lat, townCenter.lng, p.lat, p.lng) <=
            SIGHT_RADIUS_KM,
        ),
        townCenter,
        taken,
      );
      if (!place || !(await acceptSight(place))) continue;
      taken.add(place.placeId);
      sights.push(place);
    }
    if (sights.length >= MIN_SIGHTS) return { town: trip.town, km, sights };
    if (fallback) continue;
    const instead =
      sights.length === 1 && (sights[0].fame ?? 0) >= WHOLE_DAY_FAME
        ? sights
        : await topSightsOf(townCenter);
    if (instead) fallback = { town: trip.town, km, sights: instead };
  }
  return fallback;
}

export const SIGHT_MINUTES = 90;
/** At the only sight of the day, lunch included, as long as the rides leave it. */
export const ONLY_SIGHT_MINUTES = 300;
export const BETWEEN_SIGHTS_MINUTES = 20;
const LUNCH_MINUTES = 60;

const MIN_TRAVEL_MINUTES = 45;
const MAX_TRAVEL_MINUTES = 150;

/**
 * One-way travel time, roughly: a train ride with transfers, or the drive, is
 * about a minute a km. With a `detour` round a bay (goesRoundBay) the distance
 * says little, and it is the longest.
 */
export function travelMinutes(km: number, detour = false): number {
  if (detour) return MAX_TRAVEL_MINUTES;
  return Math.min(
    MAX_TRAVEL_MINUTES,
    Math.max(MIN_TRAVEL_MINUTES, Math.round(km)),
  );
}

/** How many sights a day out has time for, between a ride there and back this long. */
export function sightsThatFit(rideMinutes: number, dayMinutes: number): number {
  const forSights =
    dayMinutes - rideMinutes * 2 - LUNCH_MINUTES + BETWEEN_SIGHTS_MINUTES;
  return Math.max(
    0,
    Math.floor(forSights / (SIGHT_MINUTES + BETWEEN_SIGHTS_MINUTES)),
  );
}

export const hoursLabel = (minutes: number) => {
  const h = Math.round((minutes / 60) * 2) / 2;
  return `${h % 1 === 0 ? h : h.toFixed(1)} 小時`;
};

const TRAVEL_VERB: Record<DayTripTravel, string> = {
  drive: "開車",
  rail: "搭火車",
  bus: "搭巴士",
};

/**
 * The day when a well-known theme park is among its sights (#708, #715): the
 * park's long stay (parkStay.ts), lunch in it, and at most one sight more.
 * The first `chosen` sights are the day's own and always stay: the landmark
 * when the park is a companion (金橋 by 巴拿山). Without any, the one nearest
 * the park and not inside it, if the full stay still fits. Undefined without
 * a park, or when the day is too short for a longer stay than usual.
 */
export function parkDay(
  sights: readonly PlaceCandidate[],
  chosen: number,
  minutesThere: number,
): { sights: PlaceCandidate[]; stays: number[] } | undefined {
  const park = sights.find((s) => parkStayMinutes(s, sights));
  const fullStay = park && parkStayMinutes(park, sights);
  if (!park || !fullStay) return undefined;
  const timeLeft = (others: number) =>
    minutesThere - others * (SIGHT_MINUTES + BETWEEN_SIGHTS_MINUTES);

  const kept = sights.filter((s, i) => i < chosen || s === park);
  if (kept.length === 1 && timeLeft(1) >= fullStay) {
    const kmToPark = (s: PlaceCandidate) =>
      haversineKm(park.lat, park.lng, s.lat, s.lng);
    const [beside] = sights
      .filter(
        (s) => s !== park && !s.containingPlaceIds?.includes(park.placeId),
      )
      .sort((a, b) => kmToPark(a) - kmToPark(b));
    if (beside) kept.push(beside);
  }
  const parkMinutes = Math.min(fullStay, timeLeft(kept.length - 1));
  if (parkMinutes <= SIGHT_MINUTES) return undefined;
  return {
    sights: kept,
    stays: kept.map((s) => (s === park ? parkMinutes : SIGHT_MINUTES)),
  };
}

/**
 * The day as back-to-back blocks from the morning to `dayEndMinute`, one
 * per sight, so the city gets no stops that day: the way out is in the first
 * block, lunch after it, the way back in the last. Sights that don't fit
 * (a long ride out) are dropped, keeping at least two. A town's only sight
 * gets the time between the rides. A well-known theme park gets its long stay
 * (parkDay): no sight here is the day's own, so the park comes first.
 *
 * With `way.stays` the caller has fitted the day: every sight stays, for that
 * many minutes each, and lunch is within them.
 */
export function classicTripEvents(
  trip: ClassicDayTrip,
  city: string,
  dayStartMinute: number,
  dayEndMinute: number,
  travel: DayTripTravel,
  // Another way there than by road or rail — a boat to a neighbouring island
  // (islandDayTrips.ts): how long, and what the first and last sights say.
  way?: {
    minutes: number;
    out: string;
    back: string;
    stays?: readonly number[];
  },
): DayFixedEvents {
  const rideMinutes = way?.minutes ?? travelMinutes(trip.km);
  const count = Math.min(
    trip.sights.length,
    Math.max(
      MIN_SIGHTS,
      sightsThatFit(rideMinutes, dayEndMinute - dayStartMinute),
    ),
  );
  const park = way
    ? undefined
    : parkDay(trip.sights, 0, dayEndMinute - dayStartMinute - rideMinutes * 2);
  const stays = way?.stays ?? park?.stays;
  const sights =
    park?.sights ?? (stays ? trip.sights : trip.sights.slice(0, count));

  const usualMinutes =
    sights.length === 1 && !way
      ? Math.max(
          SIGHT_MINUTES,
          Math.min(
            ONLY_SIGHT_MINUTES,
            dayEndMinute - dayStartMinute - rideMinutes * 2,
          ),
        )
      : SIGHT_MINUTES;

  const by = TRAVEL_VERB[travel];
  let start = dayStartMinute;
  return sights.map((place, i) => {
    const first = i === 0;
    const last = i === sights.length - 1;
    const sightMinutes = stays?.[i] ?? usualMinutes;
    const begin = start;
    // What comes before the sight inside its block: the way out, or lunch
    // and a short hop. No gaps between blocks, or a city stop would slip in.
    const lead = first
      ? rideMinutes
      : (i === 1 && !stays ? LUNCH_MINUTES : 0) + BETWEEN_SIGHTS_MINUTES;
    const end = last
      ? Math.max(dayEndMinute, begin + lead + sightMinutes)
      : begin + lead + sightMinutes;
    start = end;
    const notes = [
      ...(first
        ? [
            way?.out ??
              `一日遊：從${city}${by}約 ${hoursLabel(rideMinutes)}到${trip.town}`,
          ]
        : []),
      ...(last
        ? [way?.back ?? `傍晚${by}回${city}，約 ${hoursLabel(rideMinutes)}`]
        : []),
    ];
    const minuteOfDay = begin + lead;
    return {
      block: { startMinute: begin, endMinute: end },
      stop: {
        id: crypto.randomUUID(),
        placeId: place.placeId,
        name: place.name,
        description: notes.join("。"),
        duration_minutes: sightMinutes,
        time_of_day: minuteOfDay < 12 * 60 ? "morning" : "afternoon",
        lat: place.lat,
        lng: place.lng,
        address: place.address,
        rating: place.rating ?? null,
        photoName: place.photoName ?? null,
        ...osmFieldsOf(place),
      },
    };
  });
}
