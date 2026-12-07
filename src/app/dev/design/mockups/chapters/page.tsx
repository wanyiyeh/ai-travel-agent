"use client";

import { Bricolage_Grotesque, Noto_Sans_TC } from "next/font/google";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { cn } from "@/lib/utils";

import { daySpan, formatCost, formatMinutes, itemLabel, MEAL_LABEL, QUICK_REPLIES, stayGroups, timeOfDay, TRIP, type Day, type Item } from "../_kit/data";
import { DayList, TripDnd, useDayDrop, useDeleteDock, useDragState, useTripItem } from "../_kit/dnd";
import { ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, GripVertical, Trash2 } from "../_kit/icons";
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
// Type (docs/design/preferences.md, 字型): Noto Sans TC only, five sizes (12 / 14 / 16 /
// 20 / 24) and three weights; the one exception is the light chapter
// numeral, the page's signature.
// Icons: only the chapter ⋯, the ledger toggle, send and the day stepper are
// always visible; row actions appear on hover or focus.
// Dark: the forest and river tones of the reference, low glare for planning.

const sans = Noto_Sans_TC({ weight: ["400", "500", "600"], preload: false, variable: "--font-c-sans" });
// The chapter numerals' own face: a display grotesk with soft, drawn figures,
// closer to the Studio Oxley shapes than Noto's plain light digits.
const numerals = Bricolage_Grotesque({ subsets: ["latin"], weight: ["400"], variable: "--font-c-numeral" });

const PALETTE = {
  "--bg": "#22211B",
  "--panel": "#2A2922",
  "--raised": "#35342B",
  "--line": "#423F34",
  "--ink": "#ECE5D4",
  "--muted": "#A29A86",
  "--danger": "#D27650",
  fontFamily: "var(--font-c-sans), sans-serif",
} as CSSProperties;

/** The type scale: five sizes, three weights. Nothing else sets a font size. */
const TYPE = {
  page: "text-2xl font-semibold tracking-tight",
  day: "text-xl font-semibold",
  item: "text-base font-medium",
  body: "text-sm",
  meta: "text-xs",
};
/** The signature: large chapter numerals in their own face, the one place outside the scale. */
const NUMERAL = "font-(family-name:--font-c-numeral) font-normal tracking-tight";

// Dark enough that 12–14px text on them passes WCAG AA (≥ 4.5).
const BANDS = ["#52634C", "#8E5236", "#465E67", "#716040", "#554354"];
const band = (day: number) => BANDS[(day - 1) % BANDS.length];

const BTN =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--muted) transition-colors hover:bg-(--raised) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ink) [&_svg]:size-4";
const ON_BAND_BTN = "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink)/80 transition-colors hover:bg-(--bg)/30 hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ink) [&_svg]:size-4";
const REVEAL = "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100";

const MENU: MenuStyle = {
  content: "min-w-48 rounded-xl bg-(--raised) p-1 text-(--ink) shadow-2xl ring-1 ring-(--line)",
  item: "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--line) data-disabled:opacity-40 data-[state=open]:bg-(--line)",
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

/** 早餐 / 午餐 / 晚餐 / 交通: its own column, so names start at the same x on every row. */
function kindLabel(item: Item) {
  if (item.kind === "transit") return "交通";
  if (item.kind === "meal" && item.mealType) return MEAL_LABEL[item.mealType];
  return undefined;
}

/**
 * One column grid shared by every row (and the drag overlay), so time, kind,
 * name, duration and price line up across rows. Phones fold duration and
 * price under the name.
 */
const ROW_GRID =
  "grid grid-cols-[3rem_minmax(0,1fr)_auto] items-baseline gap-x-3 sm:grid-cols-[3.5rem_2.5rem_minmax(0,1fr)_5.5rem_4.75rem_4.5rem] sm:gap-x-4";

function Cells({ item, detailed = false, actions }: { item: Item; detailed?: boolean; actions?: ReactNode }) {
  return (
    <>
      <span className={cn(TYPE.body, "text-(--muted)")}>{item.time}</span>
      <span className={cn(TYPE.meta, "hidden text-(--muted) sm:block")}>{kindLabel(item)}</span>
      <div className="min-w-0">
        <p className={cn(TYPE.item, "truncate")}>
          {kindLabel(item) && <span className={cn(TYPE.meta, "mr-2 font-normal text-(--muted) sm:hidden")}>{kindLabel(item)}</span>}
          {item.name}
        </p>
        <p className={cn(TYPE.meta, "mt-1 text-(--muted) sm:hidden")}>
          {formatMinutes(item.minutes)}　{formatCost(item.cost)}
        </p>
      </div>
      <span className={cn(TYPE.meta, "hidden text-right text-(--muted) sm:block")}>{formatMinutes(item.minutes)}</span>
      <span className={cn(TYPE.meta, "hidden text-right text-(--muted) sm:block")}>{formatCost(item.cost)}</span>
      <div className="row-span-2 flex justify-end self-start">{actions}</div>
      {/* Single-day detail: a second row under the name that spans the name, duration and price columns. */}
      {detailed && (item.note || item.area || item.rating) && (
        <div className="col-start-2 sm:col-start-3 sm:col-end-6">
          {item.note && <p className={cn(TYPE.body, "mt-1.5 max-w-prose leading-relaxed text-(--muted)")}>{item.note}</p>}
          {(item.area || item.rating) && (
            <p className={cn(TYPE.meta, "mt-1 text-(--muted)")}>{[item.area, item.rating && `評分 ${item.rating.toFixed(1)}`].filter(Boolean).join("　")}</p>
          )}
        </div>
      )}
    </>
  );
}

/** The drag overlay: the same cells, lifted. */
function Line({ item }: { item: Item }) {
  return (
    <div className={cn(ROW_GRID, "w-[40rem] max-w-[85vw] rounded-xl bg-(--raised) px-4 py-3 text-(--ink) shadow-2xl ring-1 ring-(--line)")}>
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
        className="flex items-end gap-2 rounded-2xl bg-(--ink) p-3 text-(--bg) shadow-2xl"
        fieldClassName="text-sm placeholder:text-(--bg)/55"
        buttonClassName="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--bg) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
        button={<ArrowUp />}
      />
      <p className="mt-1.5 px-2 text-xs text-(--muted)">送出後會出現在右邊的對話裡　Esc 取消</p>
    </div>
  );
}

/** Quiet text action, instead of a generic AI icon. */
const ASK_BTN =
  "rounded-full px-2.5 py-1 text-xs text-(--muted) transition-colors hover:bg-(--raised) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ink)";

function Row({ item, day, trip, detailed, newPart }: { item: Item; day: Day; trip: Trip; detailed: boolean; newPart: boolean }) {
  const { rowRef, rowStyle, foldRef, handleProps, isDragging } = useTripItem(item, { gap: 0 });
  const key = `item-${item.id}`;
  const editing = trip.editing?.key === key;
  return (
    <li ref={rowRef} style={rowStyle} className={cn("group/list relative", editing && "z-20")} aria-hidden={trip.leaving.has(item.id) || undefined}>
      {/* -ml-8 pl-8: room inside the fold for the grip that hangs in the margin. A new part of the day (morning → afternoon) gets more space above, not a label. */}
      <div ref={foldRef} className={cn("-ml-8 overflow-hidden pl-8", newPart && "pt-5")}>
        <div
          className={cn(
            ROW_GRID,
            "group/row relative border-b border-(--line) group-last/list:border-b-0",
            detailed ? "py-4" : "py-3",
            isDragging && "opacity-30",
            editing && "bg-(--panel)",
          )}
        >
          {handleProps && (
            <span {...handleProps} className={cn(BTN, "absolute top-3 -left-8 size-7 cursor-grab active:cursor-grabbing", REVEAL)}>
              <GripVertical />
            </span>
          )}
          <Cells
            item={item}
            detailed={detailed}
            actions={
              <div className={cn("flex items-center", editing ? "opacity-100" : REVEAL)}>
                <button type="button" aria-label={`請 AI 調整「${itemLabel(item)}」`} data-edit-trigger className={ASK_BTN} onClick={() => trip.openEdit({ key, label: `第 ${day.day} 天・${itemLabel(item)}` })}>
                  問 AI
                </button>
                <ItemMenu
                  trigger={
                    <button type="button" aria-label={`「${itemLabel(item)}」的更多動作`} className={cn(BTN, "size-7")}>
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
            }
          />
        </div>
      </div>
      {editing && <FloatingComposer trip={trip} className="top-full right-0 mt-1" />}
    </li>
  );
}

function Chapter({ day, trip, onFocus, detailed = false }: { day: Day; trip: Trip; onFocus?: () => void; detailed?: boolean }) {
  const list = trip.items[day.day] ?? [];
  const key = `day-${day.day}`;
  const facts: [string, string][] = [
    ["時段", daySpan(list) || "未安排"],
    ["景點", `${list.filter((item) => item.kind === "stop").length} 個`],
    ["用餐", `${list.filter((item) => item.kind === "meal").length} 餐`],
    ["住宿", day.lodging === "當天返程" ? "不過夜" : day.lodging],
  ];
  return (
    <section id={`v10-day-${day.day}`} aria-label={`第 ${day.day} 天：${day.theme}`} className="relative scroll-mt-4">
      <header style={{ background: band(day.day) }} className={cn("relative overflow-hidden rounded-2xl px-6 text-(--ink)", detailed ? "py-6" : "py-5")}>
        <Pattern tall={detailed} />
        {/* gap-4 and a 4.5rem action cluster mirror the rows' last two columns, so the day total sits over the price column. */}
        <div className="relative flex items-end gap-4">
          {/* w-28 + gap-4 = the rows' time and kind columns with their gaps, so the day title starts where item names start. */}
          <span className={cn(NUMERAL, "w-14 shrink-0 leading-[0.8] sm:w-28", detailed ? "text-6xl" : "text-5xl")} aria-hidden>
            {day.day}
          </span>
          <div className="min-w-0 flex-1">
            <p className={TYPE.meta}>
              {day.date}　{day.weekday}　{day.city}
            </p>
            <h2 className={cn(TYPE.day, "mt-1")}>{day.theme}</h2>
          </div>
          <span className={cn(TYPE.body, "pb-0.5 font-medium")}>{formatCost(trip.costOf(day.day))}</span>
          <div className="-mb-1.5 flex w-18 shrink-0 justify-end">
            <MoreMenu
              trigger={
                <button type="button" aria-label={`第 ${day.day} 天的更多動作`} className={ON_BAND_BTN}>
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
        </div>
      </header>
      {trip.editing?.key === key && <FloatingComposer trip={trip} className="top-24 right-4" />}
      {/* Single-day facts: one quiet line under the band, separated by space rather than boxes or badges. */}
      {detailed && (
        <dl className={cn(TYPE.body, "mt-4 flex flex-wrap gap-x-6 gap-y-1 px-6 text-(--muted)")}>
          {facts.map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <dt>{label}</dt>
              <dd className="font-medium text-(--ink)">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <DayList day={day.day} items={list} className={cn("px-6", detailed ? "mt-3" : "mt-1")}>
        {list.map((item, index) => (
          <Row key={item.id} item={item} day={day} trip={trip} detailed={detailed} newPart={index > 0 && timeOfDay(list[index - 1].time) !== timeOfDay(item.time)} />
        ))}
      </DayList>
      {list.length === 0 && <p className={cn(TYPE.body, "px-6 py-6 text-(--muted)")}>這一章還空著。把其他天的行程拖進來，或從「⋯」請 AI 安排。</p>}
    </section>
  );
}

/** Contents entry: the current one gets a filled background, like a selected nav item, with the day's color as a small dot. */
function ContentsEntry({ day, trip, active, onSelect }: { day: Day; trip: Trip; active: boolean; onSelect: () => void }) {
  const { setNodeRef, isOver } = useDayDrop(day.day);
  return (
    <li ref={setNodeRef}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cn(
          "grid w-full grid-cols-[1.5rem_1fr] items-baseline gap-x-2 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-(--ink)",
          active ? "bg-(--raised) text-(--ink)" : "text-(--muted) hover:bg-(--panel) hover:text-(--ink)",
          isOver && "bg-(--raised) text-(--ink) ring-1 ring-(--muted)",
        )}
      >
        <span className={cn(TYPE.body, "font-medium")}>{day.day}</span>
        <span className="min-w-0">
          <span className={cn(TYPE.body, "flex items-center gap-2 font-medium")}>
            <span className="truncate">{day.theme}</span>
            {active && <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: band(day.day) }} />}
          </span>
          {/* On the filled current item, the muted gray drops under AA: use a softened ink instead. */}
          <span className={cn(TYPE.meta, active ? "text-(--ink)/80" : "text-(--muted)")}>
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
          <h1 className={TYPE.page}>{TRIP.title}</h1>
          <p className={cn(TYPE.body, "mt-1 text-(--muted)")}>
            {TRIP.range}　{TRIP.party}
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
          items={[{ label: "編輯偏好" }, { label: "輸出成 PDF" }, { label: "刪除行程", danger: true }]}
        />
      </div>
      <div role="radiogroup" aria-label="瀏覽方式" className="mx-3 grid grid-cols-2 rounded-xl bg-(--panel) p-1">
        {(
          [
            ["all", "全部"],
            ["day", "單日"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={view === value}
            onClick={() => onView(value)}
            className={cn(TYPE.body, "rounded-lg py-1.5 transition-colors", view === value ? "bg-(--raised) text-(--ink)" : "text-(--muted) hover:text-(--ink)")}
          >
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
            <p className={cn(TYPE.meta, "mb-1 flex gap-2 px-3 text-(--muted)")}>
              <span className="truncate">{group.nights > 0 ? `住 ${group.lodging}` : "最後一天，不過夜"}</span>
              {group.nights > 0 && <span className="ml-auto shrink-0">{group.nights} 晚</span>}
            </p>
            <ol className="flex flex-col gap-0.5">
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
        <p className={cn(TYPE.body, "text-(--muted)")}>預估花費（{TRIP.party}）</p>
        <p className={cn(TYPE.page, "mt-1")}>{formatCost(trip.total)}</p>
        {current && (
          <p className={cn(TYPE.body, "mt-3 flex items-center gap-2")}>
            <span className="size-2.5 rounded-full" style={{ background: band(current.day) }} />
            第 {current.day} 天
            <span className="ml-auto text-(--muted)">{formatCost(trip.costOf(current.day))}</span>
          </p>
        )}
        <button type="button" onClick={() => setLedger((value) => !value)} aria-expanded={ledger} className={cn(TYPE.meta, "mt-3 flex items-center gap-1 text-(--muted) hover:text-(--ink)")}>
          {ledger ? "收起每天明細" : "看每天明細"}
          <ChevronDown className={cn("size-3.5 transition-transform", ledger && "rotate-180")} />
        </button>
        {ledger && (
          <dl className={cn(TYPE.meta, "mt-3 flex flex-col gap-2")}>
            {trip.days.map((day) => (
              <div key={day.day} className="grid grid-cols-[3.25rem_1fr_5.5rem] items-center gap-2.5">
                <dt className={cn(day.day === active ? "text-(--ink)" : "text-(--muted)")}>第 {day.day} 天</dt>
                <span className="h-1.5 overflow-hidden rounded-full bg-(--raised)">
                  <span className="block h-full rounded-full" style={{ width: `${(trip.costOf(day.day) / max) * 100}%`, background: band(day.day) }} />
                </span>
                <dd className="text-right text-(--muted)">{formatCost(trip.costOf(day.day))}</dd>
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
              {message.context && <p className={cn(TYPE.meta, "mb-1.5 text-(--muted)")}>關於 {message.context}</p>}
              <p className={cn(TYPE.body, "inline-block rounded-2xl rounded-br-md bg-(--raised) px-4 py-2.5 text-left")}>{message.text}</p>
            </div>
          ) : (
            <div key={message.id} className="mr-4 flex flex-col gap-3">
              <p className={cn(TYPE.body, "leading-relaxed")}>{message.text}</p>
              {message.replies && (
                <div className="flex flex-wrap gap-2">
                  {QUICK_REPLIES.map((reply) => (
                    <button key={reply} type="button" onClick={() => trip.send(reply)} className={cn(TYPE.body, "rounded-full px-3.5 py-1.5 ring-1 ring-(--line) hover:bg-(--raised)")}>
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

function DockMessage({ text, action, onAction, onDismiss }: { text: string; action: string; onAction: () => void; onDismiss: () => void }) {
  const handlers = useAutoDismiss(onDismiss);
  return (
    <span role="status" {...handlers} className="flex items-center gap-3">
      <span>{text}</span>
      <button type="button" onClick={onAction} className="-mr-2 rounded-full bg-(--bg) px-4 py-1.5 font-medium text-(--ink)">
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
                          <span className={cn(TYPE.meta, "block text-(--muted)")}>第 {day.day} 天</span>
                          <span className={cn(TYPE.body, "block truncate font-medium")}>{day.theme}</span>
                        </span>
                      </button>
                    ) : (
                      <span key={index} />
                    ),
                  )}
                </div>
                <p className={cn(TYPE.meta, "text-center text-(--muted)")}>鍵盤 ← → 也可以切換</p>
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
    <div style={PALETTE} className={cn(sans.variable, numerals.variable, "flex min-h-0 flex-1 flex-col bg-(--bg) text-(--ink) tabular-nums")}>
      <TripDnd trip={trip} area={area} renderOverlay={(item) => <Line item={item} />}>
        <Book trip={trip} area={area} />
      </TripDnd>
    </div>
  );
}
