// PLAN-010 (#472, #473): the order the name list is translated in. The
// translation budget runs out before the list does, so the places a trip is
// most likely to show come first; the rest show their English or original
// name until there's budget for them.

import { haversineKm } from "@/lib/geo";

/** The cities PLAN-010 is accepted on: translated before other cities. */
export const ACCEPTANCE_CITIES = [
  { name: "東京", lat: 35.681, lng: 139.767 },
  { name: "首爾", lat: 37.566, lng: 126.978 },
  { name: "大阪", lat: 34.702, lng: 135.496 },
  { name: "釜山", lat: 35.18, lng: 129.076 },
] as const;

/** Other cities most trips to Japan and Korea go to. */
export const MAJOR_CITIES = [
  { name: "京都", lat: 35.011, lng: 135.768 },
  { name: "札幌", lat: 43.062, lng: 141.354 },
  { name: "福岡", lat: 33.59, lng: 130.401 },
  { name: "名古屋", lat: 35.171, lng: 136.882 },
  { name: "那霸", lat: 26.212, lng: 127.679 },
  { name: "濟州", lat: 33.499, lng: 126.531 },
] as const;

/** How far from a city's centre a place still counts as in that city. */
export const CITY_RADIUS_KM = 20;

/** Kana or Hangul: a reader of Chinese can't read the name as it is. */
export const UNREADABLE_NAME = /[぀-ヿｦ-ﾟ가-힯]/u;

export interface PriorityInput {
  group: string;
  sitelinks: number;
  name: string;
  name_en: string;
  zh_hint: string;
  lat: number;
  lng: number;
}

/**
 * 1 well known; 2 sights, lodging and stations in the acceptance cities;
 * 3 food there; 4 the other major cities; 5 elsewhere; 6 places with an
 * English name to show meanwhile. A name readable as it is, or with a
 * Chinese hint, costs nothing to convert, so it stays with its place.
 */
export function translationTier(task: PriorityInput): number {
  if (task.sitelinks > 0) return 1;
  const needsAi = !task.zh_hint && UNREADABLE_NAME.test(task.name);
  if (needsAi && task.name_en) return 6;
  if (nearest(task, ACCEPTANCE_CITIES) <= CITY_RADIUS_KM)
    return task.group === "restaurant" ? 3 : 2;
  if (nearest(task, MAJOR_CITIES) <= CITY_RADIUS_KM) return 4;
  return 5;
}

function nearest(
  at: { lat: number; lng: number },
  cities: readonly { lat: number; lng: number }[],
): number {
  return Math.min(
    ...cities.map((c) => haversineKm(at.lat, at.lng, c.lat, c.lng)),
  );
}

/** By tier; within one, best known, then nearest a listed city's centre. */
export function sortForTranslation<T extends PriorityInput>(
  tasks: readonly T[],
): (T & { tier: number })[] {
  const all = [...ACCEPTANCE_CITIES, ...MAJOR_CITIES];
  return tasks
    .map((task) => ({
      task: { ...task, tier: translationTier(task) },
      km: nearest(task, all),
    }))
    .sort(
      (a, b) =>
        a.task.tier - b.task.tier ||
        b.task.sitelinks - a.task.sitelinks ||
        a.km - b.km,
    )
    .map(({ task }) => task);
}
