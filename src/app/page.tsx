"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  FixedEventsEditor,
  draftProblem,
  toFixedEvent,
  type FixedEventDraft,
} from "@/components/FixedEventsEditor";
import { useStreamingGenerate } from "@/hooks/useStreamingGenerate";
import TurnstileWidget from "@/components/TurnstileWidget";
import StreamingPreview from "@/components/StreamingPreview";
import { PlaceSourceProvider } from "@/components/PlaceSourceContext";
import type { TripPreferences, FlightInfo } from "@/lib/schemas";
import { MAX_TRIP_DAYS, PROMPT_INPUT_MAX_LENGTH } from "@/lib/inputLimits";
import { AIRPORTS, iataToCity } from "@/lib/airports";
import {
  destinationMatches,
  searchAirports,
  type AirportOption,
  type Destination,
} from "@/lib/airportOptions";
import { useAirportOptions } from "@/hooks/useAirportOptions";
import { useOpenDestinations } from "@/hooks/useOpenDestinations";
import { useTripOptions } from "@/hooks/useTripOptions";
import { WantedPlacesField } from "@/components/WantedPlacesField";
import { addPlaceNames } from "@/lib/wantedPlaceNames";

// Descriptions say what each choice actually changes (plan/form-preference-
// wiring.md 1.2/1.3) — pace is how long you stay, not a stop count.
const PACE_OPTIONS: {
  value: NonNullable<TripPreferences["pace"]>;
  label: string;
  desc: string;
}[] = [
  { value: "relaxed", label: "悠閒", desc: "每個景點約 2.5 小時以上" },
  { value: "moderate", label: "適中", desc: "每個景點約 2～3 小時" },
  { value: "intensive", label: "緊湊", desc: "每個景點約 1.5 小時內" },
];

const BUDGET_OPTIONS: {
  value: NonNullable<TripPreferences["budget"]>;
  label: string;
  desc: string;
}[] = [
  { value: "budget", label: "經濟實惠", desc: "青旅・每餐約 NT$400 內" },
  {
    value: "moderate",
    label: "中等消費",
    desc: "民宿、商務旅館・每餐約 NT$1,000 內",
  },
  {
    value: "luxury",
    label: "高端奢華",
    desc: "國際品牌飯店・每餐約 NT$1,000～3,000",
  },
];

const TRANSPORT_OPTIONS: {
  value: NonNullable<TripPreferences["transport"]>;
  label: string;
  desc: string;
}[] = [
  { value: "transit", label: "大眾運輸", desc: "步行和搭車" },
  {
    value: "drive",
    label: "自駕",
    desc: "抵達後在機場租車，景點之間開車，回程時在機場還車",
  },
];
// 國內: Taiwan's trains and buses, or the traveler's own car (domesticTrips.ts).
const DOMESTIC_TRANSPORT_OPTIONS: typeof TRANSPORT_OPTIONS = [
  { value: "transit", label: "大眾運輸", desc: "高鐵、台鐵、客運" },
  { value: "drive", label: "開自己的車", desc: "從家裡開車出發，景點之間開車" },
];
// To an island the car stays home: the plane or boat there, then a car or scooter rented on the island.
const ISLAND_TRANSPORT_OPTIONS: typeof TRANSPORT_OPTIONS = [
  {
    value: "transit",
    label: "大眾運輸",
    desc: "飛機或船過去，島上搭公車或計程車",
  },
  {
    value: "drive",
    label: "到島上租車或機車",
    desc: "飛機或船過去，到島上租車或機車，景點之間開車",
  },
];

// A one-option ChoiceRow works as a checkbox with its explanation underneath.
const INDOOR_OPTIONS: { value: "indoor"; label: string; desc: string }[] = [
  {
    value: "indoor",
    label: "室內行程為主",
    desc: "不想曬太陽、下雨也能玩：室內景點優先，戶外景點避開 11:00～15:00",
  },
];

// Ticked by default: untick to leave seasonal places out.
const SEASONAL_OPTIONS: { value: "seasonal"; label: string; desc: string }[] = [
  {
    value: "seasonal",
    label: "加入季節限定景點",
    desc: "依出發月份排一天季節主題，例如 11 月賞楓、4 月賞櫻、冬天的點燈",
  },
];

const START_TIME_OPTIONS: {
  value: NonNullable<TripPreferences["startTime"]>;
  label: string;
  desc: string;
}[] = [
  { value: "early", label: "早起", desc: "8:00 前出門" },
  { value: "normal", label: "一般", desc: "9:00 出門" },
  { value: "late", label: "晚起", desc: "11:00 後出門" },
];

type DietTag = NonNullable<TripPreferences["dietaryRestrictions"]>[number];
const DIET_OPTIONS: { value: DietTag; label: string }[] = [
  { value: "vegetarian", label: "素食" },
  { value: "vegan", label: "純素" },
  { value: "no_seafood", label: "不吃海鮮" },
  { value: "no_beef", label: "不吃牛" },
  { value: "halal", label: "清真" },
  { value: "no_spicy", label: "不吃辣" },
];

type DrinkTag = NonNullable<TripPreferences["drinks"]>[number];
const DRINK_OPTIONS: { value: DrinkTag; label: string }[] = [
  { value: "coffee", label: "咖啡" },
  { value: "tea", label: "抹茶／茶" },
  { value: "alcohol", label: "酒" },
];

// 同行者 (plan/form-preference-wiring.md 1.5). 獨旅 can't go with 親子 or 長輩:
// choosing one side clears the other. 寵物 goes with any, at home only.
type CompanionTag = NonNullable<TripPreferences["companions"]>[number];
const COMPANION_OPTIONS: { value: CompanionTag; label: string }[] = [
  { value: "solo", label: "獨旅" },
  { value: "kids", label: "親子" },
  { value: "seniors", label: "長輩" },
];
const DOMESTIC_COMPANION_OPTIONS: typeof COMPANION_OPTIONS = [
  ...COMPANION_OPTIONS,
  { value: "pets", label: "寵物" },
];

const INTEREST_OPTIONS: {
  value: NonNullable<TripPreferences["interests"]>[number];
  label: string;
}[] = [
  { value: "food", label: "美食" },
  { value: "culture", label: "文化歷史" },
  { value: "nature", label: "自然景觀" },
  { value: "shopping", label: "購物" },
  { value: "water", label: "水上活動" },
  { value: "land", label: "陸上活動" },
  { value: "film", label: "影劇追星" },
];
// 國內 only (plan 1.10); 影劇追星 is for trips abroad.
const DOMESTIC_INTERESTS = new Set<string>([
  "night_market",
  "old_street",
  "hot_spring",
  "camping",
]);
const DOMESTIC_INTEREST_OPTIONS: typeof INTEREST_OPTIONS = [
  ...INTEREST_OPTIONS.filter((o) => o.value !== "film"),
  { value: "night_market", label: "夜市" },
  { value: "old_street", label: "老街" },
  { value: "hot_spring", label: "溫泉" },
  { value: "camping", label: "露營" },
];

/** 「你的名字, 灌籃高手」 → up to 3 titles (or 想買什麼 items); full-width commas and 、 count too. */
function splitFilmTitles(text: string, maxLength = 60): string[] | undefined {
  const titles = text
    .split(/[,，、]/)
    .map((t) => t.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, 3);
  return titles.length ? titles : undefined;
}

// 國內: places in Taiwan, the islands grouped apart (airports.ts TW-xxx).
const DOMESTIC_OPTIONS: AirportOption[] = Object.entries(AIRPORTS)
  .filter(([, airport]) => airport.domestic)
  .map(([code, airport]) => ({
    code,
    name: airport.cityZh,
    country: airport.island ? "離島" : "台灣",
  }));

type NearbySuggestion = {
  name: string;
  country: string;
  transitTime: string;
  mode: string;
};

const ROUTE_NEARBY: Record<string, NearbySuggestion[]> = {
  "VIE-PRG": [
    {
      name: "布達佩斯",
      country: "匈牙利",
      transitTime: "2.5小時",
      mode: "火車",
    },
    {
      name: "布拉提斯拉瓦",
      country: "斯洛伐克",
      transitTime: "1小時",
      mode: "火車",
    },
    {
      name: "薩爾茲堡",
      country: "奧地利",
      transitTime: "2.5小時",
      mode: "火車",
    },
  ],
  "PRG-VIE": [
    {
      name: "布達佩斯",
      country: "匈牙利",
      transitTime: "2.5小時",
      mode: "火車",
    },
    {
      name: "布拉提斯拉瓦",
      country: "斯洛伐克",
      transitTime: "1小時",
      mode: "火車",
    },
  ],
  "VIE-BUD": [
    {
      name: "布拉提斯拉瓦",
      country: "斯洛伐克",
      transitTime: "1小時",
      mode: "火車",
    },
  ],
  "BUD-PRG": [
    {
      name: "布拉提斯拉瓦",
      country: "斯洛伐克",
      transitTime: "2小時",
      mode: "火車",
    },
    { name: "維也納", country: "奧地利", transitTime: "2.5小時", mode: "火車" },
  ],
  "CDG-BCN": [
    { name: "里昂", country: "法國", transitTime: "2小時", mode: "TGV高鐵" },
    { name: "馬賽", country: "法國", transitTime: "3小時", mode: "TGV高鐵" },
  ],
  "CDG-MAD": [
    { name: "波爾多", country: "法國", transitTime: "2小時", mode: "TGV高鐵" },
    {
      name: "塞維利亞",
      country: "西班牙",
      transitTime: "2小時",
      mode: "AVE高鐵",
    },
  ],
  "LIS-MAD": [
    { name: "波爾圖", country: "葡萄牙", transitTime: "3小時", mode: "火車" },
    {
      name: "塞維利亞",
      country: "西班牙",
      transitTime: "2.5小時",
      mode: "巴士",
    },
  ],
  "CPH-ARN": [
    { name: "哥特堡", country: "瑞典", transitTime: "3小時", mode: "火車" },
    { name: "馬爾默", country: "瑞典", transitTime: "35分鐘", mode: "火車" },
  ],
  "NRT-KIX": [
    { name: "名古屋", country: "日本", transitTime: "1.5小時", mode: "新幹線" },
    { name: "京都", country: "日本", transitTime: "2.5小時", mode: "新幹線" },
    { name: "奈良", country: "日本", transitTime: "45分鐘", mode: "近鐵" },
  ],
  "KIX-NRT": [
    { name: "京都", country: "日本", transitTime: "15分鐘", mode: "新幹線" },
    { name: "名古屋", country: "日本", transitTime: "1小時", mode: "新幹線" },
    { name: "廣島", country: "日本", transitTime: "1.5小時", mode: "新幹線" },
  ],
  "NGO-KIX": [
    { name: "京都", country: "日本", transitTime: "35分鐘", mode: "新幹線" },
    { name: "奈良", country: "日本", transitTime: "1小時", mode: "近鐵" },
    { name: "神戶", country: "日本", transitTime: "1.5小時", mode: "新幹線" },
  ],
  "KIX-NGO": [
    { name: "京都", country: "日本", transitTime: "15分鐘", mode: "新幹線" },
    { name: "奈良", country: "日本", transitTime: "45分鐘", mode: "近鐵" },
    { name: "廣島", country: "日本", transitTime: "1.5小時", mode: "新幹線" },
  ],
  "BKK-SGN": [
    { name: "金邊", country: "柬埔寨", transitTime: "1小時", mode: "飛機" },
    { name: "暹粒", country: "柬埔寨", transitTime: "1小時", mode: "飛機" },
    { name: "河內", country: "越南", transitTime: "2小時", mode: "飛機" },
  ],
  "SIN-BKK": [
    {
      name: "吉隆坡",
      country: "馬來西亞",
      transitTime: "45分鐘",
      mode: "飛機",
    },
    { name: "檳城", country: "馬來西亞", transitTime: "1小時", mode: "飛機" },
  ],
  "DBV-BEG": [
    {
      name: "科托爾",
      country: "蒙特內哥羅",
      transitTime: "2小時",
      mode: "巴士",
    },
    {
      name: "薩拉熱窩",
      country: "波士尼亞",
      transitTime: "5小時",
      mode: "巴士",
    },
  ],
  "FCO-ATH": [
    {
      name: "那不勒斯",
      country: "義大利",
      transitTime: "1.5小時",
      mode: "火車",
    },
    {
      name: "布林迪西",
      country: "義大利",
      transitTime: "3.5小時",
      mode: "火車",
    },
  ],
};

function getNearby(dep: string, arr: string): NearbySuggestion[] | null {
  return ROUTE_NEARBY[`${dep}-${arr}`] || ROUTE_NEARBY[`${arr}-${dep}`] || null;
}

function calcDays(departureDate: string, returnDate: string): number {
  if (!departureDate || !returnDate) return 0;
  const dep = new Date(departureDate);
  const ret = new Date(returnDate);
  return Math.max(
    0,
    Math.ceil((ret.getTime() - dep.getTime()) / (1000 * 60 * 60 * 24)),
  );
}

function ChevronIcon({ direction }: { direction: "up" | "down" }) {
  return (
    <svg
      className="w-4 h-4 text-zinc-400 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
    >
      {direction === "down" ? (
        <polyline points="6 9 12 15 18 9" />
      ) : (
        <polyline points="18 15 12 9 6 15" />
      )}
    </svg>
  );
}

const toIATA = (val: string) =>
  val
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 3);

function CityCombobox({
  label,
  value,
  onChange,
  placeholder,
  domestic = false,
  destinations = null,
}: {
  label: string;
  value: string;
  onChange: (code: string) => void;
  placeholder: string;
  /** 國內: places in Taiwan, and no typing an airport code. */
  domestic?: boolean;
  /**
   * Where a trip abroad can go: only these can be picked. null: anywhere;
   * undefined: not known yet.
   */
  destinations?: Destination[] | null;
}) {
  // Abroad: the hand-kept airports at once, every other one once the list
  // is opened (PLAN-003).
  const airports = useAirportOptions();
  const options = domestic ? DOMESTIC_OPTIONS : airports.options;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [manualMode, setManualMode] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (manualMode) {
    return (
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {label}
          </label>
          <button
            type="button"
            onClick={() => setManualMode(false)}
            className="text-xs text-zinc-400 underline underline-offset-4 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            改用城市搜尋
          </button>
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(toIATA(e.target.value))}
          placeholder="機場代號，例如 TPE"
          maxLength={3}
          className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2.5 text-sm font-mono uppercase tracking-widest text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100"
        />
      </div>
    );
  }

  const selected = options.find((c) => c.code === value);
  const limited = !domestic && destinations !== null;
  const matches: (AirportOption & { closed?: boolean })[] = domestic
    ? query
      ? options.filter(
          (c) => c.name.includes(query) || c.country.includes(query),
        )
      : options
    : limited
      ? destinationMatches(destinations ?? [], options, query, 20)
      : searchAirports(options, query, query ? 20 : 8);

  // 依國家分組顯示，讓打國家名稱時能一眼看到該國有哪些城市可選
  const groups: {
    country: string;
    closed: boolean;
    cities: typeof matches;
  }[] = [];
  for (const c of matches) {
    const group = groups.find((g) => g.country === c.country);
    if (group) group.cities.push(c);
    else
      groups.push({
        country: c.country,
        closed: c.closed === true,
        cities: [c],
      });
  }

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
        {label}
      </label>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setQuery("");
          if (!domestic) airports.load();
        }}
        className="w-full flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2.5 text-sm text-left focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100"
      >
        {value ? (
          <span className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-zinc-900 dark:text-zinc-50 truncate">
              {selected?.name ?? value}
            </span>
            {selected && (
              <span className="text-xs text-zinc-400 font-mono shrink-0">
                {selected.code}
              </span>
            )}
          </span>
        ) : (
          <span className="text-zinc-400 truncate">{placeholder}</span>
        )}
        <ChevronIcon direction={open ? "up" : "down"} />
      </button>

      {open && (
        <div className="absolute z-10 mt-1 w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg overflow-hidden">
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="輸入城市或國家名稱"
            className="w-full border-b border-zinc-100 dark:border-zinc-800 px-3 py-2 text-sm bg-transparent text-zinc-900 dark:text-zinc-50 focus:outline-none"
          />
          <div className="max-h-56 overflow-y-auto">
            {matches.length === 0 && (
              <div className="px-3 py-2 text-sm text-zinc-400">
                {limited && destinations === undefined
                  ? "載入中…"
                  : "找不到符合的城市"}
              </div>
            )}
            {groups.map((g) => (
              <div key={g.country || "unknown"}>
                {g.country && (
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-800/60">
                    <span className="text-[10px] font-medium border border-zinc-300 dark:border-zinc-600 rounded px-1 py-0.5 text-zinc-500 dark:text-zinc-400">
                      國家
                    </span>
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      {g.country}
                    </span>
                    {g.closed && (
                      <span className="ml-auto text-xs text-muted-foreground">
                        尚未開放
                      </span>
                    )}
                  </div>
                )}
                {g.cities.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    disabled={c.closed}
                    onClick={() => {
                      onChange(c.code);
                      setOpen(false);
                      setQuery("");
                    }}
                    className="w-full min-h-11 sm:min-h-0 flex items-center gap-2 px-3 py-2 text-sm text-left enabled:hover:bg-zinc-50 dark:enabled:hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="text-zinc-300 dark:text-zinc-600">└</span>
                    <span className="flex-1 text-zinc-900 dark:text-zinc-50">
                      {c.name}
                      {c.nameEn && c.nameEn !== c.name && (
                        <span className="ml-1.5 text-xs text-zinc-400 dark:text-zinc-500">
                          {c.nameEn}
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-zinc-400 font-mono">
                      {c.code}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          {/* 國內 lists every place in Taiwan; there's no airport code to
              type. Neither is there when only some countries are open. */}
          {!domestic && !limited && matches.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setManualMode(true);
                airports.load();
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400 underline underline-offset-4 hover:text-zinc-900 dark:hover:text-zinc-100 border-t border-zinc-100 dark:border-zinc-800"
            >
              找不到城市？直接輸入機場代號
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const SELECTED_OPTION_CLASS =
  "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900";
const UNSELECTED_OPTION_CLASS =
  "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300";

// Single-choice row: compact label-only buttons, with one line underneath
// explaining the chosen option — or, before choosing, what happens if you
// don't. Clicking the selected one again clears it (every preference is optional).
function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
  emptyHint,
}: {
  label: string;
  options: { value: T; label: string; desc: string }[];
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  emptyHint: string;
}) {
  const selected = options.find((opt) => opt.value === value);
  return (
    <div className="flex items-start gap-2.5" role="group" aria-label={label}>
      <span className="w-14 shrink-0 text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
        {label}
      </span>
      <div className="flex-1">
        <div className="flex gap-1.5">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              title={opt.desc}
              aria-pressed={value === opt.value}
              onClick={() =>
                onChange(value === opt.value ? undefined : opt.value)
              }
              className={`flex-1 rounded-lg border px-2 py-2.5 sm:py-1.5 text-xs transition-colors ${
                value === opt.value
                  ? SELECTED_OPTION_CLASS
                  : UNSELECTED_OPTION_CLASS
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-zinc-400" aria-live="polite">
          {selected ? selected.desc : emptyHint}
        </p>
      </div>
    </div>
  );
}

// Multi-choice row of chips.
function ChipRow<T extends string>({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: { value: T; label: string }[];
  selected: T[];
  onToggle: (value: T) => void;
}) {
  return (
    <div className="flex items-start gap-2.5" role="group" aria-label={label}>
      <span className="w-14 shrink-0 text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5 flex-1">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected.includes(opt.value)}
            onClick={() => onToggle(opt.value)}
            className={`rounded-full border px-3 py-2 sm:py-1 text-xs transition-colors ${
              selected.includes(opt.value)
                ? SELECTED_OPTION_CLASS
                : UNSELECTED_OPTION_CLASS
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Home() {
  const router = useRouter();

  // 機票資訊（IATA 機場代號，透過城市搜尋選取）
  const [departureCity, setDepartureCity] = useState("");
  const [arrivalCity, setArrivalCity] = useState("");
  const [returnDepartureCity, setReturnDepartureCity] = useState("");
  const [returnArrivalCity, setReturnArrivalCity] = useState("");
  // A chosen airport beyond the hand-kept list is only known once the full
  // list is in (PLAN-003): load it then, to validate and name it.
  const airports = useAirportOptions({
    eager: [
      departureCity,
      arrivalCity,
      returnDepartureCity,
      returnArrivalCity,
    ].some((code) => code && !AIRPORTS[code]),
  });
  const isKnownCode = (code: string) =>
    Boolean(AIRPORTS[code]) || airports.isKnown(code);
  const placeName = (code: string) =>
    AIRPORTS[code]?.cityZh ?? airports.nameOf(code);

  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [arrivalTime, setArrivalTime] = useState("");
  const [returnDepartureTime, setReturnDepartureTime] = useState("");

  // 行程描述與偏好
  const [prompt, setPrompt] = useState("");
  const [pace, setPace] = useState<TripPreferences["pace"]>(undefined);
  const [budget, setBudget] = useState<TripPreferences["budget"]>(undefined);
  const [fixedEventDrafts, setFixedEventDrafts] = useState<FixedEventDraft[]>(
    [],
  );
  // 想去的地方 (PLAN-017): only offered, and only sent, for an OSM trip.
  const [wantedPlaces, setWantedPlaces] = useState<string[]>([]);
  const [wantedDraft, setWantedDraft] = useState("");
  const [leaveGaps, setLeaveGaps] = useState(false);
  const [interests, setInterests] = useState<
    NonNullable<TripPreferences["interests"]>
  >([]);
  // 影劇追星: up to 3 works, comma-separated; empty means the city's best-known ones.
  const [filmTitles, setFilmTitles] = useState("");
  // 購物: what to buy, a shop found for each (「家電、攝影集、文具」).
  const [shoppingWants, setShoppingWants] = useState("");
  const [startTime, setStartTime] =
    useState<TripPreferences["startTime"]>(undefined);
  const [indoor, setIndoor] = useState<"indoor" | undefined>(undefined);
  const [seasonal, setSeasonal] = useState<"seasonal" | undefined>("seasonal");
  const [transport, setTransport] =
    useState<TripPreferences["transport"]>(undefined);
  const [diet, setDiet] = useState<DietTag[]>([]);
  const [drinks, setDrinks] = useState<DrinkTag[]>([]);
  const [companions, setCompanions] = useState<CompanionTag[]>([]);
  // A trip with children has no 小酌, so 酒 isn't offered.
  const withKids = companions.includes("kids");
  const drinkOptions = withKids
    ? DRINK_OPTIONS.filter((o) => o.value !== "alcohol")
    : DRINK_OPTIONS;
  const [selectedWaypoints, setSelectedWaypoints] = useState<string[]>([]);

  // 進階選項的展開狀態
  const [moreOpen, setMoreOpen] = useState(false);
  const [returnCityDiffers, setReturnCityDiffers] = useState(false);
  // 國外 or 國內 (plan/form-preference-wiring.md 1.10). At home, the two time
  // fields mean leaving home and getting back.
  const [tripType, setTripType] = useState<"international" | "domestic">(
    "international",
  );
  const domestic = tripType === "domestic";
  const openDestinations = useOpenDestinations();
  const leavesFrom = (returnCityDiffers && returnDepartureCity) || arrivalCity;
  const tripOptions = useTripOptions(
    arrivalCity,
    leavesFrom,
    companions.includes("pets"),
  );
  function switchTripType(next: "international" | "domestic") {
    if (next === tripType) return;
    setTripType(next);
    setDepartureCity("");
    setArrivalCity("");
    setReturnDepartureCity("");
    setReturnArrivalCity("");
    setReturnCityDiffers(false);
    // 影劇追星 is for trips abroad, 夜市 and the like for trips at home (plan 1.10).
    setInterests((prev) =>
      prev.filter((i) =>
        next === "domestic" ? i !== "film" : !DOMESTIC_INTERESTS.has(i),
      ),
    );
    if (next === "international")
      setCompanions((prev) => prev.filter((c) => c !== "pets"));
  }

  const {
    state,
    partialData,
    plan,
    days: liveDays,
    id,
    error,
    retryInfo,
    generate,
    reset,
    isLoading,
  } = useStreamingGenerate();

  // Bot check (plan/access-control.md §3). Only required when a site key is
  // configured; the server enforces it either way.
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const needsTurnstile = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const days = calcDays(departureDate, returnDate);

  function toggleInterest(
    val: NonNullable<TripPreferences["interests"]>[number],
  ) {
    setInterests((prev) =>
      prev.includes(val) ? prev.filter((i) => i !== val) : [...prev, val],
    );
  }

  function toggleDiet(val: DietTag) {
    setDiet((prev) =>
      prev.includes(val) ? prev.filter((d) => d !== val) : [...prev, val],
    );
  }

  function toggleDrink(val: DrinkTag) {
    setDrinks((prev) =>
      prev.includes(val) ? prev.filter((d) => d !== val) : [...prev, val],
    );
  }

  function toggleCompanion(val: CompanionTag) {
    const others =
      val === "solo"
        ? companions.filter((c) => c !== "kids" && c !== "seniors")
        : val === "pets"
          ? companions
          : companions.filter((c) => c !== "solo");
    const next = companions.includes(val)
      ? companions.filter((c) => c !== val)
      : [...others, val];
    setCompanions(next);
    if (next.includes("kids"))
      setDrinks((prev) => prev.filter((d) => d !== "alcohol"));
    // Pets ride in a carrier on trains and buses, so driving is the default (plan 1.5).
    if (val === "pets" && next.includes("pets") && !transport)
      setTransport("drive");
  }

  function toggleWaypoint(name: string) {
    setSelectedWaypoints((prev) =>
      prev.includes(name) ? prev.filter((w) => w !== name) : [...prev, name],
    );
  }

  useEffect(() => {
    if (state === "complete" && id) {
      router.push(`/view/${id}`);
    }
  }, [state, id, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const flightInfo: FlightInfo = {
      departureCity,
      arrivalCity,
      returnDepartureCity: leavesFrom,
      returnArrivalCity: (returnCityDiffers && returnArrivalCity) || undefined,
      departureDate,
      returnDate,
      ...(domestic
        ? {
            tripType: "domestic" as const,
            homeDepartureTime: arrivalTime || undefined,
            homeArrivalTime: returnDepartureTime || undefined,
          }
        : {
            arrivalTime: arrivalTime || undefined,
            returnDepartureTime: returnDepartureTime || undefined,
          }),
    };

    // What was typed but not added counts too.
    const wanted = tripOptions.wantedPlaces
      ? addPlaceNames(wantedPlaces, wantedDraft)
      : [];
    const preferences: TripPreferences = {
      wantedPlaces: wanted.length ? wanted : undefined,
      // Without a place there is no choice on the form, and nothing to leave.
      leaveGaps:
        wantedPlaces.length && tripOptions.wantedPlaces && leaveGaps
          ? true
          : undefined,
      pace,
      budget,
      interests: interests.length ? interests : undefined,
      startTime,
      indoorFirst: indoor === "indoor" ? true : undefined,
      seasonalHighlights: seasonal === "seasonal" ? undefined : false,
      transport,
      fixedEvents: fixedEventDrafts.length
        ? fixedEventDrafts.map(toFixedEvent)
        : undefined,
      dietaryRestrictions: diet.length ? diet : undefined,
      drinks: drinks.length ? drinks : undefined,
      companions: companions.length ? companions : undefined,
      filmTitles: interests.includes("film")
        ? splitFilmTitles(filmTitles)
        : undefined,
      shoppingWants: interests.includes("shopping")
        ? splitFilmTitles(shoppingWants, 30)
        : undefined,
    };

    const waypointsNote =
      selectedWaypoints.length > 0
        ? `中途停留城市：${selectedWaypoints.join("、")}`
        : "";
    const fullPrompt = [prompt, waypointsNote].filter(Boolean).join("。");

    await generate(
      fullPrompt,
      flightInfo,
      preferences,
      turnstileToken ?? undefined,
    );
    setTurnstileToken(null); // single-use; the widget remounts with a fresh one
  }

  const isStreaming = state === "streaming" || state === "connecting";
  const isFormValid =
    isKnownCode(departureCity) &&
    isKnownCode(arrivalCity) &&
    departureDate &&
    returnDate &&
    days > 0 &&
    days <= MAX_TRIP_DAYS &&
    // Waits for the answer: whether the country is open, and whether places
    // already typed can be sent.
    !tripOptions.checking &&
    !tripOptions.notOpen &&
    fixedEventDrafts.every((d) => !draftProblem(d, departureDate, returnDate));

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 py-6 sm:py-16 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="mb-6 sm:mb-10 flex items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50">
              AI Travel Agent
            </h1>
            <p className="mt-1 text-zinc-500 dark:text-zinc-400">
              輸入機票資訊，讓 AI 幫你規劃行程與住宿
            </p>
          </div>
          <Link
            href="/itineraries"
            className="shrink-0 whitespace-nowrap py-2 sm:py-0 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
          >
            已儲存的行程
          </Link>
        </div>

        {/* Form – hidden while streaming */}
        {!isStreaming && state !== "complete" && (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* 機票資訊 – 核心欄位 */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wide">
                  {domestic ? "旅程資訊" : "機票資訊"}
                </h2>
                <div
                  className="flex rounded-lg border border-zinc-200 dark:border-zinc-700 p-0.5 text-xs"
                  role="group"
                  aria-label="國外或國內"
                >
                  {(["international", "domestic"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => switchTripType(t)}
                      aria-pressed={tripType === t}
                      className={`rounded-md px-4 py-2 sm:px-3 sm:py-1 font-medium transition-colors ${
                        tripType === t
                          ? "bg-zinc-900 dark:bg-zinc-50 text-white dark:text-zinc-900"
                          : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      {t === "international" ? "國外" : "國內"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CityCombobox
                  label={domestic ? "出發地（家）" : "出發城市"}
                  value={departureCity}
                  onChange={setDepartureCity}
                  placeholder="搜尋城市，例如：台北"
                  domestic={domestic}
                />
                <CityCombobox
                  domestic={domestic}
                  destinations={openDestinations}
                  label={domestic ? "目的地" : "抵達城市"}
                  value={arrivalCity}
                  onChange={(code) => {
                    setArrivalCity(code);
                    if (!returnDepartureCity) setReturnDepartureCity(code);
                  }}
                  placeholder={
                    domestic ? "例如：台南、花蓮、澎湖" : "搜尋城市，例如：東京"
                  }
                />
              </div>

              <div role="status">
                {tripOptions.notOpen && (
                  <p className="text-sm text-amber-600 dark:text-amber-400">
                    {tripOptions.notOpen}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="departureDate"
                    className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    去程日期
                  </label>
                  <input
                    id="departureDate"
                    type="date"
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    required
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2.5 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="returnDate"
                    className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    回程日期
                  </label>
                  <input
                    id="returnDate"
                    type="date"
                    value={returnDate}
                    min={departureDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    required
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2.5 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 text-sm"
                  />
                </div>
              </div>

              {days > 0 && (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  共{" "}
                  <span className="font-semibold text-zinc-900 dark:text-zinc-50">
                    {days} 天
                  </span>{" "}
                  行程
                  {days > MAX_TRIP_DAYS && (
                    <span className="text-red-600 dark:text-red-400">
                      （最多 {MAX_TRIP_DAYS} 天，請縮短日期）
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* Route Inspiration – 途中探索 */}
            {departureCity.length === 3 &&
              arrivalCity.length === 3 &&
              departureCity !== arrivalCity &&
              (() => {
                const nearby = getNearby(departureCity, arrivalCity);
                if (!nearby) return null;
                return (
                  <div className="rounded-xl border border-violet-200 dark:border-violet-800/50 bg-violet-50 dark:bg-violet-950/20 overflow-hidden">
                    <div className="px-4 pt-4 pb-3 flex items-center gap-2.5">
                      <div className="flex items-center justify-center w-6 h-6 rounded-full bg-violet-600 dark:bg-violet-500 shrink-0">
                        <svg
                          className="w-3 h-3 text-white"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                          />
                        </svg>
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-violet-900 dark:text-violet-100">
                          途中探索
                        </h3>
                        <p className="text-xs text-violet-600 dark:text-violet-400">
                          {iataToCity(departureCity)} →{" "}
                          {iataToCity(arrivalCity)} 途中，85% 旅者也會造訪：
                        </p>
                      </div>
                    </div>
                    <div className="px-4 pb-4 space-y-2">
                      {nearby.map((s) => (
                        <div
                          key={s.name}
                          className="flex items-center justify-between rounded-lg bg-white dark:bg-zinc-900 border border-violet-100 dark:border-violet-900/50 px-3 py-2 gap-3"
                        >
                          <div className="min-w-0">
                            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                              {s.name}
                            </span>
                            <span className="ml-2 text-xs text-zinc-400 dark:text-zinc-500">
                              {s.country}
                            </span>
                            <span className="ml-2 text-xs text-violet-500 dark:text-violet-400">
                              · {s.mode} {s.transitTime}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleWaypoint(s.name)}
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                              selectedWaypoints.includes(s.name)
                                ? "bg-violet-600 dark:bg-violet-500 text-white"
                                : "border border-violet-200 dark:border-violet-700 text-violet-600 dark:text-violet-400 hover:bg-violet-100 dark:hover:bg-violet-900/30"
                            }`}
                          >
                            {selectedWaypoints.includes(s.name)
                              ? "✓ 已選"
                              : "+ 加入"}
                          </button>
                        </div>
                      ))}
                      {selectedWaypoints.length > 0 && (
                        <p className="text-xs text-violet-600 dark:text-violet-400 pt-1">
                          已選擇中途停留：{selectedWaypoints.join("、")}（AI
                          將規劃此路線）
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}

            {/* 步調與預算 — 對行程影響最大，不收合 */}
            <div className="space-y-3">
              <ChoiceRow
                label="步調"
                options={PACE_OPTIONS}
                value={pace}
                onChange={setPace}
                emptyHint="未選擇時以「適中」安排"
              />
              <ChoiceRow
                label="預算"
                options={BUDGET_OPTIONS}
                value={budget}
                onChange={setBudget}
                emptyHint="未選擇時不限預算"
              />
            </div>

            {/* 想去的地方 — 只有 OSM 行程排得進去 */}
            {tripOptions.wantedPlaces && (
              <WantedPlacesField
                places={wantedPlaces}
                onPlacesChange={setWantedPlaces}
                draft={wantedDraft}
                onDraftChange={setWantedDraft}
                leaveGaps={leaveGaps}
                onLeaveGapsChange={setLeaveGaps}
              />
            )}

            {/* 固定行程 — 已經訂好的事，其他行程繞著它排 */}
            <div>
              <p className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                固定行程{" "}
                <span className="font-normal text-zinc-400">（選填）</span>
              </p>
              <FixedEventsEditor
                drafts={fixedEventDrafts}
                onChange={setFixedEventDrafts}
                tripStart={departureDate}
                tripEnd={returnDate}
              />
            </div>

            {/* 旅遊描述 — 寫按鈕表達不了的事 */}
            <div>
              <label
                htmlFor="prompt"
                className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                旅遊風格描述{" "}
                <span className="font-normal text-zinc-400">（選填）</span>
              </label>
              <textarea
                id="prompt"
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={PROMPT_INPUT_MAX_LENGTH}
                placeholder="寫上面選項表達不了的事，例：不想排太多購物、想看夜景"
                className="w-full resize-y rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 py-3 text-zinc-900 dark:text-zinc-50 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100"
              />
            </div>

            {/* 更多選項 – 航班細節與旅遊偏好，預設收合 */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden">
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
                    更多選項
                  </span>
                  <span className="text-xs text-zinc-400">
                    {domestic ? "出發與到家時間" : "航班時間"}
                    、出門時間、飲食限制、旅遊偏好、飲品、室內行程、交通方式
                  </span>
                </div>
                <ChevronIcon direction={moreOpen ? "up" : "down"} />
              </button>

              {moreOpen && (
                <div className="border-t border-zinc-100 dark:border-zinc-800 p-4 space-y-5">
                  {/* 航班細節 */}
                  <div className="space-y-2.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                      {domestic ? "出發與到家時間" : "航班細節"}
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="arrivalTime"
                          className="block text-xs text-zinc-500 dark:text-zinc-400 mb-1"
                        >
                          {domestic ? "從家裡出發" : "抵達時間"}{" "}
                          <span className="text-zinc-400">（選填）</span>
                        </label>
                        <input
                          id="arrivalTime"
                          type="time"
                          value={arrivalTime}
                          onChange={(e) => setArrivalTime(e.target.value)}
                          className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 text-sm"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="returnDepartureTime"
                          className="block text-xs text-zinc-500 dark:text-zinc-400 mb-1"
                        >
                          {domestic ? "預計到家" : "回程出發時間"}{" "}
                          <span className="text-zinc-400">（選填）</span>
                        </label>
                        <input
                          id="returnDepartureTime"
                          type="time"
                          value={returnDepartureTime}
                          onChange={(e) =>
                            setReturnDepartureTime(e.target.value)
                          }
                          className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 text-sm"
                        />
                      </div>
                    </div>

                    {!returnCityDiffers ? (
                      <button
                        type="button"
                        onClick={() => setReturnCityDiffers(true)}
                        className="text-xs text-zinc-500 dark:text-zinc-400 underline underline-offset-4 hover:text-zinc-900 dark:hover:text-zinc-100"
                      >
                        {domestic ? "+ 從不同的地方回家？" : "+ 回程城市不同？"}
                      </button>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <CityCombobox
                          label={domestic ? "最後離開的地方" : "回程出發城市"}
                          value={returnDepartureCity}
                          onChange={setReturnDepartureCity}
                          destinations={openDestinations}
                          placeholder={placeName(arrivalCity) || "同抵達城市"}
                          domestic={domestic}
                        />
                        <CityCombobox
                          label={domestic ? "回到哪裡" : "回程抵達城市"}
                          value={returnArrivalCity}
                          onChange={setReturnArrivalCity}
                          placeholder={placeName(departureCity) || "同出發城市"}
                          domestic={domestic}
                        />
                      </div>
                    )}
                  </div>

                  <div className="h-px bg-zinc-100 dark:bg-zinc-800" />

                  {/* 行程偏好 */}
                  <div className="space-y-4">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                      行程偏好
                    </span>
                    <ChoiceRow
                      label="出門時間"
                      options={START_TIME_OPTIONS}
                      value={startTime}
                      onChange={setStartTime}
                      emptyHint="未選擇時 9:00 出門"
                    />
                    <ChipRow
                      label="飲食限制"
                      options={DIET_OPTIONS}
                      selected={diet}
                      onToggle={toggleDiet}
                    />
                    <ChipRow
                      label="偏好"
                      options={
                        domestic ? DOMESTIC_INTEREST_OPTIONS : INTEREST_OPTIONS
                      }
                      selected={interests}
                      onToggle={toggleInterest}
                    />
                    {domestic &&
                      interests.includes("camping") &&
                      transport !== "drive" && (
                        <p className="text-xs text-amber-600 dark:text-amber-400">
                          露營區多半在山上，搭大眾運輸很難到，交通方式選「開自己的車」才會排露營
                        </p>
                      )}
                    {interests.includes("shopping") && (
                      <input
                        type="text"
                        value={shoppingWants}
                        onChange={(e) => setShoppingWants(e.target.value)}
                        maxLength={100}
                        placeholder="想買什麼（選填，最多 3 項，用逗號分開，例如：家電、攝影集、文具）"
                        aria-label="想買什麼"
                        className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2.5 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 text-sm"
                      />
                    )}
                    {interests.includes("film") && (
                      <input
                        type="text"
                        value={filmTitles}
                        onChange={(e) => setFilmTitles(e.target.value)}
                        maxLength={190}
                        placeholder="想朝聖的作品（選填，最多 3 部，用逗號分開；不填就推薦當地最有名的）"
                        aria-label="想朝聖的作品"
                        className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2.5 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 text-sm"
                      />
                    )}
                    <ChoiceRow
                      label="室內"
                      options={INDOOR_OPTIONS}
                      value={indoor}
                      onChange={setIndoor}
                      emptyHint="未勾選時室內、戶外都排"
                    />
                    <ChoiceRow
                      label="季節"
                      options={SEASONAL_OPTIONS}
                      value={seasonal}
                      onChange={setSeasonal}
                      emptyHint="未勾選時不排季節限定景點"
                    />
                    <ChoiceRow
                      label="交通"
                      options={
                        domestic
                          ? AIRPORTS[arrivalCity]?.island
                            ? ISLAND_TRANSPORT_OPTIONS
                            : DOMESTIC_TRANSPORT_OPTIONS
                          : TRANSPORT_OPTIONS
                      }
                      value={transport}
                      onChange={setTransport}
                      emptyHint="未選擇時以大眾運輸安排"
                    />
                    <ChipRow
                      label="同行者"
                      options={
                        domestic
                          ? DOMESTIC_COMPANION_OPTIONS
                          : COMPANION_OPTIONS
                      }
                      selected={companions}
                      onToggle={toggleCompanion}
                    />
                    {companions.includes("pets") && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        只排寵物友善的住宿和餐廳；Google
                        只有「可以帶狗」的資料，帶貓或其他寵物請先向住宿確認
                        {transport !== "drive" &&
                          "。高鐵、台鐵規定寵物要裝籠或提袋"}
                      </p>
                    )}
                    <ChipRow
                      label="飲品"
                      options={drinkOptions}
                      selected={drinks}
                      onToggle={toggleDrink}
                    />
                  </div>
                </div>
              )}
            </div>

            <TurnstileWidget onToken={setTurnstileToken} />

            <button
              type="submit"
              disabled={
                isLoading || !isFormValid || (needsTurnstile && !turnstileToken)
              }
              className="w-full rounded-lg bg-zinc-900 dark:bg-zinc-50 px-4 py-3 text-sm font-semibold text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              生成行程
            </button>
          </form>
        )}

        {/* Error state */}
        {state === "error" && error && (
          <div className="mt-6 space-y-3">
            <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
            <button
              onClick={reset}
              className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
            >
              重新嘗試
            </button>
          </div>
        )}

        {/* Streaming preview */}
        {isStreaming && (
          <div className="mt-8">
            <PlaceSourceProvider source={plan?.placeSource}>
              <StreamingPreview
                partialData={partialData}
                days={days}
                plan={plan}
                liveDays={liveDays}
                retryInfo={retryInfo}
              />
            </PlaceSourceProvider>
          </div>
        )}

        {/* Brief completion message before redirect */}
        {state === "complete" && (
          <div className="mt-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            行程已生成，正在跳轉...
          </div>
        )}
      </div>
    </div>
  );
}
