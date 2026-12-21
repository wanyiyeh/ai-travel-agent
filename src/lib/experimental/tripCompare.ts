// PLAN-009 (#458): the page that puts a city's OpenStreetMap trip next to its
// Google one, for the user to judge. Plain HTML from a local script, with no
// map. The Google trip is only ever held in memory (ADR-0004), so nothing
// here stores or logs. Experimental: nothing on the production path imports
// this module (a test checks).

import {
  displayNameOf,
  type OsmPlace,
} from "@/lib/experimental/osmGoogleFetch";
import { namesMatch, type EvalCity } from "@/lib/experimental/placeSourceEval";
import { haversineKm } from "@/lib/geo";

export type TripItem = {
  name?: string;
  placeId?: string;
  time_of_day?: string;
  lat?: number;
  lng?: number;
};
export type TripDay = {
  day?: number;
  waypointCity?: string;
  stops?: TripItem[];
  meals?: Record<string, TripItem | undefined>;
  accommodation?: TripItem;
};

export const MEALS = ["breakfast", "lunch", "dinner"] as const;
const MEAL_LABEL = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐" };
const SLOT_LABEL: Record<string, string> = {
  morning: "上午",
  afternoon: "下午",
  evening: "晚上",
};

/** National Museum of Korean Contemporary History contains another museum's whole name, 6 km away. */
const MUST_SEE_MAX_KM = 1;
/** Kana or Hangul: a Taiwanese reader can't read the name. */
const UNREADABLE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** Every name a place goes by; a Google place only has the one shown. */
export type NamesOf = (item: TripItem) => string[];

export const googleNamesOf: NamesOf = ({ name }) => (name ? [name] : []);
export function osmNamesOf(places: OsmPlace[]): NamesOf {
  const byId = new Map(places.map((p) => [p.id, p]));
  return (item) => Object.values(byId.get(item.placeId ?? "")?.names ?? {});
}

export interface TripStats {
  mustSee: string[];
  stops: number;
  emptyMeals: number;
  named: number;
  unreadable: number;
}

export function tripStats(
  days: TripDay[],
  mustSee: EvalCity["mustSee"],
  namesOf: NamesOf,
): TripStats {
  const stops = days.flatMap((d) => d.stops ?? []);
  const meals = days.flatMap((d) => MEALS.map((m) => d.meals?.[m]));
  // One lodging for the whole stay counts once.
  const lodgings = new Map(
    days.flatMap((d) =>
      d.accommodation?.name ? [[d.accommodation.name, d.accommodation]] : [],
    ),
  );
  const names = [...stops, ...meals, ...lodgings.values()].flatMap(
    (i) => i?.name ?? [],
  );
  return {
    mustSee: mustSee
      .filter((m) =>
        stops.some(
          (s) =>
            s.lat !== undefined &&
            s.lng !== undefined &&
            haversineKm(m.lat, m.lng, s.lat, s.lng) <=
              (m.maxKm ?? MUST_SEE_MAX_KM) &&
            namesMatch(m.names, namesOf(s)),
        ),
      )
      .map((m) => m.id),
    stops: stops.length,
    emptyMeals: meals.filter((m) => !m?.name).length,
    named: names.length,
    unreadable: names.filter((n) => UNREADABLE.test(n)).length,
  };
}

export type Side =
  | { state: "pending" }
  | { state: "failed"; reason: string }
  | { state: "ready"; days: TripDay[]; stats: TripStats };

export interface CityComparison {
  key: string;
  /** As shown, and in the local language for the OSM side's map searches. */
  title: string;
  localName: string;
  mustSeeTotal: number;
  osm: Side;
  google: Side;
  /** The OSM name as signed locally, when it isn't the one shown. */
  localNameOf: (item: TripItem) => string | undefined;
}

export function osmLocalNameOf(
  places: OsmPlace[],
  zhOf: ReadonlyMap<string, string> = new Map(),
): CityComparison["localNameOf"] {
  const byId = new Map(places.map((p) => [p.id, p]));
  return (item) => {
    const p = byId.get(item.placeId ?? "");
    if (!p) return undefined;
    // A lodging is listed by its area, so compare with the place, not the item.
    const shown = zhOf.get(p.id) ?? displayNameOf(p);
    return p.names.name !== shown ? p.names.name : undefined;
  };
}

/**
 * The trip as generated, each OSM place shown under its translated name
 * (#459). Applied after generation so the places stay the ones judged.
 */
export function withTranslatedNames(
  days: TripDay[],
  zhOf: ReadonlyMap<string, string>,
): TripDay[] {
  const rename = (item: TripItem | undefined) => {
    const zh = item?.placeId ? zhOf.get(item.placeId) : undefined;
    return zh ? { ...item, name: zh } : item;
  };
  return days.map((d) => ({
    ...d,
    ...(d.stops && { stops: d.stops.map((s) => rename(s) ?? s) }),
    ...(d.meals && {
      meals: Object.fromEntries(
        Object.entries(d.meals).map(([k, m]) => [k, rename(m)]),
      ),
    }),
    ...(d.accommodation && { accommodation: rename(d.accommodation) }),
  }));
}

/** Places a Taiwanese reader still can't read on the page, each once, in trip order. */
export function unreadableOsmPlaces(
  days: TripDay[],
  places: OsmPlace[],
): { place: OsmPlace; group: "sight" | "restaurant" | "lodging" }[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const items = [
    ...days.flatMap((d) => (d.stops ?? []).map((i) => ["sight", i] as const)),
    ...days.flatMap((d) =>
      MEALS.map((m) => ["restaurant", d.meals?.[m]] as const),
    ),
    ...days.map((d) => ["lodging", d.accommodation] as const),
  ];
  const out = new Map<string, ReturnType<typeof unreadableOsmPlaces>[number]>();
  for (const [group, item] of items) {
    const place = byId.get(item?.placeId ?? "");
    if (place && item?.name && UNREADABLE.test(item.name) && !out.has(place.id))
      out.set(place.id, { place, group });
  }
  return [...out.values()];
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** A link the reader opens; nothing here calls Google. */
export function mapsUrl(query: string, placeId?: string): string {
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", query);
  if (placeId) url.searchParams.set("query_place_id", placeId);
  return url.href;
}

type Source = "osm" | "google";

function itemHtml(
  city: CityComparison,
  source: Source,
  label: string,
  item: TripItem | undefined,
): string {
  const tag = `<span class="label">${esc(label)}</span>`;
  if (!item?.name)
    return `<li>${tag}<span class="empty">（沒有排到）</span></li>`;
  const local = source === "osm" ? city.localNameOf(item) : undefined;
  const href =
    source === "google"
      ? mapsUrl(item.name, item.placeId)
      : mapsUrl(`${local ?? item.name} ${city.localName}`);
  return `<li>${tag}<span class="place"><span>${esc(item.name)}</span>${
    local ? `<small>${esc(local)}</small>` : ""
  }<a href="${esc(href)}" target="_blank" rel="noreferrer" aria-label="在 Google 地圖開啟${esc(item.name)}">在 Google 地圖開啟</a></span></li>`;
}

function dayHtml(
  city: CityComparison,
  source: Source,
  day: TripDay | undefined,
): string {
  if (!day) return `<p class="empty">沒有這一天</p>`;
  const row = (label: string, item: TripItem | undefined) =>
    itemHtml(city, source, label, item);
  const stops = (day.stops ?? []).map((s) =>
    row(SLOT_LABEL[s.time_of_day ?? ""] ?? "景點", s),
  );
  return `<ul>${stops.join("") || `<li class="empty">沒有景點</li>`}</ul>
<ul class="meals">${MEALS.map((m) => row(MEAL_LABEL[m], day.meals?.[m])).join("")}${
    day.accommodation?.name ? row("住宿", day.accommodation) : ""
  }</ul>`;
}

const ATTRIBUTION: Record<Source, string> = {
  osm: `<p class="source">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>`,
  google: `<p class="source logo" translate="no"><picture><source srcset="/attribution/google-maps-logo-white.svg" media="(prefers-color-scheme: dark)"><img src="/attribution/google-maps-logo-gray.svg" alt="Google Maps" height="18"></picture></p>`,
};

function statsHtml(city: CityComparison, side: Side): string {
  if (side.state === "pending") return `<p class="empty">產生中…</p>`;
  if (side.state === "failed")
    return `<p class="failed">沒有產生成功：${esc(side.reason)}</p>`;
  const { stats } = side;
  return `<dl>
<div><dt>必去景點</dt><dd>${stats.mustSee.length} / ${city.mustSeeTotal}</dd></div>
<div><dt>景點數</dt><dd>${stats.stops}</dd></div>
<div><dt>空的三餐</dt><dd>${stats.emptyMeals}</dd></div>
<div><dt>名稱含假名或韓文</dt><dd>${stats.unreadable} / ${stats.named}</dd></div>
</dl>
<p class="hits">排進的必去景點：${esc(stats.mustSee.join("、") || "無")}</p>`;
}

function cityHtml(city: CityComparison): string {
  const daysOf = (side: Side) => (side.state === "ready" ? side.days : []);
  const count = Math.max(daysOf(city.osm).length, daysOf(city.google).length);
  const cell = (source: Source, body: string) =>
    `<div class="cell"><h4>${source === "osm" ? "OpenStreetMap 版" : "Google 版"}</h4>${body}${ATTRIBUTION[source]}</div>`;
  const rows = Array.from({ length: count }, (_, i) => {
    const at = (source: Source) =>
      city[source].state === "ready"
        ? dayHtml(city, source, daysOf(city[source])[i])
        : `<p class="empty">－</p>`;
    return `<h3>第 ${i + 1} 天</h3><div class="pair">${cell("osm", at("osm"))}${cell("google", at("google"))}</div>`;
  });
  return `<section id="${esc(city.key)}"><h2>${esc(city.title)}</h2>
<div class="pair">${cell("osm", statsHtml(city, city.osm))}${cell("google", statsHtml(city, city.google))}</div>
${rows.join("\n")}</section>`;
}

const STYLE = `
:root { color-scheme: light dark; --bg: #fafaf9; --card: #fff; --line: #d6d3d1; --text: #1c1917; --soft: #57534e; --link: #1d4ed8; --warn: #b91c1c; }
@media (prefers-color-scheme: dark) { :root { --bg: #1c1917; --card: #292524; --line: #57534e; --text: #fafaf9; --soft: #d6d3d1; --link: #93c5fd; --warn: #fca5a5; } }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 1100px; padding: 24px 16px 64px; background: var(--bg); color: var(--text); font: 16px/1.6 system-ui, "Noto Sans TC", "Microsoft JhengHei", sans-serif; }
h1 { font-size: 1.6rem; margin: 0 0 8px; } h2 { font-size: 1.4rem; margin: 48px 0 12px; } h3 { font-size: 1.1rem; margin: 28px 0 8px; } h4 { font-size: 1rem; margin: 0 0 8px; }
a { color: var(--link); } nav { display: flex; gap: 16px; margin: 12px 0; }
.banner { border: 1px solid var(--warn); color: var(--warn); border-radius: 8px; padding: 8px 12px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.cell { min-width: 0; display: flex; flex-direction: column; background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }
ul { list-style: none; margin: 0; padding: 0; } .meals { border-top: 1px solid var(--line); margin-top: 8px; padding-top: 8px; }
ul li { display: flex; gap: 12px; padding: 4px 0; } .label { flex: 0 0 2.5em; color: var(--soft); }
.place { min-width: 0; overflow-wrap: anywhere; } .place small { color: var(--soft); margin-left: 8px; } .place a { display: block; font-size: .85rem; }
dl { margin: 0; } dl div { display: flex; justify-content: space-between; } dt { color: var(--soft); } dd { margin: 0; font-variant-numeric: tabular-nums; }
.hits, .source { font-size: .85rem; color: var(--soft); } .source { margin: auto 0 0; padding-top: 12px; } .logo { padding: 10px 10px 5px; } .logo img { display: block; height: 18px; width: auto; }
.empty { color: var(--soft); } .failed { color: var(--warn); }
@media (max-width: 700px) { .pair { grid-template-columns: 1fr; } }
`;

export function comparePage(
  cities: CityComparison[],
  options: { fakeGoogle: boolean },
): string {
  const pending = cities.some(
    (c) => c.osm.state === "pending" || c.google.state === "pending",
  );
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${pending ? `<meta http-equiv="refresh" content="3">` : ""}<title>OpenStreetMap 與 Google 行程比較</title><style>${STYLE}</style></head>
<body><h1>OpenStreetMap 與 Google 行程比較</h1>
<p>兩版用相同的航班、中等預算、步調適中，由同一套規則引擎排出。請判斷三件事：</p>
<ol><li><strong>景點</strong>：代表景點有沒有排進去，有沒有明顯不值得去的地點</li>
<li><strong>餐廳</strong>：沒有評分時，挑出來的店能不能接受</li>
<li><strong>名稱</strong>：等中文翻譯完成後再判斷，現在顯示原文是正常的</li></ol>
${options.fakeGoogle ? `<p class="banner">試跑：Google 版是假資料，只用來檢查頁面，不能拿來判斷。</p>` : ""}
<nav>${cities.map((c) => `<a href="#${esc(c.key)}">${esc(c.title)}</a>`).join("")}</nav>
${cities.map(cityHtml).join("\n")}
</body></html>`;
}
