"use client";

import { Azeret_Mono, Hanken_Grotesk, Noto_Sans_TC } from "next/font/google";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { cn } from "@/lib/cn";

import { daySpan, formatCost, formatMinutes, itemLabel, MEAL_LABEL, QUICK_REPLIES, stayGroups, TIME_OF_DAY_LABEL, timeOfDay, TRIP, type Day, type Item } from "../_kit/data";
import { DayList, TripDnd, useDayDrop, useDeleteDock, useDragState, useTripItem } from "../_kit/dnd";
import {
  ArrowUp,
  BedDouble,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Focus,
  GripVertical,
  Plane,
  Rows3,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  Upload,
  Utensils,
} from "../_kit/icons";
import { ComposerField, ItemMenu, MoreMenu, useArrowKeys, useAutoDismiss, useDismiss, type MenuStyle } from "../_kit/ui";
import { useTrip, type Trip } from "../_kit/useTrip";

// Itinerary mock-up · Chapters. The trip reads like a
// book: the left column is the table of contents (chapters grouped by where
// you sleep, lightly), the middle is the text (each day opens with its
// colored band; items are the quieter rows under it), the right column is
// the margin: the budget on top, the assistant below.
// From the review: browse everything by default or switch to 單日 for one
// chapter with more detail; delete target only while
// dragging, undo in the same place); lodging groups the contents, it isn't
// the structure.
// Type: sans only. Hanken Grotesk's light weight sets the large chapter
// numerals (the one bold move); Noto Sans TC for Chinese; Azeret Mono for
// times and prices, the way a timetable prints them.
// Dark: the forest and river tones of the reference, low glare for planning.

const latin = Hanken_Grotesk({ subsets: ["latin"], weight: ["200", "300", "400", "500", "600", "700"], variable: "--font-c-latin" });
const cjk = Noto_Sans_TC({ weight: ["400", "500", "700", "900"], preload: false, variable: "--font-c-cjk" });
const mono = Azeret_Mono({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-c-mono" });

const PALETTE = {
  "--bg": "#22211B",
  "--panel": "#2A2922",
  "--raised": "#35342B",
  "--line": "#423F34",
  "--ink": "#ECE5D4",
  "--muted": "#A29A86",
  "--faint": "#7A7466",
  "--danger": "#D27650",
  fontFamily: "var(--font-c-latin), var(--font-c-cjk), sans-serif",
} as CSSProperties;

const MONO = "font-(family-name:--font-c-mono)";
const NUMERAL = "font-(family-name:--font-c-latin) font-extralight tracking-tighter";

const BANDS = ["#5B6D55", "#9C5C3D", "#4E6872", "#85704A", "#5E4B5D"];
const band = (day: number) => BANDS[(day - 1) % BANDS.length];

const BTN =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--muted) transition-colors hover:bg-(--raised) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ink) [&_svg]:size-4";
const ON_BAND_BTN = "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink)/80 transition-colors hover:bg-(--bg)/30 hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ink) [&_svg]:size-4";
const REVEAL = "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100";

const MENU: MenuStyle = {
  content: "min-w-48 rounded-xl bg-(--raised) p-1 text-(--ink) shadow-2xl ring-1 ring-(--line)",
  item: "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--line) data-disabled:opacity-40 data-[state=open]:bg-(--line) [&_svg]:size-4",
  danger: "text-(--danger)",
  separator: "my-1 h-px bg-(--line)",
  label: "px-3 pt-1.5 pb-1 text-xs text-(--muted)",
};

type View = "all" | "day";

/** Studio Oxley-like marks in the band, drawn in a lighter tone of it. */
function Pattern({ tall = false }: { tall?: boolean }) {
  return (
    <svg aria-hidden className={cn("pointer-events-none absolute inset-y-0 right-0 h-full opacity-20", tall ? "w-2/3" : "w-1/2")} viewBox="0 0 240 120" preserveAspectRatio="xMaxYMid slice">
      <g fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round">
        <path d="M150 20c20 0 30 14 30 30s-14 26-30 26" />
        <path d="M200 100c0-20 14-30 30-30" />
        <path d="M110 110c0-14 10-22 22-22s22 8 22 22" />
        <path d="M190 14h40" />
        <path d="M120 40c-10 0-16-6-16-14" />
      </g>
    </svg>
  );
}

function Line({ item, detailed = false, lifted = false }: { item: Item; detailed?: boolean; lifted?: boolean }) {
  return (
    <div className={cn("grid min-w-0 flex-1 grid-cols-[3rem_1fr] items-baseline gap-x-3 py-3.5 sm:grid-cols-[3.25rem_1fr_auto] sm:gap-x-4", lifted && "w-[34rem] max-w-[80vw] rounded-xl bg-(--raised) px-4 text-(--ink) shadow-2xl ring-1 ring-(--line)")}>
      <span className={cn(MONO, "text-sm text-(--muted)")}>{item.time}</span>
      <div className="min-w-0">
        <p className="flex items-center gap-2">
          {item.kind === "transit" && <Plane className="size-4 shrink-0 text-(--danger)" aria-label="交通" />}
          {item.kind === "meal" && <Utensils className="size-4 shrink-0 text-(--danger)" aria-label="用餐" />}
          {item.kind === "meal" && item.mealType && <span className="shrink-0 text-sm text-(--danger)">{MEAL_LABEL[item.mealType]}</span>}
          <span className="truncate font-medium">{item.name}</span>
        </p>
        {/* On phones the duration and price sit under the name instead of in their own column. */}
        <p className={cn(MONO, "mt-1 text-xs text-(--muted) sm:hidden")}>
          {formatMinutes(item.minutes)}　{formatCost(item.cost)}
        </p>
        {detailed && item.note && <p className="mt-1 text-sm leading-relaxed text-(--muted)">{item.note}</p>}
        {detailed && (item.area || item.rating) && (
          <p className="mt-1.5 flex items-center gap-3 text-xs text-(--faint)">
            {item.area}
            {item.rating && (
              <span className="flex items-center gap-0.5 [&_svg]:size-3">
                <Star solid />
                {item.rating.toFixed(1)}
              </span>
            )}
          </p>
        )}
      </div>
      <span className={cn(MONO, "hidden text-right text-xs leading-relaxed text-(--muted) sm:block")}>
        {formatMinutes(item.minutes)}
        <br />
        {formatCost(item.cost)}
      </span>
    </div>
  );
}

function FloatingComposer({ trip, className }: { trip: Trip; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, trip.closeEdit);
  if (!trip.editing) return null;
  return (
    <div ref={box} role="dialog" aria-label={`請 AI 調整：${trip.editing.label}`} className={cn("absolute z-30 w-full max-w-md", className)}>
      <ComposerField
        autoFocus
        placeholder={`想怎麼調整「${trip.editing.label}」？`}
        onSubmit={trip.sendEdit}
        className="flex items-end gap-2 rounded-2xl bg-(--ink) p-3 text-(--bg) shadow-2xl"
        fieldClassName="text-sm placeholder:text-(--bg)/55"
        buttonClassName="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--bg) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
        button={<ArrowUp />}
      />
      <p className="mt-1.5 px-2 text-xs text-(--muted)">送出後會出現在右邊的對話裡　Esc 取消</p>
    </div>
  );
}

function Row({ item, day, trip, detailed, part }: { item: Item; day: Day; trip: Trip; detailed: boolean; part?: string }) {
  const { rowRef, rowStyle, foldRef, handleProps, isDragging } = useTripItem(item, { gap: 0 });
  const key = `item-${item.id}`;
  return (
    <li ref={rowRef} style={rowStyle} className={cn("relative", trip.editing?.key === key && "z-20")} aria-hidden={trip.leaving.has(item.id) || undefined}>
      <div ref={foldRef} className="overflow-hidden">
        {part && <p className="pt-4 pb-1 pl-9 text-xs text-(--faint)">{part}</p>}
        <div className={cn("group/row flex items-center gap-1 border-b border-(--line)", isDragging && "opacity-30", trip.editing?.key === key && "bg-(--panel)")}>
          <span {...handleProps} className={cn(BTN, "size-7", handleProps ? cn(REVEAL, "cursor-grab active:cursor-grabbing") : "invisible")}>
            <GripVertical />
          </span>
          <Line item={item} detailed={detailed} />
          <div className={cn("flex", trip.editing?.key === key ? "opacity-100" : REVEAL)}>
            <button type="button" aria-label={`請 AI 調整「${itemLabel(item)}」`} title="請 AI 調整" data-edit-trigger className={BTN} onClick={() => trip.openEdit({ key, label: `第 ${day.day} 天・${itemLabel(item)}` })}>
              <Sparkles />
            </button>
            <ItemMenu
              trigger={
                <button type="button" aria-label={`「${itemLabel(item)}」的更多動作`} className={BTN}>
                  <Ellipsis />
                </button>
              }
              style={MENU}
              days={trip.days.map((entry) => ({ day: entry.day, label: `第 ${entry.day} 天　${entry.theme}` }))}
              currentDay={day.day}
              onMove={(target) => trip.moveTo(item.id, target)}
              onDelete={() => trip.removeItem(item.id)}
            />
          </div>
        </div>
      </div>
      {trip.editing?.key === key && <FloatingComposer trip={trip} className="top-full right-0 mt-1" />}
    </li>
  );
}

function Chapter({ day, trip, onFocus, detailed = false }: { day: Day; trip: Trip; onFocus?: () => void; detailed?: boolean }) {
  const list = trip.items[day.day] ?? [];
  const key = `day-${day.day}`;
  const stats: [string, string][] = [
    ["時段", daySpan(list) || "—"],
    ["景點", `${list.filter((item) => item.kind === "stop").length} 個`],
    ["用餐", `${list.filter((item) => item.kind === "meal").length} 餐`],
    ["花費", formatCost(trip.costOf(day.day))],
  ];
  return (
    <section id={`v10-day-${day.day}`} aria-label={`第 ${day.day} 天：${day.theme}`} className="relative scroll-mt-4">
      <header style={{ background: band(day.day) }} className={cn("relative overflow-hidden rounded-2xl px-6 text-(--ink)", detailed ? "py-7" : "py-5")}>
        <Pattern tall={detailed} />
        <div className="relative flex flex-wrap items-end gap-x-5 gap-y-3">
          <span className={cn(NUMERAL, "leading-[0.8]", detailed ? "text-7xl sm:text-8xl" : "text-5xl sm:text-6xl")} aria-hidden>
            {day.day}
          </span>
          <div className="min-w-0 flex-1 basis-48">
            <p className={cn(MONO, "text-xs opacity-80")}>
              {day.date}　{day.weekday}　{day.city}
            </p>
            <h2 className={cn("mt-1 font-bold tracking-tight", detailed ? "text-3xl" : "text-2xl")}>{day.theme}</h2>
          </div>
          {!detailed && <span className={cn(MONO, "pb-1 text-sm opacity-90")}>{formatCost(trip.costOf(day.day))}</span>}
          <div className="flex items-center pb-0.5">
            {onFocus && (
              <button type="button" onClick={onFocus} aria-label={`只看第 ${day.day} 天`} title="只看這天" className={ON_BAND_BTN}>
                <Focus />
              </button>
            )}
            <button type="button" onClick={() => trip.openEdit({ key, label: `第 ${day.day} 天：${day.theme}` })} aria-label={`請 AI 調整第 ${day.day} 天`} title="請 AI 調整這天" data-edit-trigger className={ON_BAND_BTN}>
              <Sparkles />
            </button>
            <MoreMenu
              trigger={
                <button type="button" aria-label={`第 ${day.day} 天的更多動作`} className={ON_BAND_BTN}>
                  <Ellipsis />
                </button>
              }
              contentClassName={MENU.content}
              itemClassName={MENU.item}
              dangerClassName={MENU.danger}
              items={[{ label: "刪除這一天", icon: <Trash2 />, danger: true, onSelect: () => trip.removeDay(day.day) }]}
            />
          </div>
        </div>
        {detailed && (
          <dl className="relative mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-(--ink)/25 pt-4 sm:grid-cols-4">
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs opacity-75">{label}</dt>
                <dd className={cn(MONO, "mt-0.5 text-sm")}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>
      {trip.editing?.key === key && <FloatingComposer trip={trip} className="top-24 right-4" />}
      <DayList day={day.day} items={list} className="mt-1 px-1">
        {list.map((item, index) => {
          const part = timeOfDay(item.time);
          const changed = index > 0 && timeOfDay(list[index - 1].time) !== part;
          return <Row key={item.id} item={item} day={day} trip={trip} detailed={detailed} part={changed ? TIME_OF_DAY_LABEL[part] : undefined} />;
        })}
      </DayList>
      {list.length === 0 && <p className="px-3 py-6 text-sm text-(--muted)">這一章還空著。把其他天的行程拖進來，或請 AI 安排。</p>}
      <p className="flex items-center gap-1.5 px-3 pt-3 text-xs text-(--faint) [&_svg]:size-3.5">
        <BedDouble />
        {day.lodging === "當天返程" ? "當天返程，不過夜" : `住 ${day.lodging}`}
      </p>
    </section>
  );
}

function ContentsEntry({ day, trip, active, onSelect }: { day: Day; trip: Trip; active: boolean; onSelect: () => void }) {
  const { setNodeRef, isOver } = useDayDrop(day.day);
  return (
    <li ref={setNodeRef} className="relative">
      <span aria-hidden className={cn("absolute top-3 bottom-3 -left-px w-0.5 rounded-full transition-colors", active ? "" : "bg-transparent")} style={active ? { background: band(day.day) } : undefined} />
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cn(
          "grid w-full grid-cols-[2.75rem_1fr] items-center gap-x-2 rounded-xl py-2 pr-2 pl-3 text-left transition-colors",
          active ? "text-(--ink)" : "text-(--muted) hover:text-(--ink)",
          isOver && "bg-(--raised) text-(--ink)",
        )}
      >
        <span className={cn(NUMERAL, "text-4xl leading-none")} style={active ? { color: band(day.day) } : undefined}>
          {day.day}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{day.theme}</span>
          <span className={cn(MONO, "text-xs text-(--faint)")}>
            {day.date}　{(trip.items[day.day] ?? []).length} 項
          </span>
        </span>
      </button>
    </li>
  );
}

function Contents({ trip, active, view, onView, onSelect }: { trip: Trip; active: number; view: View; onView: (view: View) => void; onSelect: (day: number) => void }) {
  return (
    <nav aria-label="目錄" className="flex flex-col lg:min-h-0 gap-6 border-(--line) px-4 py-8 lg:border-r">
      <div className="flex items-start justify-between gap-2 px-3">
        <div>
          <h1 className="text-2xl leading-tight font-bold tracking-tight">{TRIP.title}</h1>
          <p className={cn(MONO, "mt-1.5 text-xs text-(--muted)")}>
            05.10–05.14　{TRIP.party}
          </p>
        </div>
        <MoreMenu
          trigger={
            <button type="button" aria-label="行程動作" className={BTN}>
              <Ellipsis />
            </button>
          }
          contentClassName={MENU.content}
          itemClassName={MENU.item}
          dangerClassName={MENU.danger}
          items={[
            { label: "編輯偏好", icon: <Settings2 /> },
            { label: "輸出成 PDF", icon: <Upload /> },
            { label: "刪除行程", icon: <Trash2 />, danger: true },
          ]}
        />
      </div>
      <div role="radiogroup" aria-label="瀏覽方式" className="mx-3 grid grid-cols-2 rounded-xl bg-(--panel) p-1">
        {(
          [
            ["all", "全部", <Rows3 key="all" />],
            ["day", "單日", <Focus key="day" />],
          ] as const
        ).map(([value, label, icon]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={view === value}
            onClick={() => onView(value)}
            className={cn("flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm transition-colors [&_svg]:size-4", view === value ? "bg-(--raised) text-(--ink)" : "text-(--muted) hover:text-(--ink)")}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>
      {/* Phones: the contents shrink to a strip of chapter numbers. */}
      <ol className="-mx-4 flex gap-2 overflow-x-auto px-7 lg:hidden">
        {trip.days.map((day) => (
          <li key={day.day}>
            <button
              type="button"
              onClick={() => onSelect(day.day)}
              aria-current={day.day === active ? "true" : undefined}
              aria-label={`第 ${day.day} 天：${day.theme}`}
              className={cn(NUMERAL, "flex size-12 items-center justify-center rounded-full text-2xl", day.day === active ? "text-(--bg)" : "bg-(--panel) text-(--muted)")}
              style={day.day === active ? { background: band(day.day) } : undefined}
            >
              {day.day}
            </button>
          </li>
        ))}
      </ol>
      <div className="hidden min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain pr-1 lg:flex">
        {stayGroups(trip.days).map((group) => (
          <div key={group.days[0].day}>
            <p className="mb-1 flex items-center gap-1.5 px-3 text-xs text-(--faint) [&_svg]:size-3.5">
              <BedDouble />
              <span className="truncate">{group.nights > 0 ? group.lodging : "最後一天，不過夜"}</span>
              {group.nights > 0 && <span className={cn(MONO, "ml-auto shrink-0")}>{group.nights} 晚</span>}
            </p>
            <ol className="border-l border-(--line)">
              {group.days.map((day) => (
                <ContentsEntry key={day.day} day={day} trip={trip} active={day.day === active} onSelect={() => onSelect(day.day)} />
              ))}
            </ol>
          </div>
        ))}
      </div>
    </nav>
  );
}

function Margin({ trip, active }: { trip: Trip; active: number }) {
  const [ledger, setLedger] = useState(false);
  const max = Math.max(...trip.days.map((day) => trip.costOf(day.day)), 1);
  const current = trip.days.find((day) => day.day === active);
  return (
    <aside aria-label="預估花費與 AI 助理" className="flex flex-col lg:min-h-0 bg-(--panel) xl:border-l xl:border-(--line)">
      <section aria-label="預估花費" className="border-b border-(--line) px-6 pt-6 pb-4">
        <p className="text-sm text-(--muted)">預估花費　{TRIP.party}</p>
        <p className={cn(MONO, "mt-1 text-3xl font-light")}>{formatCost(trip.total)}</p>
        {current && (
          <p className="mt-3 flex items-center gap-2 text-sm">
            <span className="size-2.5 rounded-full" style={{ background: band(current.day) }} />
            第 {current.day} 天
            <span className={cn(MONO, "ml-auto text-(--muted)")}>{formatCost(trip.costOf(current.day))}</span>
          </p>
        )}
        <button type="button" onClick={() => setLedger((value) => !value)} aria-expanded={ledger} className="mt-3 flex items-center gap-1 text-xs text-(--muted) hover:text-(--ink)">
          {ledger ? "收起每天明細" : "看每天明細"}
          <ChevronDown className={cn("size-3.5 transition-transform", ledger && "rotate-180")} />
        </button>
        {ledger && (
          <dl className="mt-3 flex flex-col gap-2 text-xs">
            {trip.days.map((day) => (
              <div key={day.day} className="grid grid-cols-[3.25rem_1fr_5.5rem] items-center gap-2.5">
                <dt className={cn(day.day === active ? "text-(--ink)" : "text-(--muted)")}>第 {day.day} 天</dt>
                <span className="h-1.5 overflow-hidden rounded-full bg-(--raised)">
                  <span className="block h-full rounded-full" style={{ width: `${(trip.costOf(day.day) / max) * 100}%`, background: band(day.day) }} />
                </span>
                <dd className={cn(MONO, "text-right text-(--muted)")}>{formatCost(trip.costOf(day.day))}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 py-5">
        <div className="flex-1" />
        {trip.messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} className="ml-8 self-end text-right">
              {message.context && <p className="mb-1.5 text-xs text-(--muted)">關於 {message.context}</p>}
              <p className="inline-block rounded-2xl rounded-br-md bg-(--raised) px-4 py-2.5 text-left text-sm">{message.text}</p>
            </div>
          ) : (
            <div key={message.id} className="mr-4 flex flex-col gap-3">
              <p className="flex gap-2.5 text-sm leading-relaxed">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-(--muted)" />
                {message.text}
              </p>
              {message.replies && (
                <div className="flex flex-wrap gap-2 pl-6">
                  {QUICK_REPLIES.map((reply) => (
                    <button key={reply} type="button" onClick={() => trip.send(reply)} className="rounded-full px-3.5 py-1.5 text-sm ring-1 ring-(--line) hover:bg-(--raised)">
                      {reply}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ),
        )}
      </div>
      <div className="px-6 pb-6">
        <ComposerField
          onSubmit={(text) => trip.send(text)}
          className="flex items-end gap-2 rounded-2xl bg-(--raised) p-3 focus-within:ring-2 focus-within:ring-(--muted)"
          fieldClassName="text-sm placeholder:text-(--muted)"
          buttonClassName="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--ink) text-(--bg) disabled:opacity-40 [&_svg]:size-4"
          button={<ArrowUp />}
        />
      </div>
    </aside>
  );
}

function DockMessage({ text, action, icon, onAction, onDismiss }: { text: string; action: string; icon: ReactNode; onAction: () => void; onDismiss: () => void }) {
  const handlers = useAutoDismiss(onDismiss);
  return (
    <span role="status" {...handlers} className="flex items-center gap-3">
      <span>{text}</span>
      <button type="button" onClick={onAction} className="-mr-2 flex items-center gap-1.5 rounded-full bg-(--bg) px-3.5 py-1.5 text-(--ink) [&_svg]:size-4">
        {icon}
        {action}
      </button>
    </span>
  );
}

/** Delete target while dragging; afterwards, in the same place, the undo offer (or a move notice). */
function Dock({ onShowDay }: { onShowDay: (day: number) => void }) {
  const { setNodeRef, mode, undo, restore, notice, dismiss } = useDeleteDock();
  const target = mode === "drag" || mode === "over";
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-6 z-40 flex justify-center px-4">
      <div
        ref={setNodeRef}
        role={target ? "region" : undefined}
        aria-label={target ? "拖到這裡刪除" : undefined}
        className={cn(
          "flex h-14 min-w-72 items-center justify-center gap-3 rounded-full px-5 text-sm shadow-2xl transition-[opacity,scale,background-color] duration-200",
          mode === null ? "scale-95 opacity-0" : "pointer-events-auto scale-100 opacity-100",
          mode === "over" ? "bg-(--danger) text-(--bg)" : mode === "drag" ? "bg-(--panel) text-(--ink) ring-2 ring-(--danger)" : "bg-(--ink) text-(--bg)",
        )}
      >
        {mode === "undo" && undo ? (
          <DockMessage key={`undo-${undo.id}`} text={`已刪除「${undo.label}」`} action="復原" icon={<Undo2 />} onAction={restore} onDismiss={dismiss} />
        ) : mode === "notice" && notice ? (
          <DockMessage
            key={`notice-${notice.id}`}
            text={notice.text}
            action="查看"
            icon={<Focus />}
            onAction={() => {
              onShowDay(notice.day);
              dismiss();
            }}
            onDismiss={dismiss}
          />
        ) : target ? (
          <>
            <Trash2 className="size-4" play={mode === "over"} />
            {mode === "over" ? "放開以刪除" : "拖到這裡刪除"}
          </>
        ) : null}
      </div>
    </div>
  );
}

function Book({ trip, area }: { trip: Trip; area: RefObject<HTMLElement | null> }) {
  const [view, setView] = useState<View>("all");
  const [focus, setFocus] = useState(1);
  const [inView, setInView] = useState(1);
  const { dragging } = useDragState();
  const draggingDay = dragging ? trip.days.find((day) => (trip.items[day.day] ?? []).some((item) => item.id === dragging.id))?.day : undefined;
  const focusIndex = Math.max(0, trip.days.findIndex((day) => day.day === focus));
  const focusDay = trip.days[focusIndex] ?? trip.days[0];
  const shownDay = view === "day" && draggingDay !== undefined ? (trip.days.find((day) => day.day === draggingDay) ?? focusDay) : focusDay;

  const step = (by: -1 | 1) => {
    const next = trip.days[focusIndex + by];
    if (next) setFocus(next.day);
  };
  useArrowKeys(view === "day", step);

  // In the all-days view, the chapter in view is the last band that passed the top third.
  useEffect(() => {
    const element = area.current;
    if (!element || view !== "all") return;
    // Desktop scrolls the main column; phones scroll the whole page grid around it.
    const scrollers = [element, element.closest<HTMLElement>(".overflow-y-auto:not(main)")].filter((node): node is HTMLElement => !!node);
    const onScroll = () => {
      const line = Math.max(element.getBoundingClientRect().top, 0) + window.innerHeight / 3;
      let current = trip.days[0]?.day ?? 1;
      for (const { day } of trip.days) {
        const top = document.getElementById(`v10-day-${day}`)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) current = day;
      }
      setInView(current);
    };
    // Fonts and folds change the chapters' heights after mount: measure again then too.
    const resize = new ResizeObserver(onScroll);
    if (element.firstElementChild) resize.observe(element.firstElementChild);
    for (const node of scrollers) node.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      resize.disconnect();
      for (const node of scrollers) node.removeEventListener("scroll", onScroll);
    };
  }, [area, trip.days, view]);

  const active = view === "day" ? shownDay.day : inView;
  const show = (day: number) => {
    setFocus(day);
    if (view === "all") document.getElementById(`v10-day-${day}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[18rem_minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[18rem_minmax(0,1fr)_22rem]">
      <Contents trip={trip} active={active} view={view} onView={setView} onSelect={show} />
      <div className="relative min-w-0 lg:flex lg:min-h-0 lg:flex-col">
        <main ref={area} className="min-w-0 px-4 pt-8 pb-32 md:px-8 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
          <div className="mx-auto flex max-w-3xl flex-col gap-12">
            {view === "all" ? (
              trip.days.map((day) => (
                <Chapter
                  key={day.day}
                  day={day}
                  trip={trip}
                  onFocus={() => {
                    setFocus(day.day);
                    setView("day");
                  }}
                />
              ))
            ) : (
              <div className="flex flex-col gap-6">
                <Chapter day={shownDay} trip={trip} detailed />
                <div className="grid grid-cols-2 gap-3">
                  {[trip.days[focusIndex - 1], trip.days[focusIndex + 1]].map((day, index) =>
                    day ? (
                      <button
                        key={day.day}
                        type="button"
                        onClick={() => step(index === 0 ? -1 : 1)}
                        className={cn("flex items-center gap-3 rounded-2xl bg-(--panel) px-4 py-3 text-left hover:bg-(--raised) [&_svg]:size-4", index === 1 && "col-start-2 flex-row-reverse text-right")}
                      >
                        {index === 0 ? <ChevronLeft /> : <ChevronRight />}
                        <span className="min-w-0">
                          <span className={cn(MONO, "block text-xs text-(--muted)")}>第 {day.day} 天</span>
                          <span className="block truncate text-sm font-semibold">{day.theme}</span>
                        </span>
                      </button>
                    ) : (
                      <span key={index} />
                    ),
                  )}
                </div>
                <p className="text-center text-xs text-(--faint)">鍵盤 ← → 也可以切換</p>
              </div>
            )}
          </div>
        </main>
        <Dock
          onShowDay={(day) => {
            setFocus(day);
            if (view === "all") requestAnimationFrame(() => show(day));
          }}
        />
      </div>
      <Margin trip={trip} active={active} />
    </div>
  );
}

export default function ChaptersMockup() {
  const trip = useTrip();
  const area = useRef<HTMLElement>(null);
  return (
    <div style={PALETTE} className={cn(latin.variable, cjk.variable, mono.variable, "flex min-h-0 flex-1 flex-col bg-(--bg) text-(--ink)")}>
      <TripDnd trip={trip} area={area} renderOverlay={(item) => <Line item={item} lifted />}>
        <Book trip={trip} area={area} />
      </TripDnd>
    </div>
  );
}
