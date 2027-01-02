import { z } from "zod";
import { getMockMode } from "@/lib/mockAi";
import { generateObject } from "@/lib/llm";
import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";
import { prisma } from "@/lib/db";
import {
  searchTextCandidates,
  type PlaceCandidate,
} from "@/lib/fetchCityRestaurants";
import { haversineKm } from "@/lib/geo";
import { getClimate, meetsNeed } from "@/lib/climate";
import { isClosedForSeason } from "@/lib/enclosedAreas";
import { isClosedOn } from "@/lib/osm/openingHours";
import type { DayFixedEvents } from "@/lib/fixedEvents";
import type { PlaceSource } from "@/lib/placeSource";
import { osmFieldsOf } from "@/lib/placeStorage";

// 季節亮點 (plan/form-preference-wiring.md 1.12, phase 3c-2): one day per
// city built around what that city is known for in that month every year —
// 11月 京都's foliage, 4月 東京's cherry blossoms, winter illuminations.
// Dated festivals are left out: their dates move from year to year and the
// model gets them wrong. The model lists the places, Text Search confirms
// each exists near the city, and a snow sight needs last year's snow
// (climate.ts) — the model would happily send someone to see snow in Tokyo.

export const HighlightListSchema = z.object({
  /** Short day title, e.g. 「賞楓」. */
  label: z.string().default(""),
  highlights: z
    .array(
      z.object({
        /** The place's own name, as a map search would find it. */
        name: z.string().min(1),
        /** Best after dark (an illumination). */
        night: z.boolean().default(false),
        /** Only worth it with snow on the ground. */
        needsSnow: z.boolean().default(false),
        /** A cautious word on timing: 「通常在 11 月中下旬最美」. */
        note: z.string().default(""),
      }),
    )
    .default([]),
});
export type HighlightList = z.infer<typeof HighlightListSchema>;

const MAX_LISTED = 4;

function systemPrompt(month: number): string {
  return `你是旅遊規劃專家。請列出使用者訊息裡的城市在 ${month} 月最值得去的季節限定景點：每年這個月固定會有、
其他月份看不到或沒那麼好看的，例如賞楓、賞櫻、花海、雪景、冬季點燈。

規則：
- 只列「地點」，不列節慶或活動（祭典、煙火大會、市集）：活動日期每年不同
- 地點要在這座城市的市區或 30 km 內，寫地圖上搜得到的正式名稱
- 最多 ${MAX_LISTED} 個；這個月沒有明顯的季節亮點就回傳空陣列，不要硬湊
- note 寫一句保守的時機說明，例如「通常在 11 月中下旬最美，出發前可以查今年的狀況」，
  不要寫成今年一定會怎樣
- night：只有主要看點是晚上點燈的地點（例如冬季點燈）才填 true。賞櫻、賞楓的名所白天就值得去，
  即使有夜櫻、夜楓點燈也填 false
- needsSnow：要有積雪才值得去的地點填 true

回傳嚴格的 JSON（不要其他文字）：
{
  "label": "這一天的主題，2～4 個字，例如「賞楓」",
  "highlights": [{ "name": "地點名稱", "night": false, "needsSnow": false, "note": "時機說明" }]
}${UNTRUSTED_INPUT_RULE}`;
}

/**
 * The model's seasonal places for a city and month, cached per city and
 * month — an empty list too, since "nothing special this month" is an
 * answer. A failed call isn't cached, so it retries next time.
 */
export async function listSeasonalHighlights(
  city: string,
  month: number,
  model: string,
): Promise<HighlightList | undefined> {
  const cacheKey = `${city}|${month}`;
  // MOCK_AI: an empty list, never read from or written to the cache, which
  // would otherwise pin "nothing this month" on a real city.
  const mock = getMockMode();
  if (mock) return mock === "error" ? undefined : { label: "", highlights: [] };
  try {
    const cached = await prisma.seasonalHighlightCache.findUnique({
      where: { cacheKey },
    });
    if (cached) return HighlightListSchema.parse(JSON.parse(cached.list));

    const reply = await generateObject({
      model,
      system: systemPrompt(month),
      // The city can be typed by the traveler (restructure): tagged data, not instructions.
      user: `${wrapUntrusted(city)}\n${month} 月`,
      schema: HighlightListSchema,
    });
    const list = {
      ...reply,
      highlights: reply.highlights.slice(0, MAX_LISTED),
    };
    await prisma.seasonalHighlightCache.upsert({
      where: { cacheKey },
      create: { cacheKey, list: JSON.stringify(list) },
      update: { list: JSON.stringify(list) },
    });
    return list;
  } catch (err) {
    console.warn(`[seasonalHighlights] ${cacheKey}: failed`, err);
    return undefined;
  }
}

export type SeasonalHighlight = {
  place: PlaceCandidate;
  night: boolean;
  note: string;
};
export type SeasonalDay = { label: string; highlights: SeasonalHighlight[] };

// The prompt asks for 30km; a match further out is a same-named place elsewhere.
const MAX_HIGHLIGHT_KM = 30;
// A search for a foliage spot can land on a hotel or restaurant named after it —
// or on an area: 「箕面公園」 came back as Minookoen, the 箕面 neighbourhood
// (sublocality, political), not the park. 嵐山 and 目黑川 are scenic_spot and
// river, so leaving areas out doesn't lose them.
const NOT_A_SIGHT = [
  "lodging",
  "hotel",
  "restaurant",
  "food",
  "cafe",
  "bar",
  "store",
  "meal_takeaway",
  "political",
];
// Fewer than this and it's not a day's theme.
const MIN_HIGHLIGHTS = 2;
// How far apart a seasonal day's places may be — the same limit as any
// sightseeing day (itineraryCityGen.ts DAY_APART_KM). 東京's November list
// was 上野, 新宿御苑, 明治神宮外苑 and 井之頭公園, 18km end to end, all on one day.
const HIGHLIGHTS_APART_KM = 5;

/** The search result that is really the listed place: a sight, near the city, not used yet. */
export function pickHighlightMatch(
  candidates: PlaceCandidate[],
  center: { lat: number; lng: number },
  usedPlaceIds: Set<string>,
): PlaceCandidate | undefined {
  return candidates.find(
    (c) =>
      !usedPlaceIds.has(c.placeId) &&
      !c.types?.some((t) => NOT_A_SIGHT.includes(t)) &&
      haversineKm(center.lat, center.lng, c.lat, c.lng) <= MAX_HIGHLIGHT_KM,
  );
}

/**
 * A city's seasonal day for a trip date: the listed places that Text Search
 * confirms (each a cached Pro request), a snow sight only with last year's
 * snow. Undefined with fewer than MIN_HIGHLIGHTS.
 */
export async function findSeasonalDay(
  city: string,
  center: { lat: number; lng: number },
  placeSource: PlaceSource,
  tripDate: string,
  model: string,
  usedPlaceIds: Set<string>,
): Promise<SeasonalDay | undefined> {
  const list = await listSeasonalHighlights(
    city,
    Number(tripDate.slice(5, 7)),
    model,
  );
  if (!list || list.highlights.length < MIN_HIGHLIGHTS) return undefined;

  const snowy = list.highlights.some((h) => h.needsSnow)
    ? meetsNeed("snow", await getClimate(center.lat, center.lng, tripDate))
    : false;
  const wanted = list.highlights.filter((h) => !h.needsSnow || snowy);
  const matches = await Promise.all(
    wanted.map((h) =>
      searchTextCandidates(
        h.name,
        center,
        placeSource,
        MAX_HIGHLIGHT_KM * 1000,
        undefined,
        // Google's seasonal days stay as they were.
        placeSource.name === "osm" ? { sightsOnly: true } : {},
      ).catch(() => [] as PlaceCandidate[]),
    ),
  );

  const taken = new Set(usedPlaceIds);
  const found: { place: PlaceCandidate; night: boolean; note: string }[] = [];
  wanted.forEach((h, i) => {
    // Nothing for a Google place, whose seasonal days stay as they were.
    const open = matches[i].filter((p) => {
      const access = placeSource.accessOf?.(p.placeId);
      return (
        !access ||
        (!isClosedForSeason(p, tripDate, access.closedMonths) &&
          isClosedOn(p.openingHours, tripDate) !== true)
      );
    });
    const place = pickHighlightMatch(open, center, taken);
    if (!place) return;
    taken.add(place.placeId);
    found.push({ place, night: h.night, note: h.note });
  });
  if (found.length < MIN_HIGHLIGHTS) return undefined;

  // One evening per day: a spring list came back all night (夜櫻), and four
  // places were booked for the same 18:30 slot while the daytime filled with
  // unrelated sights. The rest are worth seeing by day anyway.
  const highlights: SeasonalHighlight[] = [];
  for (const h of nearbyHighlights(found)) {
    highlights.push({
      ...h,
      night: h.night && !highlights.some((x) => x.night),
    });
  }
  return { label: list.label.trim() || "季節限定", highlights };
}

/**
 * The most places of the list that are all within HIGHLIGHTS_APART_KM of each
 * other, in list order (the model lists the best first, so a tie goes to the
 * group with the earlier places). With no two that close, the first alone:
 * 大阪's October list was 箕面公園 and 大阪城公園, 18.8km apart, and a season
 * the traveler asked for shouldn't vanish over it — 箕面 then has the day,
 * 大阪城 stays in the city's pool for another one.
 */
export function nearbyHighlights<
  T extends { place: { lat: number; lng: number } },
>(found: T[]): T[] {
  let best: number[] = found.length > 0 ? [0] : [];
  // At most MAX_LISTED places, so every subset is few enough to check.
  for (let mask = 1; mask < 1 << found.length; mask++) {
    const group = found.map((_, i) => i).filter((i) => mask & (1 << i));
    const earlier =
      group.length > best.length ||
      (group.length === best.length && isEarlier(group, best));
    if (!earlier) continue;
    const close = group.every((a) =>
      group.every(
        (b) =>
          haversineKm(
            found[a].place.lat,
            found[a].place.lng,
            found[b].place.lat,
            found[b].place.lng,
          ) <= HIGHLIGHTS_APART_KM,
      ),
    );
    if (close) best = group;
  }
  return best.map((i) => found[i]);
}

/** Whether index list `a` comes before `b` (same length), first differing index lower. */
function isEarlier(a: number[], b: number[]): boolean {
  const k = a.findIndex((v, i) => v !== b[i]);
  return k !== -1 && a[k] < b[k];
}

// An illumination after dinner time's start, before the last trains.
const NIGHT_START_MINUTE = 18 * 60 + 30;
const NIGHT_MINUTES = 90;

/** A night highlight as an evening block, like a booked show. */
export function nightHighlightEvent(
  h: SeasonalHighlight,
): DayFixedEvents[number] {
  return {
    block: {
      startMinute: NIGHT_START_MINUTE,
      endMinute: NIGHT_START_MINUTE + NIGHT_MINUTES,
    },
    stop: {
      id: crypto.randomUUID(),
      placeId: h.place.placeId,
      name: h.place.name,
      description: h.note || "晚上點燈後最美",
      duration_minutes: NIGHT_MINUTES,
      time_of_day: "evening",
      lat: h.place.lat,
      lng: h.place.lng,
      address: h.place.address,
      rating: h.place.rating ?? null,
      photoName: h.place.photoName ?? null,
      ...osmFieldsOf(h.place),
    },
  };
}

/** Whether any of the day's highlights, by day or by night, made it into its stops. */
export const hasHighlight = (
  day: SeasonalDay,
  stops: readonly { placeId?: unknown }[],
): boolean =>
  day.highlights.some((h) => stops.some((s) => s.placeId === h.place.placeId));

/**
 * Which of a city's sightseeing days a themed day (seasonal, film) takes:
 * free of fixed events and of `taken` days (the day trip, another theme),
 * the arrival day last.
 */
export function seasonalDayIndex(
  dayEventCounts: number[],
  taken: number | undefined | (number | undefined)[],
): number | undefined {
  const takenDays = Array.isArray(taken) ? taken : [taken];
  const free = dayEventCounts
    .map((n, i) => i)
    .filter((i) => dayEventCounts[i] === 0 && !takenDays.includes(i));
  return free.find((i) => i > 0) ?? free[0];
}
