"use client";

import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/utils";

import type { Day, Item } from "../../../mockups/_kit/data";
import {
  CloudRain,
  CloudSun,
  Cloudy,
  Plane,
  Sun,
} from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { ConvergeRefined } from "../converge/merged";
import {
  KIND_TONE,
  kindLabel,
  legBetween,
  TYPE,
  type MergedSlots,
} from "../converge/TicketsMerged";

// Round detail-color: more color than brown, inside the refined page's
// structure. Only the three tones the page already has (sights green, meals
// amber, rides blue), each used where it says something. Three variants carry
// information (what a day is made of, the weather, how much moving around);
// one is decoration only, as the user allowed.

/** The page's kind tones, light enough for the dark table (AA on --table and --table-2). */
const ON_TABLE: Record<Item["kind"], string> = {
  stop: "#B3C394",
  meal: "#DDB073",
  transit: "#9BC0CB",
};

/** A tone at low strength, for a chip's or a bar's ground on paper. */
const wash = (tone: string, percent = 9) =>
  `color-mix(in srgb, ${tone} ${percent}%, transparent)`;

function Variant({ slots }: { slots: MergedSlots }) {
  return <ConvergeRefined extra={slots} />;
}

// ── 1. 類別上色 ──────────────────────────────────────────────────────────────

/** The kind word as a soft chip in its tone, so the kind reads before the name does. */
function KindChip({ item }: { item: Item }) {
  const tone = KIND_TONE[item.kind];
  return (
    <span
      className="mr-0.5 inline-block rounded-full px-1.5 font-medium"
      style={{ color: tone, background: wash(tone) }}
    >
      {kindLabel(item)}
    </span>
  );
}

/** How the day's hours split between sights, meals and rides: one thin bar in the kinds' tones. */
function DayMix({ day, trip }: { day: Day; trip: Trip }) {
  const list = trip.items[day.day] ?? [];
  const sum = (kind: Item["kind"]) =>
    list
      .filter((item) => item.kind === kind)
      .reduce((total, item) => total + item.minutes, 0);
  const parts = (["stop", "meal", "transit"] as const)
    .map((kind) => ({ kind, minutes: sum(kind) }))
    .filter((part) => part.minutes > 0);
  const total = parts.reduce((all, part) => all + part.minutes, 0);
  if (total === 0) return null;
  const hours = (minutes: number) =>
    `${Math.round((minutes / 60) * 10) / 10} 小時`;
  return (
    <div className="mt-2.5 flex max-w-56 items-center gap-0.5">
      <span className="sr-only">
        {parts
          .map(
            (part) =>
              `${part.kind === "stop" ? "景點" : part.kind === "meal" ? "用餐" : "交通"} ${hours(part.minutes)}`,
          )
          .join("、")}
      </span>
      {parts.map((part) => (
        <span
          key={part.kind}
          aria-hidden
          className="h-1 rounded-full"
          style={{
            flexGrow: part.minutes,
            background: KIND_TONE[part.kind],
            opacity: 0.75,
          }}
        />
      ))}
    </div>
  );
}

export function ColorKinds() {
  return (
    <Variant
      slots={{
        kindTag: ({ item }) => <KindChip item={item} />,
        ticketBelowTitle: ({ day, trip }) => <DayMix day={day} trip={trip} />,
      }}
    />
  );
}

// ── 2. 天氣 ─────────────────────────────────────────────────────────────────

type Sky = "sun" | "partly" | "cloud" | "rain";

/** Sample forecast (no weather API in the mock-ups). Day 3 rains on an outdoor stop on purpose. */
const FORECAST: Record<
  string,
  { sky: Sky; high: number; low: number; rain?: number; note?: string }
> = {
  d1: { sky: "sun", high: 22, low: 13 },
  d2: { sky: "partly", high: 20, low: 12 },
  d3: {
    sky: "rain",
    high: 16,
    low: 11,
    rain: 70,
    note: "下午有雨：杜樂麗花園在戶外",
  },
  d4: { sky: "cloud", high: 18, low: 12 },
  d5: { sky: "sun", high: 24, low: 14 },
};

const SKY: Record<
  Sky,
  { word: string; icon: ReactNode; paper: string; table: string }
> = {
  sun: {
    word: "晴",
    icon: <Sun />,
    paper: KIND_TONE.meal,
    table: ON_TABLE.meal,
  },
  partly: {
    word: "晴時多雲",
    icon: <CloudSun />,
    paper: KIND_TONE.meal,
    table: ON_TABLE.meal,
  },
  cloud: {
    word: "多雲",
    icon: <Cloudy />,
    paper: "var(--ink-2)",
    table: "var(--on-table-2)",
  },
  rain: {
    word: "雨",
    icon: <CloudRain />,
    paper: KIND_TONE.transit,
    table: ON_TABLE.transit,
  },
};

function Weather({ day }: { day: Day }) {
  const forecast = FORECAST[day.id];
  if (!forecast) return null;
  const sky = SKY[forecast.sky];
  return (
    <div
      className={cn(
        TYPE.meta,
        "mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-(--ink-2)",
      )}
    >
      <span
        className="inline-flex items-center gap-1 [&_svg]:size-3.5"
        style={{ color: sky.paper }}
      >
        {sky.icon}
        <span className="font-medium">{sky.word}</span>
      </span>
      <span>
        {forecast.high}° / {forecast.low}°
        {forecast.rain !== undefined && `・降雨 ${forecast.rain}%`}
      </span>
      {forecast.note && (
        <span
          className="rounded-full px-2 font-medium"
          style={{
            color: KIND_TONE.transit,
            background: wash(KIND_TONE.transit),
          }}
        >
          {forecast.note}
        </span>
      )}
    </div>
  );
}

/** On the date strip: the sky as a small icon in its tone; on the picked (paper) chip, the paper tone. */
function SkyMark({ day, active }: { day: Day; active: boolean }) {
  const forecast = FORECAST[day.id];
  if (!forecast) return null;
  const sky = SKY[forecast.sky];
  return (
    <span
      aria-label={`，${sky.word}`}
      className="ml-1.5 inline-flex [&_svg]:size-3.5"
      style={{ color: active ? sky.paper : sky.table }}
    >
      {sky.icon}
    </span>
  );
}

export function ColorWeather() {
  return (
    <Variant
      slots={{
        ticketBelowTitle: ({ day }) => <Weather day={day} />,
        stripMark: ({ day, active }) => <SkyMark day={day} active={active} />,
      }}
    />
  );
}

// ── 3. 移動 ─────────────────────────────────────────────────────────────────

/** Minutes and count of the ways between a day's rows (the same stand-in the rows' rules use), plus its own rides. */
function moving(list: Item[]) {
  let minutes = 0;
  let legs = 0;
  for (let index = 1; index < list.length; index++) {
    const match = legBetween(list[index - 1], list[index]).match(/(\d+) 分/);
    if (match) {
      minutes += Number(match[1]);
      legs += 1;
    }
  }
  const ride = list.find((item) => item.kind === "transit");
  return { minutes, legs, ride };
}

function Moving({ day, trip }: { day: Day; trip: Trip }) {
  const list = trip.items[day.day] ?? [];
  const { minutes, legs, ride } = moving(list);
  if (legs === 0 && !ride) return null;
  const tone = KIND_TONE.transit;
  return (
    <p
      className={cn(
        TYPE.meta,
        "mt-1.5 inline-flex flex-wrap items-center gap-x-2 [&_svg]:size-3.5",
      )}
      style={{ color: tone }}
    >
      {ride && <Plane aria-hidden />}
      <span className="font-medium">
        {ride ? `${ride.from} → ${ride.to}` : `移動約 ${minutes} 分`}
      </span>
      {ride ? (
        <span className="text-(--ink-2)">換城市・當天移動最多</span>
      ) : (
        <span className="text-(--ink-2)">{legs} 段</span>
      )}
    </p>
  );
}

/** On the strip: the day the trip changes city carries a small plane in the rides' tone. */
function CityChange({ day, active }: { day: Day; active: boolean }) {
  if (day.kind !== "transit") return null;
  return (
    <span
      aria-label="，換城市"
      className="ml-1.5 inline-flex [&_svg]:size-3.5"
      style={{ color: active ? KIND_TONE.transit : ON_TABLE.transit }}
    >
      <Plane />
    </span>
  );
}

export function ColorTransit() {
  return (
    <Variant
      slots={{
        ticketBelowTitle: ({ day, trip }) => <Moving day={day} trip={trip} />,
        stripMark: ({ day, active }) => (
          <CityChange day={day} active={active} />
        ),
        legTone: KIND_TONE.transit,
      }}
    />
  );
}

// ── 4. 郵戳（純裝飾） ────────────────────────────────────────────────────────

/** Paris in the rides' blue, Pisa in the sights' green: a postmark inked onto each ticket. */
const CITY_INK: Record<string, string> = {
  巴黎: KIND_TONE.transit,
  比薩: KIND_TONE.stop,
};

function Postmark({ day }: { day: Day }) {
  const ink = CITY_INK[day.city] ?? KIND_TONE.meal;
  return (
    <svg
      aria-hidden
      viewBox="0 0 120 72"
      // Multiply: it reads as ink on the paper and never covers the text under it.
      className="pointer-events-none absolute right-4 bottom-3 h-14 w-24 -rotate-6 mix-blend-multiply sm:right-6 sm:bottom-4 sm:h-16 sm:w-28"
      style={{ color: ink, opacity: 0.5 } as CSSProperties}
    >
      <circle
        cx="36"
        cy="36"
        r="30"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle
        cx="36"
        cy="36"
        r="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="2 3"
      />
      <text
        x="36"
        y="33"
        textAnchor="middle"
        fontSize="14"
        fontWeight="600"
        fill="currentColor"
      >
        {day.city}
      </text>
      <text x="36" y="47" textAnchor="middle" fontSize="12" fill="currentColor">
        {day.date}
      </text>
      {[22, 32, 42, 52].map((y) => (
        <path
          key={y}
          d={`M70 ${y} q6 -4 12 0 t12 0 t12 0 t12 0`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

export function ColorStamp() {
  return (
    <Variant
      slots={{
        ticketDecor: ({ day }) => <Postmark day={day} />,
      }}
    />
  );
}
