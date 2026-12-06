"use client";

import { Noto_Sans_TC } from "next/font/google";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";

import { cn } from "@/lib/cn";

import { daySpan, formatCost, formatMinutes, itemLabel, MEAL_LABEL, QUICK_REPLIES, stayGroups, TRIP, type Day, type Item } from "../_kit/data";
import { DayList, TripDnd, useDayDrop, useDeleteDock, useDragState, useTripItem } from "../_kit/dnd";
import { ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, GripVertical, NorthStar, Trash2 } from "../_kit/icons";
import { ComposerField, MoreMenu, useArrowKeys, useAutoDismiss, useDismiss, type MenuStyle } from "../_kit/ui";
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
// Type (docs/design/preferences.md, 字型): Noto Sans TC for everything, Chinese and
// Latin, in five sizes (12 / 14 / 16 / 20 / 24) and three weights. No mono:
// in this layout it read as decoration, not as a label.
// Icons: only the day's ⋯ and fold arrow, send, and the day stepper are
// always visible; row actions appear on hover or focus.
// Dark: birch tickets read as objects on the oak; the day colors stay rich.

const sans = Noto_Sans_TC({ weight: ["400", "500", "600"], preload: false, variable: "--font-c-sans" });

/** Colors the mock-up reads; swap the whole set to try another palette. */
export type TicketsPalette = Record<
  "--table" | "--table-2" | "--table-3" | "--paper" | "--paper-2" | "--paper-3" | "--ink" | "--ink-2" | "--on-table" | "--on-table-2" | "--rust",
  string
>;

export const OAK_PALETTE: TicketsPalette = {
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
  "--rust": "#9C4322",
};

/** The type scale: five sizes, three weights. Nothing else sets a font size. */
const TYPE = {
  page: "text-2xl font-semibold tracking-tight",
  day: "text-xl font-semibold",
  item: "text-base font-medium",
  body: "text-sm",
  meta: "text-xs",
};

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
  item: "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--paper-2) data-disabled:opacity-40 data-[state=open]:bg-(--paper-2)",
  danger: "text-(--rust)",
  separator: "my-1 h-px bg-(--paper-3)",
  label: `px-3 pt-1.5 pb-1 text-xs text-(--ink-2)`,
};

type View = "all" | "day";

/** 景點 / 早餐 / 午餐 / 晚餐 / 交通: the first word of the line under the name. */
function kindLabel(item: Item) {
  if (item.kind === "transit") return "交通";
  if (item.kind === "meal" && item.mealType) return MEAL_LABEL[item.mealType];
  return "景點";
}

/** Three tones on paper (sights, meals, rides), dark enough for 12px text (AA on --paper). */
const KIND_TONE: Record<Item["kind"], string> = { stop: "#4F5B36", meal: "#8A5418", transit: "#3D5D67" };

/**
 * One column grid shared by every row (and the drag overlay), so time, name,
 * duration and price line up across rows (the layout picked as 集大成 on
 * /dev/design/mockups/items). Phones fold duration and price under the name.
 */
const ROW_GRID =
  "grid grid-cols-[3rem_minmax(0,1fr)_2rem] items-center gap-x-3 sm:grid-cols-[3rem_minmax(0,1fr)_5.5rem_4.75rem_2rem] sm:gap-x-4";

function Cells({ item, detailed = false, actions }: { item: Item; detailed?: boolean; actions?: ReactNode }) {
  return (
    <>
      <span className={cn(TYPE.body, "text-(--ink-2)")}>{item.time}</span>
      <div className="min-w-0">
        <p className={cn(TYPE.item, "truncate")}>{item.name}</p>
        <p className={cn(TYPE.meta, "mt-0.5 text-(--ink-2)")}>
          <span style={{ color: KIND_TONE[item.kind] }} className="font-medium">
            {kindLabel(item)}
          </span>
          {item.rating !== undefined && `・評分 ${item.rating.toFixed(1)}`}
          <span className="sm:hidden">
            ・{formatMinutes(item.minutes)}・{formatCost(item.cost)}
          </span>
        </p>
      </div>
      <span className={cn(TYPE.meta, "hidden text-right text-(--ink-2) sm:block")}>{formatMinutes(item.minutes)}</span>
      <span className={cn(TYPE.meta, "hidden text-right text-(--ink-2) sm:block")}>{formatCost(item.cost)}</span>
      <div className="flex justify-end">{actions}</div>
      {/* Single-day detail: a second row under the name that spans the name, duration and price columns. */}
      {detailed && (item.note || item.area) && (
        <div className="col-start-2 sm:col-end-5">
          {item.note && <p className={cn(TYPE.body, "mt-1.5 max-w-prose leading-relaxed text-(--ink-2)")}>{item.note}</p>}
          {item.area && <p className={cn(TYPE.meta, "mt-1 text-(--ink-2)")}>{item.area}</p>}
        </div>
      )}
    </>
  );
}

/**
 * How to get from one item to the next. The sample data has no routes yet, so
 * this is a stand-in: the same area is a short walk, another area the metro,
 * and anything touching a flight or train a taxi.
 */
function legBetween(from: Item, to: Item) {
  if (from.kind === "transit" || to.kind === "transit") return "計程車 25 分";
  if (from.area && from.area === to.area) return `步行 ${6 + (from.id.charCodeAt(1) % 6)} 分`;
  return `地鐵 ${15 + (to.id.charCodeAt(1) % 8)} 分`;
}

/**
 * The rule between two rows. The way between them shows in its middle only
 * while the rule (a 16px target) or the row above it is hovered; touch screens
 * always show it. Hidden while anything is being dragged: the order is in flux.
 */
function Leg({ text, hidden }: { text: string; hidden: boolean }) {
  return (
    <li role="separator" aria-label={text} className={cn("group/leg relative flex h-4 items-center", hidden && "invisible")}>
      <span className="h-px flex-1 bg-(--paper-3)" />
      <span
        aria-hidden
        className={cn(
          TYPE.meta,
          "absolute left-1/2 -translate-x-1/2 bg-(--paper) px-2 text-(--ink-2) opacity-0 transition-opacity group-hover/leg:opacity-100 pointer-coarse:opacity-100 [[data-row]:hover+li_&]:opacity-100",
        )}
      >
        {text}
      </span>
    </li>
  );
}

/** Stand-in for the item's details until their form is decided. Esc, the backdrop or 關閉 close it. */
function DetailPlaceholder({ item, onClose }: { item: Item; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-(--table)/70 p-6" onClick={onClose}>
      <div role="dialog" aria-modal aria-label={`${item.name}的詳情`} className="w-full max-w-sm rounded-2xl bg-(--paper) p-6 text-(--ink) shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <p className={cn(TYPE.meta, "text-(--ink-2)")}>
          {item.time}　{kindLabel(item)}
        </p>
        <h3 className={cn(TYPE.item, "mt-1")}>{item.name}</h3>
        <p className={cn(TYPE.body, "mt-3 leading-relaxed text-(--ink-2)")}>詳情視窗的形式還沒決定，這裡先佔位：點整個項目（或聚焦後按 Enter）就會打開。</p>
        <div className="mt-5 flex justify-end">
          <button
            ref={close}
            type="button"
            onClick={onClose}
            className={cn(TYPE.body, "rounded-full px-4 py-1.5 font-medium transition-colors hover:bg-(--paper-2) focus-visible:outline-2 focus-visible:outline-(--rust)")}
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}

/** The drag overlay: the same cells on a lifted strip of paper. */
function Line({ item }: { item: Item }) {
  return (
    <div className={cn(ROW_GRID, "w-[40rem] max-w-[85vw] rounded-xl bg-(--paper) px-4 py-3 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)")}>
      <Cells item={item} />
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

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

function Row({ item, day, trip, detailed }: { item: Item; day: Day; trip: Trip; detailed: boolean }) {
  const { rowRef, rowStyle, foldRef, handleProps, isDragging } = useTripItem(item, { gap: 0 });
  const [showDetail, setShowDetail] = useState(false);
  const key = `item-${item.id}`;
  const label = `第 ${day.day} 天・${itemLabel(item)}`;
  const editing = trip.editing?.key === key;
  // The whole row is the drag handle. Enter opens the details instead of picking the row up; Space still picks it up.
  const { onKeyDown: dragKey, ref: activatorRef, ...drag } = (handleProps ?? {}) as Record<string, unknown> & {
    onKeyDown?: (event: ReactKeyboardEvent) => void;
    ref?: (node: HTMLElement | null) => void;
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" && !isDragging) {
      event.preventDefault();
      setShowDetail(true);
      return;
    }
    dragKey?.(event);
  };
  return (
    <li ref={rowRef} style={rowStyle} data-row className={cn("relative", editing && "z-20")} aria-hidden={trip.leaving.has(item.id) || undefined}>
      {/* -ml-8 pl-8: room inside the fold for the grip that hangs in the margin. */}
      <div ref={foldRef} className="-ml-8 overflow-hidden pl-8">
        <div
          {...drag}
          ref={activatorRef}
          tabIndex={0}
          role="button"
          aria-roledescription="可點擊查看詳情、可拖拉的行程項目"
          aria-label={label}
          onKeyDown={onKeyDown}
          onClick={() => setShowDetail(true)}
          className={cn(
            ROW_GRID,
            "group/row relative cursor-pointer outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust)",
            detailed ? "py-4" : "py-3",
            isDragging && "opacity-30",
            editing && "bg-(--paper-2)",
          )}
        >
          {/* A hint only: the whole row drags. It sits in the margin, so the time column lines up with the day title above it. */}
          {handleProps && (
            <span aria-hidden className={cn("absolute top-1/2 -left-7 flex size-5 -translate-y-1/2 items-center justify-center text-(--ink-2) max-sm:-left-6 [&_svg]:size-4", REVEAL)}>
              <GripVertical />
            </span>
          )}
          <Cells
            item={item}
            detailed={detailed}
            actions={
              <span className={cn("flex", editing ? "opacity-100" : REVEAL)} onPointerDown={stop} onKeyDown={stop} onClick={stop}>
                <button
                  type="button"
                  aria-label={`請 AI 調整「${itemLabel(item)}」`}
                  title="請 AI 調整"
                  data-edit-trigger
                  className={cn(ON_PAPER_BTN, "size-7")}
                  onClick={() => trip.openEdit({ key, label })}
                >
                  <NorthStar />
                </button>
              </span>
            }
          />
        </div>
      </div>
      {editing && <FloatingComposer trip={trip} className="top-full right-0 mt-1" />}
      {showDetail && <DetailPlaceholder item={item} onClose={() => setShowDetail(false)} />}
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
  const { dragging } = useDragState();

  return (
    <article id={`v9-day-${day.day}`} aria-label={`第 ${day.day} 天：${day.theme}`} className="relative flex scroll-mt-6 rounded-2xl bg-(--paper) text-(--ink) shadow-[0_24px_40px_-28px_rgba(0,0,0,0.8)]">
      {/* Stub: the date the way it reads on a ticket, and the day's shape (open tickets only, so a closed one stays short). */}
      <div className="flex w-20 shrink-0 flex-col items-center gap-3 px-2 py-5 sm:w-24">
        <p className="flex flex-col items-center leading-tight">
          <span className={cn(TYPE.meta, "text-(--ink-2)")}>{Number(month)} 月</span>
          <span className={cn(TYPE.page, "leading-none")}>{Number(date)}</span>
          <span className={cn(TYPE.meta, "mt-1 text-(--ink-2)")}>{day.weekday}</span>
        </p>
        {open && (
          <svg viewBox="0 0 64 64" className="size-10" aria-hidden>
            {shape(color)}
          </svg>
        )}
      </div>
      {/* Perforation */}
      <span aria-hidden className="relative w-0 border-l-2 border-dashed border-(--paper-3)">
        <span className="absolute -top-3 -left-3 size-6 rounded-full bg-(--table)" />
        <span className="absolute -bottom-3 -left-3 size-6 rounded-full bg-(--table)" />
      </span>
      {/* Body */}
      <div className="relative min-w-0 flex-1 py-5 pr-4 pl-5 sm:pr-5 sm:pl-7">
        {/* The last two columns mirror the rows' price and action columns (sm:gap-x-4, 2rem), so the day total sits over the prices. */}
        <header className="grid grid-cols-[minmax(0,1fr)_auto_2rem] items-start gap-x-3 sm:gap-x-4">
          <div className="min-w-0 flex-1">
            <p className={cn(TYPE.meta, "text-(--ink-2)")}>第 {day.day} 天　{day.city}</p>
            <h2 className={cn(TYPE.day, "mt-0.5")}>
              {onToggle ? (
                <button
                  type="button"
                  onClick={onToggle}
                  aria-expanded={open}
                  className="group/fold inline-flex items-center gap-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust)"
                >
                  {day.theme}
                  <ChevronDown aria-hidden className={cn("size-4 text-(--ink-2) transition-transform group-hover/fold:text-(--ink)", !open && "-rotate-90")} />
                </button>
              ) : (
                day.theme
              )}
            </h2>
          </div>
          <span className={cn(TYPE.body, "pt-5 font-medium")}>{formatCost(trip.costOf(day.day))}</span>
          <div className="flex justify-end pt-3.5">
            <MoreMenu
              trigger={
                <button type="button" aria-label={`第 ${day.day} 天的更多動作`} className={ON_PAPER_BTN}>
                  <Ellipsis />
                </button>
              }
              contentClassName={MENU.content}
              itemClassName={MENU.item}
              dangerClassName={MENU.danger}
              items={[
                ...(onFocus ? [{ label: "只看這天", onSelect: onFocus }] : []),
                { label: "請 AI 調整這天", onSelect: () => trip.openEdit({ key, label: `第 ${day.day} 天：${day.theme}` }) },
                { label: "刪除這一天", danger: true, onSelect: () => trip.removeDay(day.day) },
              ]}
            />
          </div>
        </header>
        {trip.editing?.key === key && <FloatingComposer trip={trip} className="top-20 right-6" />}

        {/* Single-day summary: one quiet line of facts, separated by space rather than boxes or badges. */}
        {detailed && (
          <dl className={cn(TYPE.body, "mt-3 flex flex-wrap gap-x-6 gap-y-1 text-(--ink-2)")}>
            {[
              ["時段", daySpan(list) || "未安排"],
              ["景點", `${stops} 個`],
              ["用餐", `${meals} 餐`],
              ["住宿", day.lodging],
            ].map(([label, value]) => (
              <div key={label} className="flex gap-2">
                <dt>{label}</dt>
                <dd className="font-medium text-(--ink)">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {open ? (
          <>
            <DayList day={day.day} items={list} className={cn("border-t border-(--paper-3)", detailed ? "mt-5" : "mt-4")}>
              {list.map((item, index) => (
                <Fragment key={item.id}>
                  {index > 0 && <Leg text={legBetween(list[index - 1], item)} hidden={Boolean(dragging)} />}
                  <Row item={item} day={day} trip={trip} detailed={detailed} />
                </Fragment>
              ))}
            </DayList>
            {list.length === 0 && <p className={cn(TYPE.body, "mt-4 rounded-xl border border-dashed border-(--paper-3) p-5 text-(--ink-2)")}>這張票還空著。把其他天的行程拖進來，或從「⋯」請 AI 安排。</p>}
          </>
        ) : (
          <p className={cn(TYPE.body, "mt-2 truncate text-(--ink-2)")}>{list.length > 0 ? list.map((item) => item.name).join("　›　") : "還沒有安排"}</p>
        )}
      </div>
    </article>
  );
}

/** Lodging as a quiet group heading over the tickets that end at the same place (secondary, not the structure). */
function StayGroup({ lodging, nights, children }: { lodging: string; nights: number; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className={cn(TYPE.body, "px-1 text-(--on-table-2)")}>{nights > 0 ? `住 ${lodging}　${nights} 晚` : "最後一天，不過夜"}</h2>
      {children}
    </section>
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
        "group flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 transition-colors",
        active ? "bg-(--paper) text-(--ink)" : "bg-(--table-2) text-(--on-table-2) hover:text-(--on-table)",
        isOver && "ring-2 ring-(--paper)",
      )}
    >
      <svg viewBox="0 0 64 64" className="size-5" aria-hidden>
        {shape(active ? color : "currentColor")}
      </svg>
      <span className={TYPE.body}>
        第 {day.day} 天<span className="ml-1.5 text-(--ink-2) group-aria-[selected=false]:text-(--on-table-2)">{day.date}</span>
      </span>
    </button>
  );
}

/** Undo or move notice: keyed per message, so each one gets its own countdown. */
function DockMessage({ text, action, onAction, onDismiss }: { text: string; action: string; onAction: () => void; onDismiss: () => void }) {
  const handlers = useAutoDismiss(onDismiss);
  return (
    <span role="status" {...handlers} className="flex items-center gap-3">
      <span>{text}</span>
      <button type="button" onClick={onAction} className="-mr-2 rounded-full bg-(--ink) px-4 py-1.5 font-medium text-(--paper)">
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
          <DockMessage key={`undo-${undo.id}`} text={`已刪除「${undo.label}」`} action="復原" onAction={restore} onDismiss={dismiss} />
        ) : mode === "notice" && notice ? (
          <DockMessage
            key={`notice-${notice.id}`}
            text={notice.text}
            action="查看"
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
        <h2 className={cn(TYPE.body, "text-(--on-table-2)")}>預估花費（{TRIP.party}）</h2>
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className={cn(TYPE.meta, "flex items-center gap-1 rounded-full text-(--on-table-2) hover:text-(--on-table)")}>
          每天明細
          <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <p className={cn(TYPE.page, "mt-1 text-(--on-table)")}>{formatCost(trip.total)}</p>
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
        <dl className={cn(TYPE.body, "mt-4 flex flex-col gap-2 text-(--on-table)")}>
          {trip.days.map((day) => (
            <div key={day.day} className={cn("flex items-center gap-2.5", focusDay !== undefined && focusDay !== day.day && "opacity-50")}>
              <dt className="flex min-w-0 items-center gap-2.5">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: art(day.day).color }} />
                <span className="text-(--on-table-2)">{day.date}</span>
                <span className="truncate">{day.theme}</span>
              </dt>
              <dd className="ml-auto">{formatCost(trip.costOf(day.day))}</dd>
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
              {message.context && <p className={cn(TYPE.meta, "mb-1.5 text-(--on-table-2)")}>關於 {message.context}</p>}
              <p className={cn(TYPE.body, "inline-block rounded-2xl rounded-br-md bg-(--paper) px-4 py-2.5 text-left text-(--ink)")}>{message.text}</p>
            </div>
          ) : (
            <div key={message.id} className="mr-4 flex flex-col gap-3">
              <p className={cn(TYPE.body, "leading-relaxed")}>{message.text}</p>
              {message.replies && (
                <div className="flex flex-wrap gap-2">
                  {QUICK_REPLIES.map((reply) => (
                    <button key={reply} type="button" onClick={() => trip.send(reply)} className={cn(TYPE.body, "rounded-full px-3.5 py-1.5 ring-1 ring-(--table-3) hover:bg-(--table-3)")}>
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
          ["all", "全部天數"],
          ["day", "單日"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={view === value}
          onClick={() => onChange(value)}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm transition-colors",
            view === value ? "bg-(--paper) text-(--ink)" : "text-(--on-table-2) hover:text-(--on-table)",
          )}
        >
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
                <h1 className={TYPE.page}>{TRIP.title}</h1>
                <p className={cn(TYPE.body, "mt-1 text-(--on-table-2)")}>
                  {TRIP.range}　{TRIP.party}　{TRIP.length}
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
                  items={[{ label: "編輯偏好" }, { label: "輸出成 PDF" }, { label: "刪除行程", danger: true }]}
                />
              </div>
            </header>

            {view === "all" ? (
              <div className="flex flex-col gap-10">
                {stayGroups(trip.days).map((group) => (
                  <StayGroup key={group.days[0].day} lodging={group.lodging} nights={group.nights}>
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
                  </StayGroup>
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
                <div className={cn(TYPE.body, "flex items-center justify-between text-(--on-table-2)")}>
                  <button type="button" onClick={() => step(-1)} disabled={focusIndex === 0} className="flex items-center gap-1 rounded-full px-3 py-1.5 hover:bg-(--table-2) hover:text-(--on-table) disabled:invisible [&_svg]:size-4">
                    <ChevronLeft />
                    第 {trip.days[focusIndex - 1]?.day} 天
                  </button>
                  <span className={TYPE.meta}>鍵盤 ← → 切換</span>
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

export function TicketsMockup({ palette = OAK_PALETTE }: { palette?: TicketsPalette }) {
  const trip = useTrip();
  const area = useRef<HTMLElement>(null);
  return (
    <div style={{ ...palette, fontFamily: "var(--font-c-sans), sans-serif" } as CSSProperties} className={cn(sans.variable, "flex min-h-0 flex-1 flex-col bg-(--table) text-(--on-table) tabular-nums")}>
      <TripDnd trip={trip} area={area} renderOverlay={(item) => <Line item={item} />}>
        <Desk trip={trip} area={area} />
      </TripDnd>
    </div>
  );
}
