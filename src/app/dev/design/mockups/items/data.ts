// One sample day for the item-layout comparison: every kind of item
// (sight, three meals, a long-distance train) and every way of getting from
// one to the next (walk, metro, taxi). Nothing here calls an API.

export type Kind = "stop" | "breakfast" | "lunch" | "dinner" | "transit";
export type Mode = "walk" | "metro" | "taxi";

export interface Entry {
  id: string;
  kind: Kind;
  name: string;
  /** "HH:MM"; recomputed after every move (see retime). */
  time: string;
  minutes: number;
  /** TWD for the whole party. */
  cost: number;
  /** Google rating; rides have none. */
  rating?: number;
}

/** How to get from one item to the next. Legs belong to positions, not items: after a move they are recalculated. */
export interface Leg {
  mode: Mode;
  minutes: number;
}

export const DAY = { title: "第 2 天", date: "5/11 週二", route: "巴黎 → 里昂", start: "08:30" };

export const ENTRIES: Entry[] = [
  { id: "a", kind: "breakfast", name: "Café de Flore", time: "08:30", minutes: 40, cost: 900, rating: 4.2 },
  { id: "b", kind: "stop", name: "艾菲爾鐵塔", time: "09:30", minutes: 120, cost: 2100, rating: 4.7 },
  { id: "c", kind: "lunch", name: "Les Cocottes", time: "11:40", minutes: 75, cost: 1800, rating: 4.5 },
  { id: "d", kind: "stop", name: "塞納河遊船", time: "13:00", minutes: 60, cost: 1100, rating: 4.4 },
  { id: "e", kind: "transit", name: "TGV 巴黎 → 里昂", time: "15:00", minutes: 120, cost: 2800 },
  { id: "f", kind: "dinner", name: "Daniel et Denise", time: "19:00", minutes: 90, cost: 2400, rating: 4.6 },
];

/** LEGS[i] is the way from the item at position i to the one at i + 1. */
export const LEGS: Leg[] = [
  { mode: "metro", minutes: 18 },
  { mode: "walk", minutes: 8 },
  { mode: "walk", minutes: 6 },
  { mode: "taxi", minutes: 22 },
  { mode: "metro", minutes: 15 },
];

export const KIND_LABEL: Record<Kind, string> = {
  stop: "景點",
  breakfast: "早餐",
  lunch: "午餐",
  dinner: "晚餐",
  transit: "交通",
};

export const MODE_LABEL: Record<Mode, string> = { walk: "步行", metro: "地鐵", taxi: "計程車" };

/** The three color groups: sights, meals, rides. */
export type Tone = "stop" | "meal" | "transit";
export const toneOf = (kind: Kind): Tone => (kind === "stop" ? "stop" : kind === "transit" ? "transit" : "meal");

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (total: number) => `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

/** Lay the day out again: each item starts when the previous ends plus its leg. Meals keep their own time when that is later. */
export function retime(list: Entry[], start = DAY.start): Entry[] {
  let cursor = toMinutes(start);
  return list.map((entry, index) => {
    if (index > 0) cursor += LEGS[index - 1]?.minutes ?? 0;
    const own = toMinutes(entry.time);
    // Round up to five minutes: nobody plans to arrive at 09:28.
    const arrive = Math.ceil(cursor / 5) * 5;
    const begin = entry.kind === "lunch" || entry.kind === "dinner" ? Math.max(arrive, own) : arrive;
    cursor = begin + entry.minutes;
    return { ...entry, time: toTime(begin) };
  });
}

export const endTime = (entry: Entry) => toTime(toMinutes(entry.time) + entry.minutes);

export function formatCost(cost: number) {
  return cost === 0 ? "免費" : `NT$${cost.toLocaleString("en-US")}`;
}

export function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} 分` : m === 0 ? `${h} 小時` : `${h} 小時 ${m} 分`;
}
