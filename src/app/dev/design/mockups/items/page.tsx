"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Noto_Sans_TC } from "next/font/google";
import { Fragment, useEffect, useId, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode, type SyntheticEvent } from "react";

import { cn } from "@/lib/utils";

import { NorthStar } from "../_kit/icons";
import { MoreMenu } from "../_kit/ui";
import { DAY, endTime, ENTRIES, formatCost, formatMinutes, KIND_LABEL, LEGS, MODE_LABEL, retime, toneOf, type Entry, type Leg } from "./data";
import { AskGlyph, GripGlyph, InfoGlyph, KindGlyph, ModeGlyph, MoreGlyph } from "./glyphs";

// Item-layout comparison: only the rows of one day, six ways. Every variant
// has the same behaviour so only the layout differs:
// - the whole row drags (a grip appears on hover as a hint, not as the only handle);
// - 問 AI, info (a mock: clicking does nothing yet) and ⋯ appear on hover or focus;
// - the way from one item to the next (walk, metro, taxi) sits between them,
//   hidden while dragging and recalculated after the drop;
// - kinds are told apart by glyph and one of three tones (sights, meals, rides).
// Type: Noto Sans TC only, 12 / 14 / 16 (+ 24 for the page title), weights 400 / 500 / 600.

const sans = Noto_Sans_TC({ weight: ["400", "500", "600"], preload: false, variable: "--font-i-sans" });

type PaletteName = "paper" | "forest";

/** 票券紙色 = the tickets mock-up's paper on oak; 森林深色 = a dark green-black (from the retired chapters mock-up). */
const PALETTES: Record<PaletteName, { label: string; vars: Record<string, string> }> = {
  paper: {
    label: "票券紙色",
    vars: {
      "--page": "#2A1912",
      "--on-page": "#EFE4D2",
      "--on-page-2": "#B7A38B",
      "--surface": "#F2EBDD",
      "--raised": "#E9E0CE",
      "--hover": "#E2D7C3",
      "--line": "#D9CDB6",
      "--ink": "#2A1A12",
      "--muted": "#6F5E4C",
      "--danger": "#9C4322",
      "--k-stop": "#4F5B36",
      "--k-meal": "#8A5418",
      "--k-transit": "#3D5D67",
    },
  },
  forest: {
    label: "森林深色",
    vars: {
      "--page": "#1C1B16",
      "--on-page": "#ECE5D4",
      "--on-page-2": "#A29A86",
      "--surface": "#2A2922",
      "--raised": "#33322A",
      "--hover": "#3D3B32",
      "--line": "#45423A",
      "--ink": "#ECE5D4",
      "--muted": "#A29A86",
      "--danger": "#D27650",
      "--k-stop": "#A9B78F",
      "--k-meal": "#D6A464",
      "--k-transit": "#8DB0BA",
    },
  },
};

const TYPE = {
  item: "text-base font-medium",
  body: "text-sm",
  meta: "text-xs",
};

/** The tone of an item's kind, for `color` or as a tint. */
const tone = (entry: Entry) => `var(--k-${toneOf(entry.kind)})`;
const tint = (entry: Entry, amount = 14) => `color-mix(in oklab, ${tone(entry)} ${amount}%, var(--surface))`;

/** Hidden until the row is hovered or focused; always shown on touch screens. */
const REVEAL =
  "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100";

const ICON_BTN =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-(--muted) transition-colors hover:bg-(--hover) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ink) active:bg-(--line) [&_svg]:size-4";

const MENU = {
  content: "min-w-40 rounded-xl bg-(--surface) p-1 text-(--ink) shadow-2xl ring-1 ring-(--line)",
  item: "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--hover)",
  danger: "text-(--danger)",
};

const stop = (event: SyntheticEvent) => event.stopPropagation();

function IconButton({ label, className, ...props }: ComponentProps<"button"> & { label: string }) {
  return <button type="button" aria-label={label} title={label} className={cn(ICON_BTN, className)} {...props} />;
}

/**
 * 問 AI, info, ⋯. Presses here never start a drag. `floating`: laid over the
 * right end of the row (over the price) on a surface-colored backing, so the
 * hidden buttons take no column width and names aren't cut short.
 */
function Actions({ entry, onRemove, className, floating = false }: { entry: Entry; onRemove: () => void; className?: string; floating?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center",
        floating && "absolute top-1/2 right-0 z-10 -translate-y-1/2 bg-(--surface) pl-1 shadow-[-16px_0_12px_-4px_var(--surface)]",
        REVEAL,
        className,
      )}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <IconButton label={`請 AI 調整「${entry.name}」`}>
        <AskGlyph />
      </IconButton>
      <IconButton label={`「${entry.name}」的詳細資訊`}>
        <InfoGlyph />
      </IconButton>
      <MoreMenu
        trigger={
          <IconButton label={`「${entry.name}」的更多動作`}>
            <MoreGlyph />
          </IconButton>
        }
        contentClassName={MENU.content}
        itemClassName={MENU.item}
        dangerClassName={MENU.danger}
        items={[{ label: "移到另一天" }, { label: "刪除", danger: true, onSelect: onRemove }]}
      />
    </div>
  );
}

/** The hover-only grip, hanging in the left margin. */
function Grip({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("absolute -left-6 flex size-5 items-center justify-center text-(--muted) [&_svg]:size-4", REVEAL, className)}>
      <GripGlyph />
    </span>
  );
}

/** 「地鐵 18 分」 with its glyph. */
function LegText({ leg, className }: { leg: Leg; className?: string }) {
  return (
    <span className={cn(TYPE.meta, "inline-flex items-center gap-1.5 text-(--muted) [&_svg]:size-3.5", className)}>
      <ModeGlyph mode={leg.mode} />
      {MODE_LABEL[leg.mode]} {leg.minutes} 分
    </span>
  );
}

interface RowState {
  index: number;
  last: boolean;
  overlay: boolean;
  remove: () => void;
}

// ─── Sortable day ────────────────────────────────────────────────────────────

function SortableRow({
  id,
  label,
  className,
  onOpen,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  /** Click or Enter opens the item; a drag (pointer moved ≥ 4px, or Space) moves it instead. */
  onOpen?: () => void;
  children: (dragging: boolean) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onKeyDown={(event) => {
        listeners?.onKeyDown?.(event);
        if (onOpen && event.key === "Enter" && !isDragging && !event.defaultPrevented) onOpen();
      }}
      onClick={onOpen && !isDragging ? onOpen : undefined}
      role="listitem"
      aria-roledescription={onOpen ? "可點擊查看詳情、可拖拉的行程項目" : "可拖拉的行程項目"}
      aria-label={label}
      className={cn(
        "group/row relative touch-manipulation outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ink)",
        onOpen ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
        className,
      )}
    >
      {children(isDragging)}
    </div>
  );
}

/**
 * One day's items, sortable by dragging the whole row. Legs sit between the
 * rows as their own static elements: they fade out during a drag and are
 * recalculated for the new order after the drop.
 */
function SortableDay({
  render,
  renderLeg,
  overlayClassName,
  rowClassName,
  onOpen,
}: {
  /** Makes each row open its details on click or Enter. */
  onOpen?: (entry: Entry) => void;
  render: (entry: Entry, state: RowState) => ReactNode;
  /** `index` is the item the leg leads to; `list` is the day as laid out now. */
  renderLeg?: (leg: Leg, index: number, list: Entry[]) => ReactNode;
  /** The lifted copy under the pointer. */
  overlayClassName?: string;
  rowClassName?: string;
}) {
  const [order, setOrder] = useState(ENTRIES);
  const [active, setActive] = useState<string>();
  const list = retime(order);
  // When Enter opens a row, only Space picks it up and puts it down.
  const keyboardCodes = onOpen ? { start: ["Space"], cancel: ["Escape"], end: ["Space"] } : undefined;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes }),
  );
  // The pointer-up that ends a drag also fires a click on the row: ignore clicks right after a drag.
  const [justDropped, setJustDropped] = useState(false);
  const settle = () => {
    setJustDropped(true);
    setTimeout(() => setJustDropped(false), 250);
  };
  const open = onOpen && !justDropped ? onOpen : undefined;
  const remove = (id: string) => setOrder((all) => all.filter((entry) => entry.id !== id));
  const dragged = list.find((entry) => entry.id === active);

  const onDragEnd = ({ active: from, over }: DragEndEvent) => {
    setActive(undefined);
    settle();
    if (!over || from.id === over.id) return;
    setOrder((all) => arrayMove(all, all.findIndex((entry) => entry.id === from.id), all.findIndex((entry) => entry.id === over.id)));
  };

  return (
    <DndContext
      id={useId()}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active: from }: DragStartEvent) => setActive(String(from.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActive(undefined);
        settle();
      }}
      accessibility={{ screenReaderInstructions: { draggable: "按空白鍵拿起，方向鍵移動，再按空白鍵放下；Esc 取消。" } }}
    >
      <SortableContext items={list.map((entry) => entry.id)} strategy={verticalListSortingStrategy}>
        <div role="list">
          {list.map((entry, index) => (
            <Fragment key={entry.id}>
              {index > 0 && renderLeg && LEGS[index - 1] && (
                <div className={cn("transition-opacity duration-150", active && "opacity-0")}>{renderLeg(LEGS[index - 1], index, list)}</div>
              )}
              <SortableRow
                id={entry.id}
                label={`${entry.time} ${KIND_LABEL[entry.kind]}・${entry.name}`}
                className={rowClassName}
                onOpen={open && (() => open(entry))}
              >
                {(dragging) => (
                  <div className={cn(dragging && "opacity-30")}>
                    {render(entry, { index, last: index === list.length - 1, overlay: false, remove: () => remove(entry.id) })}
                  </div>
                )}
              </SortableRow>
            </Fragment>
          ))}
        </div>
      </SortableContext>
      <DragOverlay dropAnimation={{ duration: 200 }}>
        {dragged && (
          <div className={cn("cursor-grabbing rounded-xl bg-(--surface) text-(--ink) shadow-2xl ring-1 ring-(--line)", overlayClassName)}>
            {render(dragged, { index: -1, last: true, overlay: true, remove: () => {} })}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

// ─── G. 集大成 ───────────────────────────────────────────────────────────────
// The fixed columns of the current mock-ups (time, name, duration, price),
// kind and rating as a quiet second line under the name. The whole row opens
// the item's details (form not decided yet: a placeholder dialog) and drags.
// Between two items a plain rule; hovering it, or the item above it, shows how
// you get from one to the next, like shadcn's labelled separator. No ⋯: deleting is a drag to the
// trash, so the row only carries 問 AI.

const GRID_G =
  "grid grid-cols-[3rem_minmax(0,1fr)_2rem] items-center gap-x-4 sm:grid-cols-[3rem_minmax(0,1fr)_5.5rem_4.75rem_2rem]";

/** Stand-in for the details view until its form is decided. Esc, the backdrop or 關閉 close it. */
function DetailPlaceholder({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-(--page)/70 p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal
        aria-label={`${entry.name}的詳情`}
        className="w-full max-w-sm rounded-2xl bg-(--surface) p-6 text-(--ink) shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <p className={cn(TYPE.meta, "text-(--muted)")}>
          {entry.time}–{endTime(entry)}　{KIND_LABEL[entry.kind]}
        </p>
        <h3 className={cn(TYPE.item, "mt-1")}>{entry.name}</h3>
        <p className={cn(TYPE.body, "mt-3 leading-relaxed text-(--muted)")}>詳情視窗的形式還沒決定，這裡先佔位：點整個項目（或聚焦後按 Enter）就會打開。</p>
        <div className="mt-5 flex justify-end">
          <button
            ref={close}
            type="button"
            onClick={onClose}
            className={cn(TYPE.body, "rounded-full px-4 py-1.5 font-medium transition-colors hover:bg-(--hover) focus-visible:outline-2 focus-visible:outline-(--ink)")}
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}

function VariantG() {
  const [detail, setDetail] = useState<Entry>();
  return (
    <>
      <SortableDay
        overlayClassName="px-3"
        onOpen={setDetail}
        render={(entry, state) => (
          <div className={cn(GRID_G, "py-3")}>
            {!state.overlay && <Grip className="top-1/2 -translate-y-1/2" />}
            <span className={cn(TYPE.body, "text-(--muted)")}>{entry.time}</span>
            <div className="min-w-0">
              <p className={cn(TYPE.item, "truncate")}>{entry.name}</p>
              <p className={cn(TYPE.meta, "mt-0.5 text-(--muted)")}>
                <span style={{ color: tone(entry) }} className="font-medium">
                  {KIND_LABEL[entry.kind]}
                </span>
                {entry.rating !== undefined && `・評分 ${entry.rating.toFixed(1)}`}
                <span className="sm:hidden">
                  ・{formatMinutes(entry.minutes)}・{formatCost(entry.cost)}
                </span>
              </p>
            </div>
            <span className={cn(TYPE.meta, "hidden text-right text-(--muted) sm:block")}>{formatMinutes(entry.minutes)}</span>
            <span className={cn(TYPE.meta, "hidden text-right text-(--muted) sm:block")}>{formatCost(entry.cost)}</span>
            <span className={cn("flex justify-end", REVEAL)} onPointerDown={stop} onKeyDown={stop} onClick={stop}>
              <IconButton label={`請 AI 調整「${entry.name}」`}>
                <NorthStar />
              </IconButton>
            </span>
          </div>
        )}
        renderLeg={(leg) => (
          // A 16px-tall hover target around the 1px rule; the label floats over the rule, so showing it moves nothing.
          // It also shows while the item above is hovered: that row is the leg wrapper's previous sibling (see SortableDay).
          <div className="group/leg relative flex h-4 items-center" role="separator" aria-label={`${MODE_LABEL[leg.mode]} ${leg.minutes} 分`}>
            <span className="h-px flex-1 bg-(--line)" />
            <span
              aria-hidden
              className={cn(
                TYPE.meta,
                "absolute left-1/2 -translate-x-1/2 bg-(--surface) px-2 text-(--muted) opacity-0 transition-opacity group-hover/leg:opacity-100 pointer-coarse:opacity-100 [[role=listitem]:hover+div_&]:opacity-100",
              )}
            >
              {MODE_LABEL[leg.mode]} {leg.minutes} 分
            </span>
          </div>
        )}
      />
      {detail && <DetailPlaceholder entry={detail} onClose={() => setDetail(undefined)} />}
    </>
  );
}

// ─── A. 圖示欄 ───────────────────────────────────────────────────────────────
// Current grid, but the 類別 text column becomes a glyph column; the glyph
// column doubles as a quiet line that carries the legs. No row rules.

const GRID_A = "grid grid-cols-[3rem_1rem_minmax(0,1fr)] items-center gap-x-3 sm:grid-cols-[3rem_1rem_minmax(0,1fr)_5rem_4.75rem] sm:gap-x-4";

function VariantA() {
  return (
    <SortableDay
      overlayClassName="px-3"
      render={(entry, state) => (
        <div className={cn(GRID_A, "py-2.5")}>
          {!state.overlay && <Grip className="top-3" />}
          <span className={cn(TYPE.body, "text-(--muted)")}>{entry.time}</span>
          <span style={{ color: tone(entry) }} className="flex [&_svg]:size-4" title={KIND_LABEL[entry.kind]}>
            <KindGlyph kind={entry.kind} />
          </span>
          <p className={cn(TYPE.item, "truncate")}>
            <span className="sr-only">{KIND_LABEL[entry.kind]}：</span>
            {entry.name}
          </p>
          <span className={cn(TYPE.meta, "hidden text-right text-(--muted) sm:block")}>{formatMinutes(entry.minutes)}</span>
          <span className={cn(TYPE.meta, "hidden text-right text-(--muted) sm:block")}>{formatCost(entry.cost)}</span>
          <Actions entry={entry} onRemove={state.remove} floating />
        </div>
      )}
      renderLeg={(leg) => (
        <div className={cn(GRID_A, "h-7")}>
          <span />
          <span className={cn("mx-auto h-full border-l-[1.5px] border-(--line)", leg.mode === "walk" && "border-dotted")} />
          <LegText leg={leg} />
        </div>
      )}
    />
  );
}

// ─── B. 類別進副行 ───────────────────────────────────────────────────────────
// Kind becomes a small toned word under the name (with the duration), so no
// column is spent on it. The rule between rows carries the leg.

const GRID_B = "grid grid-cols-[3rem_minmax(0,1fr)] items-baseline gap-x-4 sm:grid-cols-[3rem_minmax(0,1fr)_4.75rem]";

function VariantB() {
  return (
    <SortableDay
      overlayClassName="px-3"
      render={(entry, state) => (
        <div className={cn(GRID_B, "py-3")}>
          {!state.overlay && <Grip className="top-3.5" />}
          <span className={cn(TYPE.body, "text-(--muted)")}>{entry.time}</span>
          <div className="min-w-0">
            <p className={cn(TYPE.item, "truncate")}>{entry.name}</p>
            <p className={cn(TYPE.meta, "mt-1 flex items-center gap-1.5 text-(--muted)")}>
              <span style={{ background: tone(entry) }} className="size-1.5 rounded-full" aria-hidden />
              <span>
                <span style={{ color: tone(entry) }} className="font-medium">
                  {KIND_LABEL[entry.kind]}
                </span>
                ・{formatMinutes(entry.minutes)}
                <span className="sm:hidden">・{formatCost(entry.cost)}</span>
              </span>
            </p>
          </div>
          <span className={cn(TYPE.meta, "hidden text-right text-(--muted) sm:block")}>{formatCost(entry.cost)}</span>
          <Actions entry={entry} onRemove={state.remove} floating />
        </div>
      )}
      renderLeg={(leg) => (
        <div className="flex items-center gap-3 pl-16">
          <LegText leg={leg} className="shrink-0" />
          <span className="h-px flex-1 bg-(--line)" />
        </div>
      )}
    />
  );
}

// ─── C. 圖示節點（附圖 1）────────────────────────────────────────────────────
// A vertical line of round, tinted nodes holding the kind glyph; the line
// between nodes is the leg: dotted on foot, solid on a ride.

const GRID_C = "grid grid-cols-[2rem_3rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[2rem_3rem_minmax(0,1fr)_4.75rem]";

function VariantC() {
  return (
    <SortableDay
      overlayClassName="px-3"
      render={(entry, state) => (
        <div className={cn(GRID_C, "items-center py-1")}>
          {!state.overlay && <Grip className="top-1/2 -translate-y-1/2" />}
          <span style={{ background: tint(entry, 18), color: tone(entry) }} className="row-span-2 flex size-8 items-center justify-center rounded-full [&_svg]:size-4" title={KIND_LABEL[entry.kind]}>
            <KindGlyph kind={entry.kind} />
          </span>
          <span className={cn(TYPE.body, "self-end text-(--muted)")}>{entry.time}</span>
          <p className={cn(TYPE.item, "self-end truncate")}>
            <span className="sr-only">{KIND_LABEL[entry.kind]}：</span>
            {entry.name}
          </p>
          <span className={cn(TYPE.meta, "hidden self-end pb-0.5 text-right text-(--muted) sm:block")}>{formatCost(entry.cost)}</span>
          <Actions entry={entry} onRemove={state.remove} floating />
          <p className={cn(TYPE.meta, "col-start-3 text-(--muted)")}>
            {KIND_LABEL[entry.kind]}・{formatMinutes(entry.minutes)}
            <span className="sm:hidden">・{formatCost(entry.cost)}</span>
          </p>
        </div>
      )}
      renderLeg={(leg) => (
        <div className={cn(GRID_C, "h-9 items-center")}>
          <span className={cn("mx-auto h-full border-l-[1.5px] border-(--muted)/45", leg.mode === "walk" && "border-dotted")} />
          <LegText leg={leg} className="col-span-2" />
        </div>
      )}
    />
  );
}

// ─── D. 時間在線左（附圖 2、3）───────────────────────────────────────────────
// Time right-aligned left of a thin continuous line; small toned dots on the
// line; the leg sits in the time column, the line between dots shows its kind.

const GRID_D = "grid grid-cols-[3.25rem_0.75rem_minmax(0,1fr)] gap-x-4";

function DLine({ from = "0", to = "0", dotted = false }: { from?: string; to?: string; dotted?: boolean }) {
  return <span style={{ top: from, bottom: to }} className={cn("absolute left-1/2 -translate-x-1/2 border-l-[1.5px] border-(--muted)/40", dotted && "border-dotted")} />;
}

function VariantD() {
  return (
    <SortableDay
      overlayClassName="px-3"
      render={(entry, state) => (
        <div className={cn(GRID_D, "items-start")}>
          {!state.overlay && <Grip className="top-3" />}
          <span className={cn(TYPE.body, "pt-3 text-right text-(--muted)")}>{entry.time}</span>
          <span className="relative self-stretch">
            {!state.overlay && state.index > 0 && <DLine to="calc(100% - 1.15rem)" />}
            {!state.overlay && !state.last && <DLine from="1.15rem" />}
            <span style={{ background: tone(entry) }} className="absolute top-4.5 left-1/2 size-2.5 -translate-x-1/2 rounded-full ring-4 ring-(--surface)" />
          </span>
          <div className="min-w-0 py-2.5">
            <p className={cn(TYPE.item, "truncate")}>{entry.name}</p>
            <p className={cn(TYPE.meta, "mt-1 text-(--muted)")}>
              <span style={{ color: tone(entry) }} className="font-medium">
                {KIND_LABEL[entry.kind]}
              </span>
              ・{formatMinutes(entry.minutes)}・{formatCost(entry.cost)}
            </p>
          </div>
          <Actions entry={entry} onRemove={state.remove} floating />
        </div>
      )}
      renderLeg={(leg) => (
        <div className={cn(GRID_D, "h-8 items-center")}>
          <span className={cn(TYPE.meta, "flex items-center justify-end gap-1 text-(--muted) [&_svg]:size-3.5")} title={MODE_LABEL[leg.mode]}>
            <ModeGlyph mode={leg.mode} />
            {leg.minutes} 分
          </span>
          <span className="relative h-full">
            <DLine dotted={leg.mode === "walk"} />
          </span>
          <span className="sr-only">
            {MODE_LABEL[leg.mode]} {leg.minutes} 分
          </span>
        </div>
      )}
    />
  );
}

// ─── E. 小卡串連 ─────────────────────────────────────────────────────────────
// Each item is a soft card with a tinted kind tile; the leg is a short
// connector under the tile, so cards read as stations on a route.

function VariantE() {
  return (
    <SortableDay
      render={(entry, state) => (
        <div className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors", state.overlay ? "bg-(--raised)" : "bg-(--raised) group-hover/row:bg-(--hover)")}>
          <span style={{ background: tint(entry, 20), color: tone(entry) }} className="flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4" title={KIND_LABEL[entry.kind]}>
            <KindGlyph kind={entry.kind} />
          </span>
          <div className="min-w-0 flex-1">
            <p className={cn(TYPE.item, "truncate")}>{entry.name}</p>
            <p className={cn(TYPE.meta, "mt-0.5 text-(--muted)")}>
              {KIND_LABEL[entry.kind]}・{formatMinutes(entry.minutes)}・{formatCost(entry.cost)}
            </p>
          </div>
          <div className="relative shrink-0 text-right">
            <p className={cn(TYPE.body, "font-medium transition-opacity group-hover/row:opacity-0 group-focus-within/row:opacity-0 pointer-coarse:hidden")}>{entry.time}</p>
            <Actions entry={entry} onRemove={state.remove} className="absolute top-1/2 right-0 -translate-y-1/2 pointer-coarse:static pointer-coarse:translate-y-0" />
          </div>
        </div>
      )}
      renderLeg={(leg) => (
        <div className="ml-7.5 flex h-9 items-center gap-4">
          <span className={cn("h-full border-l-[1.5px] border-(--line)", leg.mode === "walk" && "border-dotted border-(--muted)/50")} />
          <LegText leg={leg} />
        </div>
      )}
    />
  );
}

// ─── F. 時間比例 ─────────────────────────────────────────────────────────────
// Like a calendar's day view: each block is as tall as it lasts, legs are the
// gaps between, so a long museum visit or a short coffee is visible at a glance.

const PX_PER_MINUTE = 0.8;
const MIN_BLOCK = 52;
const MIN_GAP = 22;
/** Waiting longer than this (e.g. for a booked dinner) is named in the gap. */
const FREE_TIME_MIN = 30;

const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const gapMinutes = (from: Entry, to: Entry) => clock(to.time) - clock(endTime(from));

function VariantF() {
  return (
    <SortableDay
      render={(entry, state) => {
        const height = Math.max(MIN_BLOCK, entry.minutes * PX_PER_MINUTE);
        return (
          <div className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3">
            <div className={cn("flex flex-col justify-between py-1.5 text-right", state.overlay && "invisible")}>
              <span className={cn(TYPE.body, "text-(--muted)")}>{entry.time}</span>
              {height >= 64 && <span className={cn(TYPE.meta, "text-(--muted)")}>{endTime(entry)}</span>}
            </div>
            <div style={{ height, background: tint(entry, 16) }} className="flex items-start gap-2.5 rounded-lg px-3 py-2 transition-[filter] group-hover/row:brightness-[0.97]">
              <span style={{ color: tone(entry) }} className="mt-1 flex shrink-0 [&_svg]:size-4" title={KIND_LABEL[entry.kind]}>
                <KindGlyph kind={entry.kind} />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn(TYPE.item, "truncate")}>{entry.name}</p>
                <p className={cn(TYPE.meta, "text-(--muted)")}>
                  {KIND_LABEL[entry.kind]}・{formatMinutes(entry.minutes)}・{formatCost(entry.cost)}
                </p>
              </div>
              <Actions entry={entry} onRemove={state.remove} className="-mt-0.5 -mr-1.5" />
            </div>
          </div>
        );
      }}
      renderLeg={(leg, index, list) => (
        // The gap is the real time between the two items (the ride plus any wait, e.g. for a booked dinner).
        <div style={{ height: Math.max(MIN_GAP, gapMinutes(list[index - 1], list[index]) * PX_PER_MINUTE) }} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3">
          <span />
          <div className="flex items-center gap-3 pl-3">
            <span className={cn("h-full border-l-[1.5px] border-(--line)", leg.mode === "walk" && "border-dotted border-(--muted)/50")} />
            <LegText leg={leg} />
            {gapMinutes(list[index - 1], list[index]) - leg.minutes >= FREE_TIME_MIN && (
              <span className={cn(TYPE.meta, "text-(--muted)")}>空檔 {formatMinutes(gapMinutes(list[index - 1], list[index]) - leg.minutes)}</span>
            )}
          </div>
        </div>
      )}
    />
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

const GROUPS: { title: string; variants: { key: string; name: string; idea: string; kind: string; leg: string; Component: () => ReactNode; wide?: boolean }[] }[] = [
  {
    title: "集大成",
    variants: [
      {
        key: "G",
        name: "集大成",
        idea: "時間｜名稱｜停留時間｜花費｜問 AI（hover 出現）。名稱下一行是類別與評分。點整個項目打開詳情（形式未定，先放佔位視窗）；拿掉 ⋯，刪除靠拖到刪除區。",
        kind: "名稱下一行，類別字用色調，後面接評分",
        leg: "項目之間只有分隔線；滑到線上、或滑到線上方的項目時，線的正中間才出現交通方式與分鐘（參考 shadcn 帶文字的分隔線）",
        Component: VariantG,
        wide: true,
      },
    ],
  },
  {
    title: "沿用現有風格與元件",
    variants: [
      {
        key: "A",
        name: "圖示欄",
        idea: "保留現有的固定欄位（時間、名稱、時長、價格），把「類別」文字欄換成 16px 的類別圖示。",
        kind: "圖示＋三種色調，不佔文字欄寬",
        leg: "圖示欄連成一條細線，交通寫在名稱欄；不再畫列與列的分隔線",
        Component: VariantA,
      },
      {
        key: "B",
        name: "類別進副行",
        idea: "名稱獨佔一行，下面一行是帶色點的類別字和時長；少一欄，名稱更寬。",
        kind: "色點＋有色調的類別字",
        leg: "列與列之間的細線本身標著交通方式",
        Component: VariantB,
      },
    ],
  },
  {
    title: "延伸現有元件，參考附圖",
    variants: [
      {
        key: "C",
        name: "圖示節點",
        idea: "參考附圖 1：一條直線串起圓形節點，節點裡就是類別圖示，旁邊是時間和名稱。",
        kind: "節點裡的圖示＋淡色底",
        leg: "節點之間的線就是交通：步行是點線、搭車是實線，旁邊寫方式與分鐘",
        Component: VariantC,
      },
      {
        key: "D",
        name: "時間在線左",
        idea: "參考附圖 2、3：時間靠右對齊在線的左邊，線上是小圓點，內容在右邊。",
        kind: "圓點色調＋副行的類別字",
        leg: "寫在時間欄裡（圖示＋分鐘），點線／實線分辨步行或搭車",
        Component: VariantD,
      },
    ],
  },
  {
    title: "跳脫現有框架",
    variants: [
      {
        key: "E",
        name: "小卡串連",
        idea: "每個項目是一張柔和的小卡，左邊是淡色類別方塊，時間在右；hover 時時間換成動作按鈕。",
        kind: "淡色方塊裡的圖示",
        leg: "小卡之間的短連接線，像路線上的站",
        Component: VariantE,
      },
      {
        key: "F",
        name: "時間比例",
        idea: "像行事曆的單日檢視：區塊高度等於停留時間，交通是區塊之間的空白，一眼看出哪裡停得久。",
        kind: "整塊淡色底＋圖示",
        leg: "區塊之間的間距也按時間比例，裡面寫方式與分鐘",
        Component: VariantF,
      },
    ],
  },
];

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-(--surface) px-6 pt-5 pb-4 text-(--ink) sm:px-8">
      <p className={cn(TYPE.meta, "mb-3 text-(--muted)")}>
        {DAY.title}　{DAY.date}　{DAY.route}
      </p>
      {children}
    </div>
  );
}

export default function ItemLayoutsMockup() {
  const [palette, setPalette] = useState<PaletteName>("paper");
  return (
    <div
      style={{ ...PALETTES[palette].vars, fontFamily: "var(--font-i-sans), sans-serif" } as CSSProperties}
      className={cn(sans.variable, "min-h-0 flex-1 overflow-y-auto bg-(--page) text-(--on-page) tabular-nums")}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-16 px-6 py-12 md:px-10">
        <header className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight">行程項目排版</h1>
            <p className={cn(TYPE.body, "mt-2 leading-relaxed text-(--on-page-2)")}>
              同一天、同樣的行為，只換排法。整列都能拖拉（hover 時左邊出現把手提示）；問 AI、info、⋯ 在 hover 或 focus 時出現，info 目前點了不會有反應。景點之間的交通在拖拉時先隱藏，放下後依新順序重算。
            </p>
          </div>
          <div role="radiogroup" aria-label="配色" className="flex rounded-full bg-(--on-page)/8 p-1">
            {(Object.keys(PALETTES) as PaletteName[]).map((name) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={palette === name}
                onClick={() => setPalette(name)}
                className={cn(
                  TYPE.body,
                  "rounded-full px-4 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-(--on-page)",
                  palette === name ? "bg-(--on-page) font-medium text-(--page)" : "text-(--on-page-2) hover:text-(--on-page)",
                )}
              >
                {PALETTES[name].label}
              </button>
            ))}
          </div>
        </header>

        {GROUPS.map((group) => (
          <section key={group.title} aria-label={group.title} className="flex flex-col gap-6">
            <h2 className={cn(TYPE.body, "font-medium text-(--on-page-2)")}>{group.title}</h2>
            <div className="grid gap-x-10 gap-y-12 xl:grid-cols-2">
              {group.variants.map(({ key, name, idea, kind, leg, Component, wide }) => (
                <article key={key} aria-label={`${key} ${name}`} className={cn("flex flex-col gap-4", wide && "max-w-3xl xl:col-span-2")}>
                  <div>
                    <h3 className="text-base font-semibold">
                      {key}　{name}
                    </h3>
                    <p className={cn(TYPE.body, "mt-1 leading-relaxed text-(--on-page-2)")}>{idea}</p>
                    <dl className={cn(TYPE.meta, "mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-(--on-page-2)")}>
                      <dt className="text-(--on-page)">類別</dt>
                      <dd>{kind}</dd>
                      <dt className="text-(--on-page)">交通</dt>
                      <dd>{leg}</dd>
                    </dl>
                  </div>
                  <Panel>
                    <Component />
                  </Panel>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
