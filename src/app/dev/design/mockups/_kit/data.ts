// Sample trip shared by the itinerary mock-ups: France → Italy, 5 days.
// Richer than the first mock-up (times, meals, areas, lodging) so each
// layout can show how it groups a real day. Nothing here calls an API.

export type ItemKind = "stop" | "meal" | "transit";
export type MealType = "breakfast" | "lunch" | "dinner";

export interface Item {
  id: string;
  kind: ItemKind;
  /** Start time, "HH:MM"; recomputed after every move (see retime). */
  time: string;
  minutes: number;
  name: string;
  note?: string;
  /** TWD for the whole party. */
  cost: number;
  rating?: number;
  /** Neighbourhood, e.g. 「左岸」. */
  area?: string;
  mealType?: MealType;
  /** Transit legs only. */
  from?: string;
  to?: string;
}

export interface Day {
  /** Stable identity of the day's plan: it survives reordering, while day, date and weekday follow the position. */
  id: string;
  day: number;
  /** e.g. 「5/10」. */
  date: string;
  weekday: string;
  city: string;
  theme: string;
  lodging: string;
  /** When the day starts, "HH:MM"; the first item begins here. */
  start: string;
  kind?: "transit";
}

export const TRIP = {
  title: "法國義大利之旅",
  party: "2 人",
  partySize: 2,
  length: "5 天 4 夜",
  range: "5/10 – 5/14",
  currency: "TWD",
};

export const DAYS: Day[] = [
  { id: "d1", day: 1, date: "5/10", weekday: "週一", city: "巴黎", theme: "抵達，先在左岸散步", lodging: "Hôtel du Lys・拉丁區", start: "14:00" },
  { id: "d2", day: 2, date: "5/11", weekday: "週二", city: "巴黎", theme: "鐵塔與塞納河", lodging: "Hôtel du Lys・拉丁區", start: "08:30" },
  { id: "d3", day: 3, date: "5/12", weekday: "週三", city: "巴黎", theme: "羅浮宮一整天", lodging: "Hôtel du Lys・拉丁區", start: "09:00" },
  { id: "d4", day: 4, date: "5/13", weekday: "週四", city: "比薩", theme: "飛往義大利", lodging: "Hotel Bologna・比薩車站", start: "09:00", kind: "transit" },
  { id: "d5", day: 5, date: "5/14", weekday: "週五", city: "比薩", theme: "斜塔與奇蹟廣場", lodging: "當天返程", start: "09:00" },
];

export const MEAL_LABEL: Record<MealType, string> = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐" };

export const INITIAL_ITEMS: Record<number, Item[]> = {
  1: [
    { id: "1a", kind: "stop", time: "14:00", minutes: 75, name: "盧森堡公園", note: "坐在綠色鐵椅上看巴黎人散步，剛下飛機很適合慢慢來。", cost: 0, rating: 4.7, area: "左岸" },
    { id: "1b", kind: "stop", time: "15:35", minutes: 90, name: "聖日耳曼德佩", note: "花神與雙叟咖啡館都在這，順路逛書店。", cost: 450, rating: 4.5, area: "左岸" },
    { id: "1c", kind: "meal", time: "19:00", minutes: 90, name: "Le Comptoir du Relais", mealType: "dinner", cost: 2600, rating: 4.4, area: "左岸" },
  ],
  2: [
    { id: "2a", kind: "meal", time: "08:30", minutes: 40, name: "Café de Flore", mealType: "breakfast", cost: 900, rating: 4.2, area: "左岸" },
    { id: "2b", kind: "stop", time: "09:30", minutes: 120, name: "艾菲爾鐵塔", note: "預約 10:00 登頂，先上二樓再轉頂樓。", cost: 2100, rating: 4.7, area: "第七區" },
    { id: "2c", kind: "meal", time: "12:30", minutes: 75, name: "Les Cocottes", mealType: "lunch", cost: 1800, rating: 4.5, area: "第七區" },
    { id: "2d", kind: "stop", time: "14:15", minutes: 60, name: "塞納河遊船", note: "從鐵塔下的碼頭上船，繞一圈約一小時。", cost: 1100, rating: 4.4, area: "塞納河" },
  ],
  3: [
    { id: "3a", kind: "stop", time: "09:00", minutes: 240, name: "羅浮宮", note: "從金字塔入口進，先看德農館再去黎塞留館。", cost: 1500, rating: 4.7, area: "第一區" },
    { id: "3b", kind: "meal", time: "13:30", minutes: 60, name: "Café Marly", mealType: "lunch", cost: 2200, rating: 4.1, area: "第一區" },
    { id: "3c", kind: "stop", time: "15:00", minutes: 60, name: "杜樂麗花園", note: "羅浮宮出來直接散步過去。", cost: 0, rating: 4.6, area: "第一區" },
  ],
  4: [
    { id: "4a", kind: "stop", time: "09:00", minutes: 60, name: "瑪黑區早市", note: "飛機是下午，早上還能逛一圈。", cost: 300, rating: 4.5, area: "瑪黑區" },
    { id: "4t", kind: "transit", time: "13:20", minutes: 100, name: "國際線 巴黎 → 比薩", from: "巴黎", to: "比薩", cost: 3200 },
    { id: "4b", kind: "meal", time: "19:30", minutes: 75, name: "Osteria dei Cavalieri", mealType: "dinner", cost: 1900, rating: 4.6, area: "比薩舊城" },
  ],
  5: [
    { id: "5a", kind: "stop", time: "09:00", minutes: 120, name: "比薩斜塔", note: "登塔要預約時段；傍晚光線柔和。", cost: 1050, rating: 4.6, area: "奇蹟廣場" },
    { id: "5b", kind: "stop", time: "11:20", minutes: 45, name: "比薩主教座堂", note: "就在斜塔旁，免費但要先拿入場券。", cost: 0, rating: 4.7, area: "奇蹟廣場" },
  ],
};

export const QUICK_REPLIES = ["找更便宜的", "縮短行程", "換成室內行程"] as const;

export type Message = { id: number; role: "user" | "assistant"; text: string; context?: string; replies?: boolean };

export const INITIAL_MESSAGES: Message[] = [
  { id: 1, role: "user", text: "第 3 天想輕鬆一點", context: "第 3 天：羅浮宮一整天" },
  { id: 2, role: "assistant", text: "可以把羅浮宮縮成半天，下午改去杜樂麗花園和橘園美術館。要我這樣調整嗎？", replies: true },
];

export const MOCK_REPLY = "（候選畫面：這裡不會呼叫 AI）收到，我會照這個方向重新規劃。";

export function formatCost(cost: number) {
  return cost === 0 ? "免費" : `NT$${cost.toLocaleString("en-US")}`;
}

export function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} 分鐘` : m === 0 ? `${h} 小時` : `${h} 小時 ${m} 分`;
}

export type TimeOfDay = "morning" | "afternoon" | "evening";
export const TIME_OF_DAY_LABEL: Record<TimeOfDay, string> = { morning: "上午", afternoon: "下午", evening: "晚上" };

export function timeOfDay(time: string): TimeOfDay {
  const hour = Number(time.slice(0, 2));
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

function toMinutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function toTime(total: number) {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Gap left between two items for getting from one to the next. */
const TRAVEL_GAP_MINUTES = 25;

/**
 * Lay the day out again after a move: the first item starts at the day's
 * start, then each one when the previous ends plus a travel gap. Meals keep
 * their own time when that is later, so dinner stays in the evening.
 */
export function retime(list: Item[], dayStart: string): Item[] {
  let cursor = toMinutes(dayStart);
  return list.map((item) => {
    const own = toMinutes(item.time);
    const start = item.kind === "meal" ? Math.max(cursor, own) : cursor;
    cursor = start + item.minutes + TRAVEL_GAP_MINUTES;
    return start === own ? item : { ...item, time: toTime(start) };
  });
}

export function itemLabel(item: Item | undefined) {
  if (!item) return "項目";
  return item.kind === "meal" && item.mealType ? `${MEAL_LABEL[item.mealType]}・${item.name}` : item.name;
}

export interface StayGroup {
  lodging: string;
  days: Day[];
  /** Nights spent there: days that end at this lodging. */
  nights: number;
}

/** Consecutive days at the same lodging, for the small 「同住」 grouping (not the main structure). */
export function stayGroups(days: Day[]): StayGroup[] {
  const groups: StayGroup[] = [];
  for (const day of days) {
    const last = groups.at(-1);
    if (last && last.lodging === day.lodging) last.days.push(day);
    else groups.push({ lodging: day.lodging, days: [day], nights: 0 });
  }
  for (const group of groups) group.nights = group.lodging === "當天返程" ? 0 : group.days.length;
  return groups;
}

/** e.g. 「14:00–20:30」: from the first start to the last end. */
export function daySpan(items: Item[]) {
  if (items.length === 0) return "";
  const last = items.at(-1)!;
  const end = Number(last.time.slice(0, 2)) * 60 + Number(last.time.slice(3, 5)) + last.minutes;
  return `${items[0].time}–${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}
