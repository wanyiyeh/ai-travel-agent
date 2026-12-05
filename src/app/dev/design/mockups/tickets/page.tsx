"use client";

import { Funnel_Sans, Martian_Mono, Noto_Sans_TC } from "next/font/google";
import { useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { cn } from "@/lib/cn";

import { daySpan, formatCost, formatMinutes, itemLabel, MEAL_LABEL, QUICK_REPLIES, stayGroups, TRIP, type Day, type Item } from "../_kit/data";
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

// Itinerary mock-up · Tickets. Every day is a ticket on an oak table. From
// the design review:
// - Browse all days by default; switch to 單日 for one day at a time with
//   more detail (notes, a day summary, ← / → to step). 「只看這天」 on a
//   ticket jumps straight in.
// - Chat on the right with the budget on top of it.
// - Delete target only while dragging,
//   and the undo offer shows up in the same spot.
// - Lodging is a light bracket on the table grouping tickets, not the main
//   structure.
// Type: sans only (Funnel Sans + Noto Sans TC), with Martian Mono for what a
// ticket prints: dates, times, prices, the stub's barcode caption.
// Dark: birch tickets read as objects on the oak; the day colors stay rich.

const latin = Funnel_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-c-latin" });
const cjk = Noto_Sans_TC({ weight: ["400", "500", "700", "900"], preload: false, variable: "--font-c-cjk" });
const mono = Martian_Mono({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-c-mono" });

const PALETTE = {
  "--table": "#2A1912",
  "--table-2": "#352219",
  "--table-3": "#433027",
  "--paper": "#F2EBDD",
  "--paper-2": "#E7DDCB",
  "--paper-3": "#D9CDB6",
  "--ink": "#2A1A12",
  "--ink-2": "#6F5E4C",
  "--on-table": "#EFE4D2",
  "--on-table-2": "#B7A38B",
  "--rust": "#B3532E",
  fontFamily: "var(--font-c-latin), var(--font-c-cjk), sans-serif",
} as CSSProperties;

const MONO = "font-(family-name:--font-c-mono) tracking-tight";

/** One color and shape per day, after the still-life exhibition tickets. */
const DAY_ART: { color: string; shape: (fill: string) => ReactNode }[] = [
  {
    color: "#55613C",
    shape: (fill) => (
      <path
        fill={fill}
        d="M32 4c3 0 4 4 5 8 3-3 7-5 9-3s0 6-3 9c4 1 8 2 8 5s-4 4-8 5c3 3 5 7 3 9s-6 0-9-3c-1 4-2 8-5 8s-4-4-5-8c-3 3-7 5-9 3s0-6 3-9c-4-1-8-2-8-5s4-4 8-5c-3-3-5-7-3-9s6 0 9 3c1-4 2-8 5-8Z"
        transform="translate(0 6)"
      />
    ),
  },
  {
    color: "#B07A2E",
    shape: (fill) => (
      <g fill={fill}>
        <ellipse cx="32" cy="22" rx="16" ry="12" />
        <path d="M18 34h28l-4 26H22Z" />
      </g>
    ),
  },
  {
    color: "#4F6E76",
    shape: (fill) => (
      <g fill={fill}>
        <circle cx="32" cy="16" r="6" />
        <ellipse cx="32" cy="36" rx="14" ry="16" />
      </g>
    ),
  },
  {
    color: "#A3462B",
    shape: (fill) => (
      <g fill={fill}>
        <path d="M14 14h36c0 9-8 14-18 14S14 23 14 14Z" />
        <path d="M14 32h36c0 9-8 14-18 14S14 41 14 32Z" />
        <path d="M14 50h36c0 7-8 10-18 10S14 57 14 50Z" />
      </g>
    ),
  },
  {
    color: "#5A3447",
    shape: (fill) => (
      <g fill={fill}>
        <rect x="18" y="8" width="28" height="22" rx="11" />
        <path d="M22 32h20v6c6 3 10 8 10 14a20 20 0 0 1-40 0c0-6 4-11 10-14Z" />
      </g>
    ),
  },
];
const art = (day: number) => DAY_ART[(day - 1) % DAY_ART.length];

const ON_PAPER_BTN =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink-2) transition-colors hover:bg-(--paper-2) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) [&_svg]:size-4";
const ON_TABLE_BTN =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-(--on-table-2) transition-colors hover:bg-(--table-3) hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4";
/** Hidden until the row is hovered or focused; always shown on touch screens. */
const REVEAL = "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100";

const MENU: MenuStyle = {
  content: "min-w-48 rounded-xl bg-(--paper) p-1 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)",
  item: "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--paper-2) data-disabled:opacity-40 data-[state=open]:bg-(--paper-2) [&_svg]:size-4",
  danger: "text-(--rust)",
  separator: "my-1 h-px bg-(--paper-3)",
  label: `px-3 pt-1.5 pb-1 text-xs text-(--ink-2)`,
};

type View = "all" | "day";

/** The stub's barcode: one bar per item, as wide as its duration. Meals and travel print darker. */
function Barcode({ items, color }: { items: Item[]; color: string }) {
  const total = items.reduce((sum, item) => sum + item.minutes, 0) || 1;
  return (
    <div aria-hidden className="flex h-7 w-full gap-[2px]">
      {items.map((item) => (
        <span
          key={item.id}
          className="h-full rounded-[1px]"
          style={{ flexGrow: item.minutes / total, background: item.kind === "stop" ? color : "var(--ink)", opacity: item.kind === "stop" ? 0.85 : 0.9 }}
        />
      ))}
      {items.length === 0 && <span className="h-full flex-1 rounded-[1px] border border-dashed border-(--paper-3)" />}
    </div>
  );
}

function KindMark({ item }: { item: Item }) {
  if (item.kind === "transit") return <Plane className="size-3.5 shrink-0 text-(--rust)" aria-label="交通" />;
  if (item.kind === "meal") return <Utensils className="size-3.5 shrink-0 text-(--rust)" aria-label="用餐" />;
  return null;
}

/** The row's content; `detailed` adds the note, area and rating (single-day view). */
function Line({ item, detailed = false, lifted = false }: { item: Item; detailed?: boolean; lifted?: boolean }) {
  return (
    <div className={cn("grid min-w-0 flex-1 grid-cols-[3.25rem_1fr] items-baseline gap-x-3 py-3 sm:grid-cols-[3.75rem_1fr_auto] sm:gap-x-4", lifted && "w-[34rem] max-w-[80vw] rounded-xl bg-(--paper) px-4 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)")}>
      <span className={cn(MONO, "text-sm text-(--ink)")}>{item.time}</span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5">
          <KindMark item={item} />
          {item.kind === "meal" && item.mealType && <span className="shrink-0 text-sm text-(--rust)">{MEAL_LABEL[item.mealType]}</span>}
          <span className="truncate font-semibold">{item.name}</span>
        </p>
        {/* On phones the duration and price sit under the name instead of in their own column. */}
        <p className={cn(MONO, "mt-1 text-xs text-(--ink-2) sm:hidden")}>
          {formatMinutes(item.minutes)}　{formatCost(item.cost)}
        </p>
        {detailed && item.note && <p className="mt-1 text-sm leading-relaxed text-(--ink-2)">{item.note}</p>}
        {detailed && (item.area || item.rating) && (
          <p className="mt-1.5 flex items-center gap-3 text-xs text-(--ink-2)">
            {item.area && <span>{item.area}</span>}
            {item.rating && (
              <span className="flex items-center gap-0.5 [&_svg]:size-3">
                <Star solid />
                {item.rating.toFixed(1)}
              </span>
            )}
          </p>
        )}
      </div>
      <span className={cn(MONO, "hidden text-right text-xs leading-relaxed text-(--ink-2) sm:block")}>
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
        className="flex items-end gap-2 rounded-2xl bg-(--table-2) p-3 text-(--on-table) shadow-2xl ring-1 ring-(--table-3)"
        fieldClassName="text-sm placeholder:text-(--on-table-2)"
        buttonClassName="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--paper) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
        button={<ArrowUp />}
      />
      <p className="mt-1.5 px-2 text-xs text-(--on-table-2)">送出後會出現在右邊的對話裡　Esc 取消</p>
    </div>
  );
}

function Row({ item, day, trip, detailed }: { item: Item; day: Day; trip: Trip; detailed: boolean }) {
  const { rowRef, rowStyle, foldRef, handleProps, isDragging } = useTripItem(item, { gap: 0 });
  const key = `item-${item.id}`;
  const label = `第 ${day.day} 天・${itemLabel(item)}`;
  return (
    <li ref={rowRef} style={rowStyle} className={cn("relative", trip.editing?.key === key && "z-20")} aria-hidden={trip.leaving.has(item.id) || undefined}>
      <div ref={foldRef} className="overflow-hidden">
        <div className={cn("group/row flex items-center gap-1 border-b border-dashed border-(--paper-3) pl-1", isDragging && "opacity-30", trip.editing?.key === key && "bg-(--paper-2)")}>
          <span {...handleProps} className={cn(ON_PAPER_BTN, "-ml-2 size-7", handleProps ? cn(REVEAL, "cursor-grab active:cursor-grabbing") : "invisible")}>
            <GripVertical />
          </span>
          <Line item={item} detailed={detailed} />
          <div className={cn("flex", trip.editing?.key === key ? "opacity-100" : REVEAL)}>
            <button type="button" aria-label={`請 AI 調整「${itemLabel(item)}」`} title="請 AI 調整" data-edit-trigger className={ON_PAPER_BTN} onClick={() => trip.openEdit({ key, label })}>
              <Sparkles />
            </button>
            <ItemMenu
              trigger={
                <button type="button" aria-label={`「${itemLabel(item)}」的更多動作`} className={ON_PAPER_BTN}>
                  <Ellipsis />
                </button>
              }
              style={MENU}
              days={trip.days.map((entry) => ({ day: entry.day, label: `第 ${entry.day} 天　${entry.date} ${entry.theme}` }))}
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

function Ticket({
  day,
  trip,
  open,
  onToggle,
  onFocus,
  detailed = false,
}: {
  day: Day;
  trip: Trip;
  open: boolean;
  onToggle?: () => void;
  onFocus?: () => void;
  detailed?: boolean;
}) {
  const list = trip.items[day.day] ?? [];
  const { color, shape } = art(day.day);
  const key = `day-${day.day}`;
  const [month, date] = day.date.split("/");
  const stops = list.filter((item) => item.kind === "stop").length;
  const meals = list.filter((item) => item.kind === "meal").length;

  return (
    <article id={`v9-day-${day.day}`} aria-label={`第 ${day.day} 天：${day.theme}`} className="relative flex scroll-mt-6 flex-col rounded-2xl bg-(--paper) text-(--ink) shadow-[0_24px_40px_-28px_rgba(0,0,0,0.8)] sm:flex-row">
      {/* Stub */}
      {/* On phones the stub runs across the top of the ticket. */}
      <div className="flex shrink-0 items-center gap-3 px-5 pt-4 pb-3 sm:w-32 sm:flex-col sm:px-3 sm:py-5">
        <span className={cn(MONO, "hidden text-xs text-(--ink-2) sm:block")}>第 {day.day} 天</span>
        <svg viewBox="0 0 64 64" className="size-8 sm:order-3 sm:size-14" aria-hidden>
          {shape(color)}
        </svg>
        <span className={cn(MONO, "text-xl font-light sm:order-2 sm:text-3xl sm:[writing-mode:vertical-rl]")}>
          {month.padStart(2, "0")}.{date.padStart(2, "0")}
        </span>
        <div className="ml-auto flex w-24 flex-col items-center gap-1.5 sm:order-4 sm:mt-auto sm:ml-0 sm:w-full">
          <Barcode items={list} color={color} />
          <span className={cn(MONO, "text-2xs text-(--ink-2)")}>{daySpan(list) || "未安排"}</span>
        </div>
      </div>
      {/* Perforation */}
      <span aria-hidden className="relative h-0 border-t-2 border-dashed border-(--paper-3) sm:h-auto sm:w-0 sm:border-t-0 sm:border-l-2">
        <span className="absolute -top-3 -left-3 size-6 rounded-full bg-(--table) sm:-top-3 sm:-left-3" />
        <span className="absolute -top-3 -right-3 size-6 rounded-full bg-(--table) sm:top-auto sm:right-auto sm:-bottom-3 sm:-left-3" />
      </span>
      {/* Body */}
      <div className="relative min-w-0 flex-1 px-5 pt-5 pb-4 sm:px-7">
        <header className="flex flex-wrap items-start gap-x-2">
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <p className={cn(MONO, "text-xs text-(--ink-2)")}>
              {day.weekday}　{day.city}
            </p>
            <h2 className="mt-1 text-2xl font-black tracking-tight" style={{ color }}>
              {onToggle ? (
                <button type="button" onClick={onToggle} aria-expanded={open} className="text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust)">
                  {day.theme}
                </button>
              ) : (
                day.theme
              )}
            </h2>
          </div>
          <span className={cn(MONO, "pt-2 text-sm sm:pt-6")}>{formatCost(trip.costOf(day.day))}</span>
          <div className="ml-auto flex items-center pt-0 sm:ml-0 sm:pt-4">
            {onFocus && (
              <button type="button" onClick={onFocus} aria-label={`只看第 ${day.day} 天`} title="只看這天" className={ON_PAPER_BTN}>
                <Focus />
              </button>
            )}
            <button type="button" onClick={() => trip.openEdit({ key, label: `第 ${day.day} 天：${day.theme}` })} aria-label={`請 AI 調整第 ${day.day} 天`} title="請 AI 調整這天" data-edit-trigger className={ON_PAPER_BTN}>
              <Sparkles />
            </button>
            <MoreMenu
              trigger={
                <button type="button" aria-label={`第 ${day.day} 天的更多動作`} className={ON_PAPER_BTN}>
                  <Ellipsis />
                </button>
              }
              contentClassName={MENU.content}
              itemClassName={MENU.item}
              dangerClassName={MENU.danger}
              items={[{ label: "刪除這一天", icon: <Trash2 />, danger: true, onSelect: () => trip.removeDay(day.day) }]}
            />
            {onToggle && (
              <button type="button" onClick={onToggle} aria-label={open ? "收起這天" : "展開這天"} aria-expanded={open} className={ON_PAPER_BTN}>
                <ChevronDown className={cn("transition-transform", !open && "-rotate-90")} />
              </button>
            )}
          </div>
        </header>
        {trip.editing?.key === key && <FloatingComposer trip={trip} className="top-20 right-6" />}

        {detailed && (
          <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-(--paper-3) sm:grid-cols-4">
            {[
              ["時段", daySpan(list) || "—"],
              ["景點", `${stops} 個`],
              ["用餐", `${meals} 餐`],
              ["住宿", day.lodging],
            ].map(([label, value]) => (
              <div key={label} className="bg-(--paper-2) px-3.5 py-2.5">
                <dt className="text-xs text-(--ink-2)">{label}</dt>
                <dd className={cn(label === "住宿" ? "truncate text-sm font-medium" : cn(MONO, "text-sm"))}>{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {open ? (
          <>
            <DayList day={day.day} items={list} className="mt-3 border-t border-dashed border-(--paper-3)">
              {list.map((item) => (
                <Row key={item.id} item={item} day={day} trip={trip} detailed={detailed} />
              ))}
            </DayList>
            {list.length === 0 && <p className="mt-4 rounded-xl border border-dashed border-(--paper-3) p-5 text-sm text-(--ink-2)">這張票還空著。把其他天的行程拖進來，或按「請 AI 調整這天」。</p>}
          </>
        ) : (
          <p className="mt-2 truncate text-sm text-(--ink-2)">
            {list.length > 0 ? list.map((item) => item.name).join("　›　") : "還沒有安排"}
          </p>
        )}
      </div>
    </article>
  );
}

/** Lodging as a light bracket on the table, grouping the tickets that end at the same place. */
function StayBracket({ lodging, nights, children }: { lodging: string; nights: number; children: ReactNode }) {
  return (
    <div className="relative flex flex-col gap-4 border-l border-(--table-3) pl-4 sm:pl-5">
      <p className="-ml-[calc(1rem+5px)] flex items-center gap-2 text-sm text-(--on-table-2) sm:-ml-[calc(1.25rem+5px)]">
        <span className="size-2.5 rounded-full border-2 border-(--on-table-2) bg-(--table)" />
        {nights > 0 ? (
          <>
            <BedDouble className="size-4" />
            {lodging}
            <span className={MONO}>{nights} 晚</span>
          </>
        ) : (
          "最後一天，不過夜"
        )}
      </p>
      {children}
    </div>
  );
}

function DayPicker({ day, active, onSelect }: { day: Day; active: boolean; onSelect: () => void }) {
  const { setNodeRef, isOver } = useDayDrop(day.day);
  const { color, shape } = art(day.day);
  return (
    <button
      ref={setNodeRef}
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 transition-colors",
        active ? "bg-(--paper) text-(--ink)" : "bg-(--table-2) text-(--on-table-2) hover:text-(--on-table)",
        isOver && "ring-2 ring-(--paper)",
      )}
    >
      <svg viewBox="0 0 64 64" className="size-5" aria-hidden>
        {shape(active ? color : "currentColor")}
      </svg>
      <span className={cn(MONO, "text-xs")}>{day.date}</span>
      <span className="text-sm">第 {day.day} 天</span>
    </button>
  );
}

/** Undo or move notice: keyed per message, so each one gets its own countdown. */
function DockMessage({ text, action, onAction, icon, onDismiss }: { text: string; action: string; onAction: () => void; icon: ReactNode; onDismiss: () => void }) {
  const handlers = useAutoDismiss(onDismiss);
  return (
    <span role="status" {...handlers} className="flex items-center gap-3">
      <span>{text}</span>
      <button type="button" onClick={onAction} className="-mr-2 flex items-center gap-1.5 rounded-full bg-(--ink) px-3.5 py-1.5 text-(--paper) [&_svg]:size-4">
        {icon}
        {action}
      </button>
    </span>
  );
}

/** Delete target while dragging; afterwards, in the same place, the undo offer (or a move notice). */
function Dock({ onShowDay }: { onShowDay: (day: number) => void }) {
  const { setNodeRef, mode, undo, restore, notice, dismiss } = useDeleteDock();
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-6 z-40 flex justify-center px-4">
      <div
        ref={setNodeRef}
        role={mode === "drag" || mode === "over" ? "region" : undefined}
        aria-label={mode === "drag" || mode === "over" ? "拖到這裡刪除" : undefined}
        className={cn(
          "flex h-14 min-w-72 items-center justify-center gap-3 rounded-full px-5 text-sm shadow-2xl transition-[opacity,scale,background-color] duration-200",
          mode === null ? "scale-95 opacity-0" : "pointer-events-auto scale-100 opacity-100",
          mode === "over" ? "bg-(--rust) text-(--paper)" : mode === "drag" ? "bg-(--table-2) text-(--on-table) ring-2 ring-(--rust)" : "bg-(--paper) text-(--ink)",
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
        ) : mode === "drag" || mode === "over" ? (
          <>
            <Trash2 className="size-4" play={mode === "over"} />
            {mode === "over" ? "放開以刪除" : "拖到這裡刪除"}
          </>
        ) : null}
      </div>
    </div>
  );
}

function Budget({ trip, focusDay }: { trip: Trip; focusDay?: number }) {
  const [open, setOpen] = useState(false);
  const total = trip.total || 1;
  return (
    <section aria-label="預估花費" className="border-b border-(--table-3) px-6 pt-6 pb-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm text-(--on-table-2)">預估花費　{TRIP.party}</h2>
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex items-center gap-1 rounded-full text-xs text-(--on-table-2) hover:text-(--on-table)">
          每天明細
          <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <p className={cn(MONO, "mt-1 text-3xl font-light text-(--on-table)")}>{formatCost(trip.total)}</p>
      <div className="mt-4 flex h-2.5 gap-[3px] overflow-hidden rounded-full" aria-hidden>
        {trip.days.map((day) => (
          <span
            key={day.day}
            className="h-full transition-opacity"
            style={{ flexGrow: trip.costOf(day.day) / total, background: art(day.day).color, opacity: focusDay === undefined || focusDay === day.day ? 1 : 0.3 }}
          />
        ))}
      </div>
      {open && (
        <dl className="mt-4 flex flex-col gap-2 text-sm text-(--on-table)">
          {trip.days.map((day) => (
            <div key={day.day} className={cn("flex items-center gap-2.5", focusDay !== undefined && focusDay !== day.day && "opacity-50")}>
              <dt className="flex min-w-0 items-center gap-2.5">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: art(day.day).color }} />
                <span className={cn(MONO, "text-xs text-(--on-table-2)")}>{day.date}</span>
                <span className="truncate">{day.theme}</span>
              </dt>
              <dd className={cn(MONO, "ml-auto text-xs")}>{formatCost(trip.costOf(day.day))}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function Assistant({ trip, focusDay }: { trip: Trip; focusDay?: number }) {
  return (
    <aside aria-label="預估花費與 AI 助理" className="flex flex-col lg:min-h-0 bg-(--table-2) text-(--on-table) xl:border-l xl:border-(--table-3)">
      <Budget trip={trip} focusDay={focusDay} />
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 py-5">
        <div className="flex-1" />
        {trip.messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} className="ml-8 self-end text-right">
              {message.context && <p className="mb-1.5 text-xs text-(--on-table-2)">關於 {message.context}</p>}
              <p className="inline-block rounded-2xl rounded-br-md bg-(--paper) px-4 py-2.5 text-left text-sm text-(--ink)">{message.text}</p>
            </div>
          ) : (
            <div key={message.id} className="mr-4 flex flex-col gap-3">
              <p className="flex gap-2.5 text-sm leading-relaxed">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-(--on-table-2)" />
                {message.text}
              </p>
              {message.replies && (
                <div className="flex flex-wrap gap-2 pl-6">
                  {QUICK_REPLIES.map((reply) => (
                    <button key={reply} type="button" onClick={() => trip.send(reply)} className="rounded-full px-3.5 py-1.5 text-sm ring-1 ring-(--table-3) hover:bg-(--table-3)">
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
          className="flex items-end gap-2 rounded-2xl bg-(--table-3) p-3 focus-within:ring-2 focus-within:ring-(--on-table-2)"
          fieldClassName="text-sm placeholder:text-(--on-table-2)"
          buttonClassName="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--paper) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
          button={<ArrowUp />}
        />
      </div>
    </aside>
  );
}

function ViewSwitch({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <div role="radiogroup" aria-label="瀏覽方式" className="flex rounded-full bg-(--table-2) p-1">
      {(
        [
          ["all", "全部天數", <Rows3 key="all" />],
          ["day", "單日", <Focus key="day" />],
        ] as const
      ).map(([value, label, icon]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={view === value}
          onClick={() => onChange(value)}
          className={cn(
            "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition-colors [&_svg]:size-4",
            view === value ? "bg-(--paper) text-(--ink)" : "text-(--on-table-2) hover:text-(--on-table)",
          )}
        >
          {icon}
          {label}
        </button>
      ))}
    </div>
  );
}

function Desk({ trip, area }: { trip: Trip; area: RefObject<HTMLElement | null> }) {
  const [view, setView] = useState<View>("all");
  const [focus, setFocus] = useState(1);
  const [open, setOpen] = useState<Set<number>>(() => new Set([1, 2]));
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

  const toggle = (day: number) =>
    setOpen((set) => {
      const next = new Set(set);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });

  return (
    <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_23rem] lg:overflow-hidden">
      <div className="relative min-w-0 lg:flex lg:min-h-0 lg:flex-col">
        <main ref={area} className="min-w-0 px-4 pt-8 pb-32 md:px-10 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 text-(--on-table)">
              <div>
                <h1 className="text-4xl font-black tracking-tight">{TRIP.title}</h1>
                <p className={cn(MONO, "mt-2 text-xs text-(--on-table-2)")}>
                  05.10 – 05.14　{TRIP.party}　{TRIP.length}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <ViewSwitch view={view} onChange={setView} />
                <MoreMenu
                  trigger={
                    <button type="button" aria-label="行程動作" className={ON_TABLE_BTN}>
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
            </header>

            {view === "all" ? (
              <div className="flex flex-col gap-8">
                {stayGroups(trip.days).map((group) => (
                  <StayBracket key={group.days[0].day} lodging={group.lodging} nights={group.nights}>
                    {group.days.map((day) => (
                      <Ticket
                        key={day.day}
                        day={day}
                        trip={trip}
                        open={open.has(day.day) || draggingDay === day.day}
                        onToggle={() => toggle(day.day)}
                        onFocus={() => {
                          setFocus(day.day);
                          setView("day");
                        }}
                      />
                    ))}
                  </StayBracket>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                <div role="tablist" aria-label="選一天" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {trip.days.map((day) => (
                    <DayPicker key={day.day} day={day} active={day.day === shownDay.day} onSelect={() => setFocus(day.day)} />
                  ))}
                </div>
                <Ticket day={shownDay} trip={trip} open detailed />
                <div className="flex items-center justify-between text-sm text-(--on-table-2)">
                  <button type="button" onClick={() => step(-1)} disabled={focusIndex === 0} className="flex items-center gap-1 rounded-full px-3 py-1.5 hover:bg-(--table-2) hover:text-(--on-table) disabled:invisible [&_svg]:size-4">
                    <ChevronLeft />
                    第 {trip.days[focusIndex - 1]?.day} 天
                  </button>
                  <span className="text-xs">鍵盤 ← → 切換</span>
                  <button type="button" onClick={() => step(1)} disabled={focusIndex === trip.days.length - 1} className="flex items-center gap-1 rounded-full px-3 py-1.5 hover:bg-(--table-2) hover:text-(--on-table) disabled:invisible [&_svg]:size-4">
                    第 {trip.days[focusIndex + 1]?.day} 天
                    <ChevronRight />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
        <Dock
          onShowDay={(day) => {
            setOpen((set) => new Set(set).add(day));
            setFocus(day);
            if (view === "all") requestAnimationFrame(() => document.getElementById(`v9-day-${day}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
          }}
        />
      </div>
      <Assistant trip={trip} focusDay={view === "day" ? shownDay.day : undefined} />
    </div>
  );
}

export default function TicketsMockup() {
  const trip = useTrip();
  const area = useRef<HTMLElement>(null);
  return (
    <div style={PALETTE} className={cn(latin.variable, cjk.variable, mono.variable, "flex min-h-0 flex-1 flex-col bg-(--table) text-(--on-table)")}>
      <TripDnd trip={trip} area={area} renderOverlay={(item) => <Line item={item} lifted />}>
        <Desk trip={trip} area={area} />
      </TripDnd>
    </div>
  );
}
