"use client";

import { Noto_Sans_TC } from "next/font/google";
import { ArrowLeftRight } from "pulsoicon-react/icons/arrow-left-right";
import {
  createContext,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useContext,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { cn } from "@/lib/utils";

import {
  daySpan,
  formatCost,
  formatMinutes,
  itemLabel,
  MEAL_LABEL,
  QUICK_REPLIES,
  stayGroups,
  TRIP,
  type Day,
  type Item,
} from "../../../mockups/_kit/data";
import {
  DayList,
  TripDnd,
  useDayDrop,
  useDeleteDock,
  useDragState,
  useTripItem,
} from "../../../mockups/_kit/dnd";
import {
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  GripVertical,
  NorthStar,
  PanelLeft,
  Star,
  Trash2,
  X,
} from "../../../mockups/_kit/icons";
import {
  ComposerField,
  MoreMenu,
  useArrowKeys,
  useAutoDismiss,
  useDismiss,
  type MenuStyle,
} from "../../../mockups/_kit/ui";
import { FOLD_MS, useTrip, type Trip } from "../../../mockups/_kit/useTrip";
import {
  DayChoices,
  Sheet,
  SHEET_ITEM,
  SheetHeader,
  useCompact,
} from "../detail-mobile-actions/_shared";
import { InLayer, LayerContext } from "./layer";

// Converged tickets page (uiflow converge, topic "itinerary"): the tickets
// mock-up (src/app/dev/design/mockups/tickets) with the design check's
// warnings fixed and the picks from the detail rounds folded in. The original
// stays untouched so the board can show both. What changed from it:
// - Palette: --ink-2, --rust and the kind tones darkened to pass WCAG AA on
//   --paper and --paper-2.
// - Type: three weights (400 / 500 / 600) and no 20px step, so the scale is
//   12 / 14 / 16 / 18 / 24.
// - Rows: the row itself is no longer a button around buttons. The name is
//   the button (its hit area stretched over the row), the leg between two rows
//   lives inside the lower row's list item, so the list holds only items.
// - Phones: tickets stand upright (date and title on a short stub on top, the
//   rows under the perforation); rows drop the hover-only grip and AI icon and
//   keep a ⋯ on the right that opens an action sheet; tapping a row opens its
//   details. Every control is at least 44px.
// - Desktop row actions: a fixed-width column, so a second icon (換一個) sits
//   next to the AI icon instead of covering it.

const sans = Noto_Sans_TC({
  weight: ["400", "500", "600"],
  preload: false,
  variable: "--font-c-sans",
});

/** The Noto Sans TC variable class, for standalone pieces drawn in the same type. */
export const TICKETS_FONT = sans.variable;

/** Colors the mock-up reads; swap the whole set to try another palette. */
export type TicketsPalette = Record<
  | "--table"
  | "--table-2"
  | "--table-3"
  | "--paper"
  | "--paper-2"
  | "--paper-3"
  | "--ink"
  | "--ink-2"
  | "--on-table"
  | "--on-table-2"
  | "--rust",
  string
>;

export const OAK_PALETTE: TicketsPalette = {
  "--table": "#2A1912",
  "--table-2": "#352219",
  "--table-3": "#433027",
  "--paper": "#D4CBBB",
  "--paper-2": "#C9BFAE",
  "--paper-3": "#B4A891",
  "--ink": "#2A1A12",
  "--ink-2": "#584736",
  "--on-table": "#EFE4D2",
  "--on-table-2": "#B7A38B",
  "--rust": "#81371C",
};

/**
 * The same colors read from the design system's tokens (globals.css: the
 * tickets palette; the paper is --primary and its family). The
 * default: a token change shows here at once, and light mode works too.
 */
export const TOKEN_PALETTE: TicketsPalette = {
  "--table": "var(--background)",
  "--table-2": "var(--card)",
  "--table-3": "var(--accent)",
  // The paper is the primary color; what sits on it is the primary family.
  "--paper": "var(--primary)",
  "--paper-2": "var(--primary-muted)",
  "--paper-3": "var(--primary-border)",
  "--ink": "var(--primary-foreground)",
  "--ink-2": "var(--primary-muted-foreground)",
  "--on-table": "var(--foreground)",
  "--on-table-2": "var(--muted-foreground)",
  "--rust": "var(--primary-destructive)",
};

/**
 * The type scale. Nothing else sets a font size. Three weights at most
 * (preferences.md, 字型); the budget total shares the day title's 18px.
 */
export const TYPE = {
  page: "text-2xl font-semibold tracking-tight",
  day: "text-lg font-semibold",
  total: "text-lg font-semibold",
  item: "text-base font-medium",
  body: "text-sm",
  meta: "text-xs",
};

// Round icon buttons on phones (max-sm): a 44px box a finger can hit, but transparent, with the
// visible circle (hover, press) drawn 32px inside it, so they look as small as on desktop and the
// circle never spills out of its row.
const PHONE_CIRCLE =
  "relative isolate max-sm:size-11 max-sm:bg-transparent max-sm:hover:bg-transparent max-sm:before:absolute max-sm:before:inset-1.5 max-sm:before:-z-10 max-sm:before:rounded-full max-sm:before:transition-colors max-sm:before:content-['']";
// The same 44px box with a 32px circle, below lg: the refined page's row ⋯ on tablets too (no hover there).
const TOUCH_CIRCLE =
  "relative isolate max-lg:size-11 max-lg:bg-transparent max-lg:hover:bg-transparent max-lg:before:absolute max-lg:before:inset-1.5 max-lg:before:-z-10 max-lg:before:rounded-full max-lg:before:transition-colors max-lg:before:content-[''] max-lg:hover:before:bg-(--paper-2) max-lg:active:before:bg-(--paper-2)";
const ON_PAPER_BTN = cn(
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink-2) transition-colors hover:bg-(--paper-2) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) [&_svg]:size-4",
  PHONE_CIRCLE,
  "max-sm:hover:before:bg-(--paper-2) max-sm:active:before:bg-(--paper-2)",
);
const ON_TABLE_BTN = cn(
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-(--on-table-2) transition-colors hover:bg-(--table-3) hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4",
  PHONE_CIRCLE,
  "max-sm:hover:before:bg-(--table-3) max-sm:active:before:bg-(--table-3)",
);
/** Hidden until the row is hovered or focused; always shown on touch screens. */
// Keyboard focus only (focus-visible): a row keeps plain focus after a mouse drag, and that must not keep its grip and AI button showing.
const REVEAL =
  "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 pointer-coarse:opacity-100";

const MENU: MenuStyle = {
  content:
    "min-w-48 rounded-xl bg-(--paper) p-1 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)",
  item: "flex min-h-11 sm:min-h-0 cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--paper-2) data-disabled:opacity-40 data-[state=open]:bg-(--paper-2)",
  danger: "text-(--rust)",
  separator: "my-1 h-px bg-(--paper-3)",
  label: `px-3 pt-1.5 pb-1 text-xs text-(--ink-2)`,
};

type View = "all" | "day";

type MenuEntry = { label: string; onSelect?: () => void; danger?: boolean };

/**
 * Places a design round can fill without forking the mock-up (see
 * /dev/design/rounds, topic "itinerary"). Every slot is optional; left empty,
 * the page looks exactly as before. Slots are plain render functions, so a
 * variant keeps its own state in the component that renders <TicketsMockup>.
 */
export type MergedSlots = {
  /** Full-width, above the three columns. */
  pageTop?: (ctx: { trip: Trip }) => ReactNode;
  /** Under the trip title and dates. */
  belowTitle?: (ctx: { trip: Trip }) => ReactNode;
  /** Top of the right-hand panel, above the budget. */
  assistantTop?: (ctx: { trip: Trip }) => ReactNode;
  /** The page's ⋯ menu; receives the default entries. */
  pageMenu?: (ctx: { trip: Trip; items: MenuEntry[] }) => MenuEntry[];
  /** Under a ticket's item list, in both views. */
  dayFooter?: (ctx: { day: Day; trip: Trip; detailed: boolean }) => ReactNode;
  /** In place of the 「這張票還空著」 line. */
  emptyDay?: (ctx: { day: Day; trip: Trip }) => ReactNode;
  /** A day's ⋯ menu; receives the default entries. */
  dayMenu?: (ctx: { day: Day; trip: Trip; items: MenuEntry[] }) => MenuEntry[];
  /** Extra buttons in a row's hover actions, before the AI button. */
  rowActions?: (ctx: { item: Item; day: Day; trip: Trip }) => ReactNode;
  /**
   * 換一個 / 換一家 on a row (not on rides). Given, the row shows a swap icon
   * next to the AI icon on wider screens and the entry in the phone's action
   * sheet; `trigger` is the button to hand focus back to.
   */
  onSwap?: (ctx: {
    item: Item;
    day: Day;
    trip: Trip;
    trigger: HTMLElement | null;
  }) => void;
  /** Under a row, inside its list item (for inline panels). */
  rowBelow?: (ctx: { item: Item; day: Day; trip: Trip }) => ReactNode;
  /** A click or Enter on a row. Return true when handled; otherwise the details placeholder opens. */
  onRowOpen?: (ctx: {
    item: Item;
    day: Day;
    trip: Trip;
    event: ReactMouseEvent | ReactKeyboardEvent;
  }) => boolean;
  /** A stay's ⋯ menu; receives the default entries. */
  stayMenu?: (ctx: {
    lodging: string;
    days: Day[];
    trip: Trip;
    items: MenuEntry[];
  }) => MenuEntry[];
  /** Under a stay's heading, above its first ticket. */
  stayBelow?: (ctx: { lodging: string; days: Day[]; trip: Trip }) => ReactNode;
  /** Mounted once over the page (sheets, drawers, dialogs). */
  overlay?: (ctx: { trip: Trip }) => ReactNode;
  /**
   * The refined phone layout (converge-2): no view switch, the page ⋯ beside
   * the title, tickets without a date stub, AI inputs as bottom sheets. Off,
   * the page stays as the first converge round showed it.
   */
  refined?: boolean;
  /**
   * Below lg, where the budget and chat panel would stack under the tickets:
   * hide that panel and render this instead (the phone chat round).
   */
  phoneAssistant?: (ctx: { trip: Trip }) => ReactNode;
  /** The color round: the kind word under a row's name (default: the word in its tone). */
  kindTag?: (ctx: { item: Item }) => ReactNode;
  /** The color round: under a ticket's title, inside its header. */
  ticketBelowTitle?: (ctx: { day: Day; trip: Trip }) => ReactNode;
  /** The color round: after the day on the date strip and in the contents. */
  stripMark?: (ctx: { day: Day; active: boolean }) => ReactNode;
  /** The color round: drawn on the ticket's paper, behind its content. */
  ticketDecor?: (ctx: { day: Day; trip: Trip }) => ReactNode;
  /** The color round: the text color of the way between two rows. */
  legTone?: string;
  /** Right after the trip's title, on its line (the folded guest notice). */
  titleAfter?: (ctx: { trip: Trip }) => ReactNode;
  /** The budget round: under the trip's title and facts (after belowTitle). */
  titleExtra?: (ctx: { trip: Trip }) => ReactNode;
  /** The budget round: in the page header, before its ⋯. */
  headerActions?: (ctx: { trip: Trip }) => ReactNode;
  /** The budget round: after the last day on the date strip. */
  stripEnd?: (ctx: { trip: Trip }) => ReactNode;
  /** The budget round: after the last ticket. */
  afterTickets?: (ctx: { trip: Trip }) => ReactNode;
};

const SlotsContext = createContext<MergedSlots>({});
const useSlots = () => useContext(SlotsContext);

/** 景點 / 早餐 / 午餐 / 晚餐 / 交通: the first word of the line under the name. */
export function kindLabel(item: Item) {
  if (item.kind === "transit") return "交通";
  if (item.kind === "meal" && item.mealType) return MEAL_LABEL[item.mealType];
  return "景點";
}

/** Three tones on paper (sights, meals, rides): the design system's kind tokens, AA at 12px on --paper and --paper-2. */
export const KIND_TONE: Record<Item["kind"], string> = {
  stop: "var(--kind-stop)",
  meal: "var(--kind-meal)",
  transit: "var(--kind-transit)",
};

/**
 * One column grid shared by every row (and the drag overlay), so time, name,
 * duration and price line up across rows (the layout picked as 集大成 on
 * /dev/design/mockups/items). Phones fold duration and price under the name.
 */
// The action column's width is --act, set once on the page: 44px for the phone's ⋯, 2rem for
// one hover icon, 4.25rem when a round adds 換一個 beside the AI icon. One width for every
// row and the day header, so the columns still line up.
const ROW_GRID =
  "grid grid-cols-[3rem_minmax(0,1fr)_var(--act)] items-center gap-x-3 sm:grid-cols-[3rem_minmax(0,1fr)_5.5rem_4.75rem_var(--act)] sm:gap-x-4";
/** The refined page drops the duration column (converge-2): time, name, price, actions. */
const ROW_GRID_REFINED =
  "grid grid-cols-[3rem_minmax(0,1fr)_var(--act)] items-center gap-x-3 sm:grid-cols-[3rem_minmax(0,1fr)_4.75rem_var(--act)] sm:gap-x-4";
const rowGrid = (refined?: boolean) => (refined ? ROW_GRID_REFINED : ROW_GRID);

function Cells({
  item,
  detailed = false,
  actions,
  name,
}: {
  item: Item;
  detailed?: boolean;
  actions?: ReactNode;
  /** The row's own name element (its button); the drag overlay just shows the text. */
  name?: ReactNode;
}) {
  // Refined (converge-2): no duration, on any width.
  const { refined, kindTag } = useSlots();
  return (
    <>
      <span className={cn(TYPE.body, "text-(--ink-2)")}>{item.time}</span>
      <div className="min-w-0">
        {name ?? <p className={cn(TYPE.item, "truncate")}>{item.name}</p>}
        <p className={cn(TYPE.meta, "mt-0.5 text-(--ink-2)")}>
          {kindTag ? (
            kindTag({ item })
          ) : (
            <span
              style={{ color: KIND_TONE[item.kind] }}
              className="font-medium"
            >
              {kindLabel(item)}
            </span>
          )}
          {item.rating !== undefined && (
            <>
              ・
              <Star
                aria-hidden
                solid
                animated={false}
                className="mr-0.5 inline-block size-3 -translate-y-px"
              />
              <span className="sr-only">評分 </span>
              {item.rating.toFixed(1)}
            </>
          )}
          <span className="sm:hidden">
            {!refined && <>・{formatMinutes(item.minutes)}</>}・
            {formatCost(item.cost)}
          </span>
        </p>
      </div>
      {!refined && (
        <span
          className={cn(TYPE.meta, "hidden text-right text-(--ink-2) sm:block")}
        >
          {formatMinutes(item.minutes)}
        </span>
      )}
      <span
        className={cn(TYPE.meta, "hidden text-right text-(--ink-2) sm:block")}
      >
        {formatCost(item.cost)}
      </span>
      <div className="flex justify-end">{actions}</div>
      {/* Single-day detail: a second row under the name that spans the name, duration and price columns. */}
      {detailed && (item.note || item.area) && (
        <div
          className={cn(
            "col-start-2",
            refined ? "sm:col-end-4" : "sm:col-end-5",
          )}
        >
          {item.note && (
            <p
              className={cn(
                TYPE.body,
                "mt-1.5 max-w-prose leading-relaxed text-(--ink-2)",
              )}
            >
              {item.note}
            </p>
          )}
          {item.area && (
            <p className={cn(TYPE.meta, "mt-1 text-(--ink-2)")}>{item.area}</p>
          )}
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
export function legBetween(from: Item, to: Item) {
  if (from.kind === "transit" || to.kind === "transit") return "計程車 25 分";
  if (from.area && from.area === to.area)
    return `步行 ${6 + (from.id.charCodeAt(1) % 6)} 分`;
  return `地鐵 ${15 + (to.id.charCodeAt(1) % 8)} 分`;
}

/**
 * The rule between two rows. The way between them shows in its middle only
 * while the rule (a 16px target) or the row above it is hovered; touch screens
 * always show it. Hidden while anything is being dragged: the order is in flux.
 * It sits at the top of the lower row's list item (not as a list item of its
 * own), so the list holds only items and the rule folds away with its row.
 */
function Leg({ text, hidden }: { text: string; hidden: boolean }) {
  const { legTone } = useSlots();
  return (
    <div
      role="separator"
      aria-label={text}
      className={cn(
        "group/leg relative flex h-4 items-center",
        hidden && "invisible",
      )}
    >
      <span className="h-px flex-1 bg-(--paper-3)" />
      <span
        aria-hidden
        className={cn(
          TYPE.meta,
          "absolute left-1/2 -translate-x-1/2 bg-(--paper) px-2 text-(--ink-2) opacity-0 transition-opacity group-hover/leg:opacity-100 pointer-coarse:opacity-100 [[data-row]:hover+[data-row]_&]:opacity-100",
        )}
      >
        <span style={legTone ? { color: legTone } : undefined}>{text}</span>
      </span>
    </div>
  );
}

/** Stand-in for the item's details until their form is decided. Esc, the backdrop or 關閉 close it. */
function DetailPlaceholder({
  item,
  onClose,
}: {
  item: Item;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <InLayer>
      <div
        className="fixed inset-0 z-50 grid place-items-center bg-(--table)/70 p-6"
        // The layer sits inside a ticket in the React tree: keep its click from reaching the ticket, which would fold it.
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal
          aria-label={`${item.name}的詳情`}
          className="w-full max-w-sm rounded-2xl bg-(--paper) p-6 text-(--ink) shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <p className={cn(TYPE.meta, "text-(--ink-2)")}>
            {item.time}　{kindLabel(item)}
          </p>
          <h3 className={cn(TYPE.item, "mt-1")}>{item.name}</h3>
          <p className={cn(TYPE.body, "mt-3 leading-relaxed text-(--ink-2)")}>
            詳情視窗的形式還沒決定，這裡先佔位：點整個項目（或聚焦後按
            Enter）就會打開。
          </p>
          <div className="mt-5 flex justify-end">
            <button
              ref={close}
              type="button"
              onClick={onClose}
              className={cn(
                TYPE.body,
                "rounded-full px-4 py-1.5 font-medium transition-colors hover:bg-(--paper-2) focus-visible:outline-2 focus-visible:outline-(--rust) max-sm:min-h-11",
              )}
            >
              關閉
            </button>
          </div>
        </div>
      </div>
    </InLayer>
  );
}

/** The drag overlay: the same cells on a lifted strip of paper. */
function Line({ item }: { item: Item }) {
  const { refined } = useSlots();
  return (
    <div
      className={cn(
        rowGrid(refined),
        "w-[40rem] max-w-[85vw] rounded-xl [--act:2rem] bg-(--paper) px-4 py-3 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)",
      )}
    >
      <Cells item={item} />
    </div>
  );
}

/** What the floating composer is about; picks its suggested requests. */
type EditKind =
  "day" | "stop" | "meal" | "stay" | "budget" | "recommend" | "swap";

/** Common requests offered under the floating composer, one set per kind of target. */
const EDIT_SUGGESTIONS: Record<EditKind, string[]> = {
  day: ["放慢節奏", "加入室內行程", "換個區域玩", "早點結束"],
  stop: ["換一個類似的景點", "縮短停留時間", "改到別天", "找更便宜的"],
  meal: ["換一家餐廳", "找在地特色", "預算低一點", "離上個景點近一點"],
  stay: ["換一間住宿", "找更便宜的", "離車站近一點", "多住一晚"],
  // 加景點 → 請 AI 推薦: loose directions rather than edits.
  recommend: ["公園綠地", "想放鬆一下", "甜點咖啡", "下雨也能去", "看夜景"],
  // The candidates don't fit: say what kind of place instead.
  swap: ["室內的", "近一點的", "便宜一點", "評分高一點", "在地小店"],
  budget: [
    "壓低總花費",
    "餐費省一點",
    "住宿可以升級",
    "每人控制在 NT$ 20,000 內",
  ],
};

/** What the composer's field asks; 請 AI 推薦 wants a direction, not an edit. */
function composerPrompt(kind: EditKind, label: string) {
  if (kind === "recommend") return "想找什麼樣的地方？例如：公園、想放鬆、甜點";
  if (kind === "swap") return "想找什麼樣的？例如：室內、便宜一點、在地小店";
  return `想怎麼調整「${label}」？`;
}

function composerTitle(kind: EditKind, label: string) {
  if (kind === "recommend") return `請 AI 推薦：${label}`;
  if (kind === "swap") return `請 AI 找其他選擇：${label}`;
  return `請 AI 調整：${label}`;
}

/**
 * The one AI input every AI entry opens (preferences.md, 所有 AI 入口打開同一種輸入框):
 * a field plus suggested requests for its kind. Three ways to show it:
 * floating under its target (the default); `inline`, in the flow of a panel
 * that stays open around it (outside presses don't close it, Esc does); and,
 * on the refined phone layout, as a bottom sheet, since an anchored layer has
 * no room there.
 */
export function FloatingComposer({
  trip,
  kind,
  className,
  inline = false,
}: {
  trip: Trip;
  kind: EditKind;
  className?: string;
  inline?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const compact = useCompact();
  const { refined } = useSlots();
  // Refined: a bottom sheet below lg, where rows reach the AI through their ⋯ sheet.
  const sheet = refined && compact && !inline;
  useDismiss(box, trip.closeEdit, Boolean(trip.editing) && !inline);
  useEffect(() => {
    if (!inline || !trip.editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") trip.closeEdit();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inline, trip]);
  if (!trip.editing) return null;
  const title = composerTitle(kind, trip.editing.label);
  const body = (
    <div
      ref={box}
      role="dialog"
      aria-label={title}
      aria-modal={sheet || undefined}
      className={cn(
        "rounded-2xl bg-(--table-2) p-3 text-(--on-table) ring-1 ring-(--table-3)",
        inline
          ? "w-full"
          : sheet
            ? "w-full rounded-b-none px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
            : "absolute z-30 w-full max-w-md shadow-2xl",
        !sheet && className,
      )}
    >
      {sheet && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className={cn(TYPE.body, "min-w-0 truncate font-medium")}>
            {title}
          </p>
          <button
            type="button"
            aria-label="關閉"
            onClick={trip.closeEdit}
            className={cn(ON_TABLE_BTN, "-mr-2")}
          >
            <X />
          </button>
        </div>
      )}
      <ComposerField
        autoFocus
        placeholder={composerPrompt(kind, trip.editing.label)}
        onSubmit={trip.sendEdit}
        className="flex items-end gap-2"
        fieldClassName="text-sm placeholder:text-(--on-table-2)"
        buttonClassName="inline-flex size-9 max-sm:size-11 shrink-0 items-center justify-center rounded-full bg-(--paper) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
        button={<ArrowUp />}
      />
      <div className="-mx-3 mt-3 flex flex-wrap gap-1.5 border-t border-(--table-3) px-3 pt-3">
        {EDIT_SUGGESTIONS[kind].map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => trip.sendEdit(text)}
            className={cn(
              TYPE.meta,
              "rounded-full bg-(--table-3) px-3 py-1.5 text-(--on-table) transition-colors hover:bg-(--on-table-2)/35 focus-visible:outline-2 focus-visible:outline-(--paper) max-sm:min-h-11",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
  // The backdrop is outside the box, so a press on it closes the sheet through useDismiss.
  return sheet ? (
    <InLayer>
      <div className="fixed inset-0 z-50 flex items-end bg-(--table)/70">
        {body}
      </div>
    </InLayer>
  ) : (
    body
  );
}

const stop = (event: { stopPropagation: () => void }) =>
  event.stopPropagation();

/** 換一個 for sights, 換一家 for meals; rides are fixed by their tickets. */
const SWAP_VERB: Partial<Record<Item["kind"], string>> = {
  stop: "換一個",
  meal: "換一家",
};

type SheetStep = "actions" | "move";

/**
 * The phone's ⋯ for a row: every action in a bottom sheet (換一個 when a round
 * offers it, 移到別天, 請 AI 調整, 刪除). Details are not in it: tapping the
 * row itself opens them.
 */
function RowSheet({
  item,
  day,
  trip,
  onClose,
  onEdit,
  onSwap,
}: {
  item: Item;
  day: Day;
  trip: Trip;
  onClose: () => void;
  onEdit: () => void;
  onSwap?: () => void;
}) {
  const [step, setStep] = useState<SheetStep>("actions");
  const verb = SWAP_VERB[item.kind];
  const back = (
    <button
      type="button"
      aria-label="返回"
      onClick={() => setStep("actions")}
      className={cn(ON_PAPER_BTN, "-ml-2")}
    >
      <ChevronLeft />
    </button>
  );
  return (
    <Sheet label={`${item.name}的動作`} step={step} onClose={onClose}>
      <SheetHeader
        item={item}
        day={day}
        before={step === "actions" ? undefined : back}
      />
      {step === "actions" ? (
        <ul className="flex flex-col pb-1">
          {onSwap && verb && (
            <li>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwap();
                }}
                className={SHEET_ITEM}
              >
                <span className="flex-1">{verb}</span>
                <ArrowLeftRight animated={false} />
              </button>
            </li>
          )}
          {item.kind !== "transit" && (
            <li>
              <button
                type="button"
                onClick={() => setStep("move")}
                className={SHEET_ITEM}
              >
                <span className="flex-1">移到別天</span>
                <ChevronRight />
              </button>
            </li>
          )}
          <li>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit();
              }}
              className={SHEET_ITEM}
            >
              <span className="flex-1">請 AI 調整</span>
              <NorthStar />
            </button>
          </li>
          <li aria-hidden className={MENU.separator} />
          <li>
            <button
              type="button"
              onClick={() => {
                onClose();
                trip.removeItem(item.id);
              }}
              className={cn(SHEET_ITEM, MENU.danger)}
            >
              刪除
            </button>
          </li>
        </ul>
      ) : (
        <>
          <p className={MENU.label}>移到這一天的最後</p>
          <DayChoices
            trip={trip}
            currentDay={day.day}
            onPick={(next) => {
              onClose();
              trip.moveTo(item.id, next);
            }}
          />
        </>
      )}
    </Sheet>
  );
}

function Row({
  item,
  day,
  trip,
  detailed,
  leg,
}: {
  item: Item;
  day: Day;
  trip: Trip;
  detailed: boolean;
  /** The way from the row above, drawn as the rule on top of this row. */
  leg?: ReactNode;
}) {
  const { rowRef, rowStyle, foldRef, handleProps, isDragging } = useTripItem(
    item,
    { gap: 0 },
  );
  const [showDetail, setShowDetail] = useState(false);
  const [sheet, setSheet] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const slots = useSlots();
  const open = (event: ReactMouseEvent | ReactKeyboardEvent) => {
    if (!slots.onRowOpen?.({ item, day, trip, event })) setShowDetail(true);
  };
  const key = `item-${item.id}`;
  const label = `第 ${day.day} 天・${itemLabel(item)}`;
  const editing = trip.editing?.key === key;
  const verb = SWAP_VERB[item.kind];
  const swap =
    slots.onSwap && verb
      ? (trigger: HTMLElement | null) =>
          slots.onSwap?.({ item, day, trip, trigger })
      : undefined;
  // The whole row drags: pointer listeners go on the row, keyboard ones on the name button
  // (Enter opens the details, Space picks the row up), which is also the activator.
  const {
    onKeyDown: dragKey,
    onPointerDown: dragPointer,
    ref: activatorRef,
    ...dragRest
  } = (handleProps ?? {}) as Record<string, unknown> & {
    onKeyDown?: (event: ReactKeyboardEvent) => void;
    onPointerDown?: (event: ReactPointerEvent) => void;
    ref?: (node: HTMLElement | null) => void;
  };
  // A real <button> brings its own role and focus; its name is the visible text, not dnd-kit's label.
  const dragAria = Object.fromEntries(
    Object.entries(dragRest).filter(
      ([name]) => !["role", "tabIndex", "aria-label"].includes(name),
    ),
  );
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter" && !isDragging) {
      event.preventDefault();
      open(event);
      return;
    }
    dragKey?.(event);
  };
  return (
    <li
      ref={rowRef}
      style={rowStyle}
      data-row
      className={cn("relative", editing && "z-20")}
      aria-hidden={trip.leaving.has(item.id) || undefined}
    >
      {/* -ml-8 pl-8: room inside the fold for the grip that hangs in the margin. */}
      <div ref={foldRef} className="-ml-8 overflow-hidden pl-8">
        {leg}
        <div
          onPointerDown={dragPointer}
          className={cn(
            rowGrid(slots.refined),
            "group/row relative cursor-pointer select-none",
            detailed ? "py-4" : "py-3",
            isDragging && "opacity-30",
          )}
        >
          {/* A hint only: the whole row drags. It sits in the margin, so the time column lines up with the day title above it. Not on phones: no hover there. */}
          {handleProps && (
            <span
              aria-hidden
              className={cn(
                "absolute top-1/2 -left-7 flex size-5 -translate-y-1/2 items-center justify-center text-(--ink-2) max-sm:hidden [&_svg]:size-4",
                slots.refined && "max-lg:hidden",
                REVEAL,
              )}
            >
              <GripVertical />
            </span>
          )}
          <Cells
            item={item}
            detailed={detailed}
            name={
              <button
                {...dragAria}
                ref={activatorRef}
                type="button"
                aria-roledescription="可拖拉的行程項目"
                onKeyDown={onKeyDown}
                onClick={open}
                // The ::after stretches the hit area over the whole row; the action buttons sit above it.
                className={cn(
                  TYPE.item,
                  "block w-full cursor-pointer truncate text-left outline-none max-sm:-my-2.5 max-sm:py-2.5 after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-(--rust)",
                )}
              >
                <span className="sr-only">第 {day.day} 天・</span>
                {item.name}
              </button>
            }
            actions={
              <span
                className="relative z-10 flex"
                onPointerDown={stop}
                onKeyDown={stop}
                onClick={stop}
              >
                {/* Wider screens: icons on hover or focus. The refined page keeps them for lg up: tablets have no hover either. */}
                <span
                  className={cn(
                    slots.refined ? "hidden lg:flex" : "hidden sm:flex",
                    editing ? "opacity-100" : REVEAL,
                  )}
                >
                  {slots.rowActions?.({ item, day, trip })}
                  {swap && (
                    <button
                      type="button"
                      data-swap-for={item.id}
                      aria-label={`${verb}「${itemLabel(item)}」`}
                      title={verb}
                      onClick={(event) => swap(event.currentTarget)}
                      className={cn(ON_PAPER_BTN, "size-7")}
                    >
                      <ArrowLeftRight animated={false} />
                    </button>
                  )}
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
                {/* Phones: one ⋯, always there, opening the action sheet. */}
                <button
                  ref={more}
                  type="button"
                  data-swap-for={item.id}
                  aria-label={`「${itemLabel(item)}」的動作`}
                  aria-haspopup="dialog"
                  onClick={() => setSheet(true)}
                  className={cn(
                    ON_PAPER_BTN,
                    slots.refined ? cn(TOUCH_CIRCLE, "lg:hidden") : "sm:hidden",
                  )}
                >
                  <Ellipsis />
                </button>
              </span>
            }
          />
        </div>
      </div>
      {slots.rowBelow?.({ item, day, trip })}
      {editing && (
        <FloatingComposer
          trip={trip}
          kind={item.kind === "meal" ? "meal" : "stop"}
          className="top-full right-0 mt-1"
        />
      )}
      {sheet && (
        <RowSheet
          item={item}
          day={day}
          trip={trip}
          onClose={() => setSheet(false)}
          onEdit={() => trip.openEdit({ key, label })}
          onSwap={swap && (() => swap(more.current))}
        />
      )}
      {showDetail && (
        <DetailPlaceholder item={item} onClose={() => setShowDetail(false)} />
      )}
    </li>
  );
}

/**
 * Keeps a block mounted while it folds away and animates its height and
 * opacity both ways, so closing mirrors opening. Put `ref` on a wrapper
 * without margins (use padding inside it).
 * `instant` skips the animation: the block is gone (or there) in the same
 * commit, so the page can correct its scroll before anything is painted.
 */
function useFold(show: boolean, instant = false) {
  const ref = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(show);
  const running = useRef<Animation | null>(null);
  // Compared with the last value rather than "first run", so Strict Mode's second mount doesn't animate.
  const last = useRef(show);
  useLayoutEffect(() => {
    if (last.current === show) return;
    last.current = show;
    const node = ref.current;
    // Mid-fold: start from where it is now instead of jumping to the end.
    const from =
      running.current && node
        ? {
            height: `${node.offsetHeight}px`,
            opacity: Number(getComputedStyle(node).opacity),
          }
        : undefined;
    running.current?.cancel();
    running.current = null;
    if (instant) {
      if (node) node.style.overflow = "";
      setSettled(show);
      return;
    }
    if (!node) return;
    const shut = { height: "0px", opacity: 0 };
    const full = { height: `${node.scrollHeight}px`, opacity: 1 };
    node.style.overflow = "hidden";
    const run = node.animate(
      show ? [from ?? shut, full] : [from ?? full, shut],
      {
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : FOLD_MS,
        easing: "ease-in-out",
        fill: "forwards",
      },
    );
    running.current = run;
    run.finished
      .then(() => {
        running.current = null;
        if (show) {
          run.cancel();
          node.style.overflow = "";
        }
        setSettled(show);
      })
      .catch(() => {});
    // `instant` is read only when `show` changes: it describes that one change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);
  return { ref, mounted: show || (settled && !instant) };
}

/** Clicks on these never open or close the ticket: they have their own job. */
const NO_TOGGLE =
  "button, a, input, textarea, select, ol, [role=button], [role=dialog], [role=menu], [role=menuitem]";
/** Pointer travel (px) past which a press is a drag, not a click. */
const CLICK_SLOP = 4;
/** Shown on hover or focus of the ticket; always on touch screens. */
// Hidden again while the pointer is on an item row: the row is its own drag handle there.
const TICKET_REVEAL =
  "opacity-0 transition-opacity group-hover/ticket:opacity-100 group-has-[[data-row]:hover]/ticket:opacity-0 focus-visible:opacity-100 pointer-coarse:opacity-100";

/** Props a stay group hands each ticket so it can be dragged within the group. */
type TicketSort = {
  grip?: ReactNode;
  style?: CSSProperties;
  lifted?: boolean;
  outside?: boolean;
};

function Ticket({
  day,
  trip,
  open,
  onToggle,
  onFocus,
  detailed = false,
  instant = false,
  sort,
}: {
  day: Day;
  trip: Trip;
  open: boolean;
  onToggle?: () => void;
  onFocus?: () => void;
  detailed?: boolean;
  /** Open or close without animating (the ticket is off screen). */
  instant?: boolean;
  sort?: TicketSort;
}) {
  const list = trip.items[day.day] ?? [];
  const key = `day-${day.day}`;
  const [month, date] = day.date.split("/");
  const stops = list.filter((item) => item.kind === "stop").length;
  const meals = list.filter((item) => item.kind === "meal").length;
  const { dragging } = useDragState();
  const { ref: rowsRef, mounted: rowsMounted } = useFold(open, instant);
  const { ref: summaryRef, mounted: summaryMounted } = useFold(!open, instant);
  const press = useRef<{ x: number; y: number }>(undefined);
  const slots = useSlots();
  const dayMenu: MenuEntry[] = [
    ...(onFocus ? [{ label: "只看這天", onSelect: onFocus }] : []),
    {
      label: "請 AI 調整這天",
      onSelect: () =>
        trip.openEdit({ key, label: `第 ${day.day} 天：${day.theme}` }),
    },
    { label: "在 Google 地圖導航" },
    {
      label: "刪除這一天",
      danger: true,
      onSelect: () => trip.removeDay(day.day),
    },
  ];

  // A click on the ticket's own surface (stub, title area, summary) opens or closes it.
  const onClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (!onToggle) return;
    const target = event.target as Element;
    // Menus render in a portal: their clicks bubble here through React but are not inside the ticket.
    if (!event.currentTarget.contains(target) || target.closest(NO_TOGGLE))
      return;
    const start = press.current;
    if (
      start &&
      Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP
    )
      return;
    onToggle();
  };

  return (
    <article
      id={`v9-day-${day.day}`}
      data-ticket
      aria-label={`第 ${day.day} 天：${day.theme}`}
      onPointerDownCapture={(event) => {
        press.current = { x: event.clientX, y: event.clientY };
      }}
      onClick={onClick}
      style={sort?.style}
      // Phones: the ticket stands upright, stub and title on top, a horizontal perforation, rows below.
      // Wider: the stub on the left spans both rows, the perforation runs down, title over rows.
      className={cn(
        "group/ticket relative grid scroll-mt-6 grid-cols-[auto_minmax(0,1fr)] rounded-2xl bg-(--paper) text-(--ink) shadow-[0_24px_40px_-28px_rgba(0,0,0,0.8)] sm:grid-cols-[6rem_0_minmax(0,1fr)]",
        // Refined phones: no date stub; the date joins the small line over the title.
        slots.refined && "max-sm:grid-cols-[minmax(0,1fr)]",
        onToggle && "cursor-pointer",
        sort?.lifted && "z-20 cursor-grabbing shadow-2xl",
        sort?.outside && "opacity-70",
      )}
    >
      {sort?.grip}
      {slots.ticketDecor?.({ day, trip })}
      {/* Stub: the date the way it reads on a ticket. */}
      <div
        className={cn(
          "col-start-1 row-start-1 flex flex-col items-center justify-center py-4 pr-2 pl-4 sm:row-span-2 sm:justify-start sm:px-2 sm:py-5",
          slots.refined && "max-sm:hidden",
        )}
      >
        <p className="flex flex-col items-center leading-tight">
          <span className={cn(TYPE.meta, "text-(--ink-2)")}>
            {Number(month)} 月
          </span>
          <span className={cn(TYPE.page, "leading-none")}>{Number(date)}</span>
          <span className={cn(TYPE.meta, "mt-1 text-(--ink-2)")}>
            {day.weekday}
          </span>
        </p>
      </div>
      {/* Perforation: across the ticket on phones, down it on wider screens; the punched holes sit on its ends. */}
      <span
        aria-hidden
        className={cn(
          "relative col-span-2 row-start-2 h-0 border-t-2 border-dashed border-(--paper-3) sm:col-span-1 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:h-auto sm:w-0 sm:border-t-0 sm:border-l-2",
          slots.refined && "max-sm:col-span-1",
        )}
      >
        <span className="absolute -top-3 -left-3 size-6 rounded-full bg-(--table)" />
        <span className="absolute -top-3 -right-3 size-6 rounded-full bg-(--table) sm:top-auto sm:right-auto sm:-bottom-3 sm:-left-3" />
      </span>
      {/* The last two columns mirror the rows' price and action columns (sm:gap-x-4, --act), so the day total sits over the prices. */}
      {/* Refined phones: two blocks centred on each other: the small line (day, date, city, and the total at its end) over the title, and the ⋯. */}
      <header
        className={cn(
          "col-start-2 row-start-1 grid grid-cols-[minmax(0,1fr)_auto_var(--act)] items-center gap-x-3 py-4 pr-3 sm:col-start-3 sm:items-start sm:gap-x-4 sm:pt-5 sm:pr-5 sm:pb-0 sm:pl-7",
          slots.refined &&
            "max-sm:col-start-1 max-sm:grid-cols-[minmax(0,1fr)_var(--act)] max-sm:px-4 max-sm:pt-5 max-sm:pb-4",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className={cn(TYPE.meta, "text-(--ink-2)")}>
            <span className="min-w-0 truncate">
              第 {day.day} 天
              {slots.refined && (
                <span className="sm:hidden">
                  ・{day.date} {day.weekday}
                </span>
              )}
              　{day.city}
            </span>
          </p>
          <h2 className={cn(TYPE.day, "mt-0.5")}>
            {onToggle ? (
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                // Refined phones: the 44px hit area comes from padding taken back by a negative margin, so the title keeps its desktop spacing under the small line.
                className={cn(
                  "group/fold inline-flex items-center gap-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust) max-sm:min-h-11",
                  slots.refined &&
                    "max-sm:min-h-0 max-sm:-my-2.5 max-sm:py-2.5",
                )}
              >
                {day.theme}
                <ChevronDown
                  aria-hidden
                  className={cn(
                    "size-4 shrink-0 text-(--ink-2) transition-transform group-hover/fold:text-(--ink)",
                    !open && "-rotate-90",
                  )}
                />
              </button>
            ) : (
              day.theme
            )}
          </h2>
          {slots.ticketBelowTitle?.({ day, trip })}
        </div>
        <span
          className={cn(
            TYPE.body,
            "font-medium sm:pt-5",
            slots.refined && "max-sm:hidden",
          )}
        >
          {formatCost(trip.costOf(day.day))}
        </span>
        <div
          className={cn(
            "flex justify-end sm:pt-3.5",
            slots.refined && "sm:pt-2 lg:pt-3.5",
          )}
        >
          <MoreMenu
            trigger={
              <button
                type="button"
                aria-label={`第 ${day.day} 天的更多動作`}
                className={cn(ON_PAPER_BTN, slots.refined && TOUCH_CIRCLE)}
              >
                <Ellipsis />
              </button>
            }
            contentClassName={MENU.content}
            itemClassName={MENU.item}
            dangerClassName={MENU.danger}
            items={slots.dayMenu?.({ day, trip, items: dayMenu }) ?? dayMenu}
          />
        </div>
      </header>
      {trip.editing?.key === key && (
        <FloatingComposer trip={trip} kind="day" className="top-20 right-6" />
      )}
      {/* Body */}
      <div
        className={cn(
          "relative col-span-2 row-start-3 min-w-0 px-4 pb-5 sm:col-span-1 sm:col-start-3 sm:row-start-2 sm:pr-5 sm:pl-7",
          slots.refined && "max-sm:col-span-1",
        )}
      >
        {/* Single-day summary: one quiet line of facts, separated by space rather than boxes or badges. */}
        {detailed && (
          <dl
            className={cn(
              TYPE.body,
              "mt-3 flex flex-wrap gap-x-6 gap-y-1 text-(--ink-2)",
            )}
          >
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

        {rowsMounted && (
          <div ref={rowsRef}>
            <div className={detailed ? "pt-5" : "pt-1 sm:pt-4"}>
              <DayList
                day={day.day}
                items={list}
                className="border-(--paper-3) sm:border-t"
              >
                {list.map((item, index) => (
                  <Row
                    key={item.id}
                    item={item}
                    day={day}
                    trip={trip}
                    detailed={detailed}
                    leg={
                      index > 0 && (
                        <Leg
                          text={legBetween(list[index - 1], item)}
                          hidden={Boolean(dragging)}
                        />
                      )
                    }
                  />
                ))}
              </DayList>
              {list.length === 0 &&
                (slots.emptyDay ? (
                  slots.emptyDay({ day, trip })
                ) : (
                  <p
                    className={cn(
                      TYPE.body,
                      "mt-4 rounded-xl border border-dashed border-(--paper-3) p-5 text-(--ink-2)",
                    )}
                  >
                    這張票還空著。把其他天的行程拖進來，或從「⋯」請 AI 安排。
                  </p>
                ))}
              {slots.dayFooter?.({ day, trip, detailed })}
              {/* Refined phones: the day's total as a receipt's sum, under the rows it adds up; the rule runs edge to edge. */}
              {slots.refined && (
                <p
                  className={cn(
                    TYPE.meta,
                    "-mx-4 mt-3 flex items-baseline justify-between gap-3 border-t border-dashed border-(--paper-3) px-4 pt-4 text-(--ink-2) sm:hidden",
                  )}
                >
                  當天預估花費
                  <span className={cn(TYPE.body, "font-medium text-(--ink)")}>
                    {formatCost(trip.costOf(day.day))}
                  </span>
                </p>
              )}
            </div>
          </div>
        )}
        {summaryMounted && (
          <div ref={summaryRef}>
            {/* Refined phones, folded: the total closes the summary line, so it stays in view without a receipt. */}
            <p
              className={cn(
                TYPE.body,
                "flex gap-3 pt-3 text-(--ink-2) sm:pt-2",
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                {list.length > 0
                  ? list.map((item) => item.name).join("　›　")
                  : "還沒有安排"}
              </span>
              {slots.refined && (
                <span className="shrink-0 font-medium text-(--ink) sm:hidden">
                  {formatCost(trip.costOf(day.day))}
                </span>
              )}
            </p>
          </div>
        )}
      </div>
    </article>
  );
}

/** How long a ticket dropped where it may not go takes to slide back. */
const RETURN_MS = 200;

type TicketDrag = {
  /** Index of the lifted ticket in its group. */
  from: number;
  /** How far it follows the pointer from its slot (px). */
  dy: number;
  /** Where it would land (index in the group once moved), or null over a place it may not go. */
  to: number | null;
  returning: boolean;
};

/** Where a ticket lands: a line in the gap, on the table. */
function DropLine() {
  // -my-2 cancels the extra flex gap, so the line sits in the gap without moving anything.
  // z-10: above the tickets' punched holes, which reach into the gap.
  return (
    <div aria-hidden className="relative z-10 -my-2 h-0">
      <span className="absolute inset-x-4 -top-0.5 h-1 rounded-full bg-(--on-table)" />
    </div>
  );
}

/** Made-up lodging facts for the mock-up; the real ones would come from Places at view time (never stored). */
const STAY_INFO: Record<
  string,
  { rating: number; checkIn: string; checkOut: string; climate: string }
> = {
  "Hôtel du Lys・拉丁區": {
    rating: 4.3,
    checkIn: "15:00",
    checkOut: "11:00",
    climate: "5 月巴黎：白天約 19°C，偶有陣雨，日落 21:30",
  },
  "Hotel Bologna・比薩車站": {
    rating: 4.1,
    checkIn: "14:00",
    checkOut: "10:30",
    climate: "5 月比薩：白天約 23°C，多半晴朗，日落 20:40",
  },
};

/** The gap between the stay heading and its first ticket (the group's gap-4). */
const STAY_GAP = 16;

/** 「5/10」 plus n days, in the same form. */
function addDays(date: string, n: number) {
  const [month, day] = date.split("/").map(Number);
  const next = new Date(2026, month - 1, day + n);
  return `${next.getMonth() + 1}/${next.getDate()}`;
}

/**
 * The lodging heading. At rest it reads like the old quiet label (plus the stay's
 * dates); on hover or focus it shows 請 AI 調整 and ⋯, and the name opens a card
 * with the hotel's facts. No box around the group: the tickets stay the structure.
 */
function StayHeader({
  lodging,
  nights,
  days,
  trip,
}: {
  lodging: string;
  nights: number;
  days: Day[];
  trip: Trip;
}) {
  const [showCard, setShowCard] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const closeCard = useCallback(() => setShowCard(false), []);
  useDismiss(card, closeCard, showCard);
  const key = `stay-${days[0].id}`;
  const editing = trip.editing?.key === key;
  const slots = useSlots();

  const row = useRef<HTMLDivElement>(null);
  // The ⋯ menu opens over the first ticket, its top-right corner on the ticket's: measured as the trigger is pressed.
  const [menuOffset, setMenuOffset] = useState({ align: 0, side: STAY_GAP });
  const measureMenu = (event: { currentTarget: HTMLElement }) => {
    const box = row.current?.getBoundingClientRect();
    const trigger = event.currentTarget.getBoundingClientRect();
    if (box)
      setMenuOffset({
        align: trigger.right - box.right,
        side: box.bottom - trigger.bottom + STAY_GAP,
      });
  };
  if (nights === 0)
    return (
      <h2 className={cn(TYPE.body, "px-1 text-(--on-table-2)")}>
        最後一天，不過夜
      </h2>
    );

  const info = STAY_INFO[lodging];
  const [name, area] = lodging.split("・");
  const label = `住 ${name} 的 ${nights} 晚`;
  const stayMenu: MenuEntry[] = [
    { label: "看住宿資訊", onSelect: () => setShowCard(true) },
    { label: "換一間住宿（整段）" },
    { label: "多住一晚" },
    { label: "少住一晚" },
    { label: "在 Google 地圖查看" },
    { label: "到 Booking.com 找房" },
    { label: `移除${days[0].city}這段`, danger: true },
  ];
  const reveal =
    editing || showCard
      ? "opacity-100"
      : "opacity-0 transition-opacity group-hover/stay:opacity-100 group-focus-within/stay:opacity-100 pointer-coarse:opacity-100";

  return (
    <div ref={row} className="group/stay relative flex items-center gap-2 px-1">
      <h2 className={cn(TYPE.body, "min-w-0 text-(--on-table-2)")}>
        <button
          type="button"
          data-edit-trigger
          aria-expanded={showCard}
          onClick={() => setShowCard((shown) => !shown)}
          className="rounded-md text-left underline-offset-4 transition-colors max-sm:-my-3 max-sm:py-3 hover:text-(--on-table) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--paper)"
        >
          住 {lodging}
        </button>
        <span className="ml-3">{nights} 晚</span>
      </h2>
      <span className={cn("ml-auto flex", reveal)}>
        <button
          type="button"
          data-edit-trigger
          aria-label={`請 AI 調整${label}`}
          title="請 AI 重新規劃這段"
          onClick={() => trip.openEdit({ key, label })}
          className={cn(ON_TABLE_BTN, "size-8")}
        >
          <NorthStar />
        </button>
        <MoreMenu
          trigger={
            <button
              type="button"
              aria-label={`${name}的更多動作`}
              onPointerDown={measureMenu}
              onKeyDown={measureMenu}
              className={cn(ON_TABLE_BTN, "size-8")}
            >
              <Ellipsis />
            </button>
          }
          contentClassName={MENU.content}
          itemClassName={MENU.item}
          dangerClassName={MENU.danger}
          align="end"
          alignOffset={menuOffset.align}
          sideOffset={menuOffset.side}
          items={
            slots.stayMenu?.({ lodging, days, trip, items: stayMenu }) ??
            stayMenu
          }
        />
      </span>
      {editing && (
        <FloatingComposer
          trip={trip}
          kind="stay"
          className="top-[calc(100%+0.75rem)] right-0"
        />
      )}

      {showCard && (
        <div
          ref={card}
          role="dialog"
          aria-label={`${name}的資訊`}
          className="absolute top-9 left-0 z-30 w-80 rounded-2xl bg-(--paper) p-5 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)"
        >
          <div aria-hidden className="h-28 rounded-xl bg-(--paper-2)" />
          <p className={cn(TYPE.item, "mt-3")}>{name}</p>
          <p
            className={cn(
              TYPE.meta,
              "mt-0.5 flex items-center gap-1 text-(--ink-2)",
            )}
          >
            {area}
            {info && (
              <>
                <span>・</span>
                <Star
                  animated={false}
                  aria-hidden
                  className="size-3 fill-current"
                />
                <span className="sr-only">評分</span>
                {info.rating}
              </>
            )}
          </p>
          {info && (
            <dl
              className={cn(
                TYPE.body,
                "mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5",
              )}
            >
              <dt className="text-(--ink-2)">入住</dt>
              <dd>
                {days[0].date}　{info.checkIn} 後
              </dd>
              <dt className="text-(--ink-2)">退房</dt>
              <dd>
                {addDays(days[0].date, nights)}　{info.checkOut} 前
              </dd>
              <dt className="text-(--ink-2)">氣候</dt>
              <dd>{info.climate}</dd>
            </dl>
          )}
          <p className={cn(TYPE.meta, "mt-4 text-(--ink-2)")}>
            照片、評分來自 Google（候選畫面為示意資料）
          </p>
        </div>
      )}
    </div>
  );
}

function StayBelow({
  lodging,
  days,
  trip,
}: {
  lodging: string;
  days: Day[];
  trip: Trip;
}) {
  const slots = useSlots();
  return slots.stayBelow?.({ lodging, days, trip }) ?? null;
}

/**
 * Lodging as a quiet group heading over the tickets that end at the same place
 * (secondary, not the structure). Tickets can be dragged by their grip, or moved
 * with ↑ / ↓ on it, but only within the group: the nights there don't change.
 */
function StayGroup({
  lodging,
  nights,
  days,
  trip,
  onMove,
  renderTicket,
}: {
  lodging: string;
  nights: number;
  days: Day[];
  trip: Trip;
  /** Indices within the group: the ticket at `from` ends up at `to`. */
  onMove: (from: number, to: number) => void;
  renderTicket: (day: Day, sort: TicketSort) => ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState<TicketDrag>();
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sortable = days.length > 1;

  const lift = (from: number, event: ReactPointerEvent<HTMLButtonElement>) => {
    const section = box.current;
    if (event.button !== 0 || !section) return;
    event.preventDefault();
    clearTimeout(settle.current);
    const tickets = () =>
      Array.from(
        section.querySelectorAll<HTMLElement>(":scope > [data-ticket]"),
      );
    // Where a ticket's slot is on screen, ignoring the offset it is drawn with; measured
    // on every move, so scrolling mid-drag is fine.
    const slotTop = (ticket: HTMLElement) =>
      section.getBoundingClientRect().top +
      ticket.offsetTop -
      section.offsetTop;
    const grab = event.clientY - slotTop(tickets()[from]);
    let to: number | null = null;
    let moved = false;

    const onPointerMove = (move: PointerEvent) => {
      const all = tickets();
      const dy = move.clientY - grab - slotTop(all[from]);
      if (!moved && Math.abs(dy) < CLICK_SLOP) return;
      moved = true;
      const area = section.getBoundingClientRect();
      const inside =
        move.clientX >= area.left &&
        move.clientX <= area.right &&
        move.clientY >= area.top &&
        move.clientY <= area.bottom;
      // Its new place: after every other ticket whose middle is above the pointer.
      to = inside
        ? all.filter((ticket, index) => {
            const rect = ticket.getBoundingClientRect();
            return index !== from && rect.top + rect.height / 2 < move.clientY;
          }).length
        : null;
      setDrag({ from, dy, to, returning: false });
    };
    const stop = (commit: boolean) => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      if (!moved) {
        setDrag(undefined);
        return;
      }
      if (commit && to !== null && to !== from) {
        onMove(from, to);
        setDrag(undefined);
        return;
      }
      // Nowhere it may go (or Esc): slide back to its slot.
      setDrag({ from, dy: 0, to: null, returning: true });
      settle.current = setTimeout(() => setDrag(undefined), RETURN_MS);
    };
    const onPointerUp = () => stop(true);
    const onPointerCancel = () => stop(false);
    const onKeyDown = (key: KeyboardEvent) => {
      if (key.key === "Escape") stop(false);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
  };

  const nudge = (
    from: number,
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    const to =
      event.key === "ArrowUp"
        ? from - 1
        : event.key === "ArrowDown"
          ? from + 1
          : undefined;
    if (to === undefined) return;
    event.preventDefault();
    if (to < 0 || to >= days.length) return;
    const id = days[from].id;
    onMove(from, to);
    // Reordering moves the DOM node, which can drop focus: put it back on the same grip.
    requestAnimationFrame(() =>
      box.current
        ?.querySelector<HTMLElement>(`[data-ticket-grip="${id}"]`)
        ?.focus(),
    );
  };

  // The gap the line goes in, counted in the current order (the lifted ticket still holds its slot).
  const line =
    drag && drag.to !== null && drag.to !== drag.from
      ? drag.to < drag.from
        ? drag.to
        : drag.to + 1
      : undefined;

  return (
    <section ref={box} className="flex flex-col gap-4">
      <StayHeader lodging={lodging} nights={nights} days={days} trip={trip} />
      <StayBelow lodging={lodging} days={days} trip={trip} />
      {days.map((day, index) => {
        const lifted = drag?.from === index;
        return (
          <Fragment key={day.id}>
            {line === index && <DropLine />}
            {renderTicket(day, {
              lifted: lifted && !drag?.returning,
              outside: lifted && !drag?.returning && drag?.to === null,
              style: lifted
                ? {
                    transform: `translateY(${drag.dy}px)`,
                    transition: drag.returning
                      ? `transform ${RETURN_MS}ms ease-out`
                      : "none",
                  }
                : undefined,
              grip: sortable ? (
                <button
                  type="button"
                  data-ticket-grip={day.id}
                  aria-label={`調整第 ${day.day} 天的順序（拖拉或按 ↑ ↓，只能在同一個住宿內移動）`}
                  title="拖拉調整順序"
                  onPointerDown={(event) => lift(index, event)}
                  onKeyDown={(event) => nudge(index, event)}
                  className={cn(
                    ON_PAPER_BTN,
                    "absolute top-1.5 left-1.5 z-10 size-6 cursor-grab touch-none max-sm:hidden",
                    lifted ? "opacity-100" : TICKET_REVEAL,
                  )}
                >
                  <GripVertical />
                </button>
              ) : undefined,
            })}
          </Fragment>
        );
      })}
      {line === days.length && <DropLine />}
    </section>
  );
}

/** Wide enough for contents + a full-width ticket + chat (288 + 800 + 352; the ticket gives up a little of its 768px). */
const WIDE = "(min-width: 1440px)";
/** Three columns, the middle one scrolling on its own (Tailwind's lg). */
const LG = "(min-width: 1024px)";

function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/** What scrolls the tickets: the middle column from lg up, the whole page grid below it. */
function scrollerOf(main: HTMLElement) {
  const { overflowY } = getComputedStyle(main);
  return overflowY === "auto" || overflowY === "scroll"
    ? main
    : scrollParent(main);
}

/**
 * The day whose ticket is at the top of the scrolling area (scroll-spy).
 * Below lg the page grid scrolls, not <main>, so it listens to whichever
 * scrolls, and re-attaches when the layout crosses lg. Scrolled to the very
 * end, the last day counts as in view even if its ticket can't reach the
 * line (phones keep no extra room under it).
 */
function useCurrentDay(
  area: RefObject<HTMLElement | null>,
  days: Day[],
  enabled: boolean,
) {
  const [current, setCurrent] = useState<number>();
  // A day picked from the contents or the strip stays marked until the user scrolls by hand:
  // near the end the page can't bring it to the line, and the end-of-page rule would mark the last day.
  const pinned = useRef<number>(undefined);
  const pin = useCallback((day: number) => {
    pinned.current = day;
    setCurrent(day);
  }, []);
  const wideLayout = useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(LG);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(LG).matches,
    () => true,
  );
  useEffect(() => {
    const main = area.current;
    const scroller = main && scrollerOf(main);
    if (!main || !scroller || !enabled) return;
    const onScroll = () => {
      if (pinned.current !== undefined) return setCurrent(pinned.current);
      const line = scroller.getBoundingClientRect().top + 120;
      let found = days[0]?.day;
      for (const day of days) {
        const ticket = document.getElementById(`v9-day-${day.day}`);
        if (ticket && ticket.getBoundingClientRect().top <= line)
          found = day.day;
      }
      const atEnd =
        scroller.scrollTop > 0 &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      if (atEnd) found = days[days.length - 1]?.day ?? found;
      setCurrent(found);
    };
    const release = () => {
      pinned.current = undefined;
    };
    const inputs = ["wheel", "touchstart", "keydown"] as const;
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    for (const type of inputs)
      scroller.addEventListener(type, release, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      for (const type of inputs) scroller.removeEventListener(type, release);
    };
  }, [area, days, enabled, wideLayout]);
  return [current, pin] as const;
}

/** A day in the contents: jumps to its ticket and takes items dropped on it. */
function NavDay({
  day,
  active,
  onSelect,
}: {
  day: Day;
  active: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDayDrop(day.day);
  return (
    <li ref={setNodeRef}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "location" : undefined}
        className={cn(
          TYPE.body,
          "flex w-full items-baseline gap-2 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-(--paper)",
          active
            ? "bg-(--table-3) text-(--on-table)"
            : "text-(--on-table-2) hover:text-(--on-table)",
          isOver &&
            "bg-(--table-3) text-(--on-table) ring-2 ring-(--on-table-2) ring-inset",
        )}
      >
        <span className="w-9 shrink-0">{day.date}</span>
        <span className="min-w-0 flex-1 truncate">{day.theme}</span>
      </button>
    </li>
  );
}

/**
 * Contents on wide screens: the days grouped by where you sleep, the day in view
 * marked, and every day a drop target so an item can move without scrolling.
 * Same surface as the chat, so the two side panels read as a pair.
 */
function TripNav({
  trip,
  current,
  onSelect,
  onCollapse,
}: {
  trip: Trip;
  current?: number;
  onSelect: (day: number) => void;
  onCollapse: () => void;
}) {
  return (
    <nav
      aria-label="行程目錄"
      className="flex min-h-0 flex-col gap-6 overflow-y-auto border-r border-(--table-3) bg-(--table-2) px-3 py-8 text-(--on-table)"
    >
      <div className="flex items-center justify-between pl-3">
        <p className={cn(TYPE.body, "font-medium")}>目錄</p>
        <button
          type="button"
          aria-label="收起目錄"
          title="收起目錄"
          onClick={onCollapse}
          className={cn(ON_TABLE_BTN, "size-8")}
        >
          <PanelLeft />
        </button>
      </div>
      {stayGroups(trip.days).map((group) => (
        <section
          key={group.days[0].id}
          aria-label={group.nights > 0 ? `住 ${group.lodging}` : "最後一天"}
          className="flex flex-col gap-0.5"
        >
          <h3
            className={cn(
              TYPE.meta,
              "flex items-baseline gap-2 px-3 pb-1 text-(--on-table-2)",
            )}
          >
            <span className="min-w-0 flex-1 truncate">
              {group.nights > 0 ? group.lodging.split("・")[0] : "不過夜"}
            </span>
            {group.nights > 0 && (
              <span className="shrink-0">{group.nights} 晚</span>
            )}
          </h3>
          <ol className="flex flex-col gap-0.5">
            {group.days.map((day) => (
              <NavDay
                key={day.id}
                day={day}
                active={current === day.day}
                onSelect={() => onSelect(day.day)}
              />
            ))}
          </ol>
        </section>
      ))}
    </nav>
  );
}

/** One dot per day: jumps to it and takes items dropped on it. Hover or focus shows the day and its theme. */
function DotDay({
  day,
  active,
  onSelect,
}: {
  day: Day;
  active: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDayDrop(day.day);
  const [dismissed, setDismissed] = useState(false);
  return (
    <li
      ref={setNodeRef}
      className="group/dot relative flex"
      onMouseLeave={() => setDismissed(false)}
      onBlur={() => setDismissed(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setDismissed(true);
      }}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`第 ${day.day} 天：${day.theme}`}
        aria-current={active ? "location" : undefined}
        className="flex size-6 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-(--paper)"
      >
        <span
          className={cn(
            "size-1.5 rounded-full transition-[background-color,scale]",
            active
              ? "bg-(--on-table)"
              : "bg-(--on-table-2)/50 group-hover/dot:scale-150 group-hover/dot:bg-(--on-table-2)",
            isOver && "scale-150 bg-(--on-table)",
          )}
        />
      </button>
      {/* The bridge (pl-2) keeps the tooltip open while the pointer moves onto it. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none invisible absolute top-1/2 left-full z-20 -translate-y-1/2 pl-2 opacity-0 transition-opacity",
          "group-hover/dot:pointer-events-auto group-hover/dot:visible group-hover/dot:opacity-100",
          "group-has-focus-visible/dot:visible group-has-focus-visible/dot:opacity-100",
          dismissed && "hidden",
        )}
      >
        <div className="flex flex-col gap-0.5 rounded-lg bg-(--paper) px-3 py-2 whitespace-nowrap text-(--ink) shadow-xl">
          <span className={cn(TYPE.meta, "text-(--ink-2)")}>
            第 {day.day} 天　{day.date}
          </span>
          <span className={cn(TYPE.body, "font-medium")}>{day.theme}</span>
        </div>
      </div>
    </li>
  );
}

/** The contents folded away: a column of dots, the day in view filled (after the earth-tone mock-up). */
function DayDots({
  days,
  current,
  onSelect,
  className,
}: {
  days: Day[];
  current?: number;
  onSelect: (day: number) => void;
  className?: string;
}) {
  return (
    <nav aria-label="跳到某一天" className={cn("z-20", className)}>
      <ol className="flex flex-col items-center gap-0.5">
        {days.map((day) => (
          <DotDay
            key={day.id}
            day={day}
            active={current === day.day}
            onSelect={() => onSelect(day.day)}
          />
        ))}
      </ol>
    </nav>
  );
}

function StripDay({
  day,
  active,
  onSelect,
}: {
  day: Day;
  active: boolean;
  onSelect: () => void;
}) {
  const slots = useSlots();
  const { setNodeRef, isOver } = useDayDrop(day.day);
  return (
    <li ref={setNodeRef} className="shrink-0">
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "location" : undefined}
        className={cn(
          TYPE.body,
          "inline-flex items-center rounded-full px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-(--paper) max-sm:min-h-11",
          active
            ? "bg-primary text-primary-foreground"
            : "bg-(--table-2) text-(--on-table-2) hover:text-(--on-table)",
          isOver && "ring-2 ring-(--paper)",
        )}
      >
        第 {day.day} 天<span className="ml-1.5 opacity-70">{day.date}</span>
        {slots.stripMark?.({ day, active })}
      </button>
    </li>
  );
}

/** Narrower screens (or contents closed): the days as a strip that stays at the top while scrolling. */
function DateStrip({
  days,
  current,
  onSelect,
  className,
  end,
}: {
  days: Day[];
  current?: number;
  onSelect: (day: number) => void;
  className?: string;
  /** After the last day, inside the same scrolling row. */
  end?: ReactNode;
}) {
  const list = useRef<HTMLOListElement>(null);
  // Keep the day in view on the strip as the page scrolls past it (only the strip moves sideways).
  useEffect(() => {
    const ol = list.current;
    const chip = ol?.querySelector<HTMLElement>("[aria-current]");
    if (!ol || !chip) return;
    const left = chip.offsetLeft - ol.offsetLeft;
    const right = left + chip.offsetWidth;
    if (left >= ol.scrollLeft && right <= ol.scrollLeft + ol.clientWidth)
      return;
    ol.scrollTo({
      left: left - (ol.clientWidth - chip.offsetWidth) / 2,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [current]);
  return (
    <nav
      aria-label="跳到某一天"
      data-sticky-strip
      className={cn(
        "sticky top-0 z-20 -mx-1 -mt-2 bg-(--table) px-1 py-2",
        className,
      )}
    >
      <ol
        ref={list}
        className="relative flex [scrollbar-width:none] gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden"
      >
        {days.map((day) => (
          <StripDay
            key={day.id}
            day={day}
            active={current === day.day}
            onSelect={() => onSelect(day.day)}
          />
        ))}
        {end && <li className="shrink-0">{end}</li>}
      </ol>
    </nav>
  );
}

function DayPicker({
  day,
  active,
  onSelect,
}: {
  day: Day;
  active: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDayDrop(day.day);
  return (
    <button
      ref={setNodeRef}
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        "group flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 transition-colors max-sm:min-h-11",
        active
          ? "bg-primary text-primary-foreground"
          : "bg-(--table-2) text-(--on-table-2) hover:text-(--on-table)",
        isOver && "ring-2 ring-(--paper)",
      )}
    >
      <span className={TYPE.body}>
        第 {day.day} 天<span className="ml-1.5 opacity-70">{day.date}</span>
      </span>
    </button>
  );
}

/** Undo or move notice: keyed per message, so each one gets its own countdown. */
function DockMessage({
  text,
  action,
  onAction,
  onDismiss,
}: {
  text: string;
  action: string;
  onAction: () => void;
  onDismiss: () => void;
}) {
  const handlers = useAutoDismiss(onDismiss);
  return (
    <span role="status" {...handlers} className="flex items-center gap-3">
      <span>{text}</span>
      <button
        type="button"
        onClick={onAction}
        className="-mr-2 rounded-full bg-(--ink) px-4 py-1.5 font-medium text-(--paper) max-sm:min-h-11"
      >
        {action}
      </button>
    </span>
  );
}

/** Delete target while dragging; afterwards, in the same place, the undo offer (or a move notice). */
function Dock({ onShowDay }: { onShowDay: (day: number) => void }) {
  const { setNodeRef, mode, undo, restore, notice, dismiss } = useDeleteDock();
  return (
    // --phone-bar: the height of a bar a phone chat variant pins to the bottom, so the dock clears it.
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(1.5rem+var(--phone-bar,0px))] z-40 flex justify-center px-4">
      <div
        ref={setNodeRef}
        role={mode === "drag" || mode === "over" ? "region" : undefined}
        aria-label={
          mode === "drag" || mode === "over" ? "拖到這裡刪除" : undefined
        }
        className={cn(
          "flex h-14 min-w-72 items-center justify-center gap-3 rounded-full px-5 text-sm shadow-2xl transition-[opacity,scale,background-color] duration-200",
          mode === null
            ? "scale-95 opacity-0"
            : "pointer-events-auto scale-100 opacity-100",
          mode === "over"
            ? "bg-(--rust) text-(--paper)"
            : mode === "drag"
              ? "bg-(--table-2) text-(--on-table) ring-2 ring-(--rust)"
              : "bg-(--paper) text-(--ink)",
        )}
      >
        {mode === "undo" && undo ? (
          <DockMessage
            key={`undo-${undo.id}`}
            text={undo.text ?? `已刪除「${undo.label}」`}
            action="復原"
            onAction={restore}
            onDismiss={dismiss}
          />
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

/**
 * The cost per person, with the daily breakdown always one click away
 * (whether or not the contents are open). The AI button sits in the corner,
 * shown on hover, and opens the same floating composer as the itinerary rows,
 * outside the side panel to its left so it reads as a layer above the page.
 */
export function Budget({
  trip,
  focusDay,
  defaultOpen = false,
  showAi = false,
  className,
}: {
  trip: Trip;
  focusDay?: number;
  /** Start with the daily breakdown open (a panel opened just to see the budget). */
  defaultOpen?: boolean;
  /** Keep the AI button showing instead of revealing it on hover. */
  showAi?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const perPerson = (cost: number) => Math.round(cost / TRIP.partySize);
  const max = Math.max(...trip.days.map((day) => trip.costOf(day.day)), 1);
  const editing = trip.editing?.key === "budget";
  return (
    <section
      aria-label="預估花費"
      className={cn(
        "group/row relative border-b border-(--table-3) px-6 pt-5 pb-4",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-0.5">
          <p className="flex items-baseline gap-1">
            <span className={cn(TYPE.body, "sr-only")}>預估花費每人 </span>
            <span className={TYPE.total}>
              {formatCost(perPerson(trip.total))}
            </span>
            <span className={cn(TYPE.meta, "text-(--on-table-2)")}>/人</span>
          </p>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className={cn(
              TYPE.meta,
              "-ml-2 flex items-center gap-1 rounded-full px-2 py-1.5 max-sm:min-h-11 text-(--on-table-2) transition-colors hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper)",
            )}
          >
            每天明細
            <ChevronDown
              className={cn(
                "size-3.5 transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
        </div>
        <button
          type="button"
          aria-label="請 AI 調整預算"
          title="請 AI 調整預算"
          data-edit-trigger
          aria-expanded={editing}
          onClick={() => trip.openEdit({ key: "budget", label: "預算" })}
          className={cn(
            ON_TABLE_BTN,
            "-mr-2 size-8",
            editing
              ? "bg-(--table-3) text-(--on-table) opacity-100"
              : !showAi && REVEAL,
          )}
        >
          <NorthStar />
        </button>
      </div>
      {/* Wide screens: just left of the side panel, level with the budget. Stacked layouts: under the block. */}
      {editing && (
        <FloatingComposer
          trip={trip}
          kind="budget"
          className="top-full right-4 left-4 mt-1 w-auto lg:top-3 lg:right-full lg:left-auto lg:mt-0 lg:mr-3 lg:w-96"
        />
      )}
      {/* One bar per day in a single tone, scaled to the costliest day. */}
      {open && (
        <dl className={cn(TYPE.meta, "mt-3 flex flex-col gap-2")}>
          {trip.days.map((day) => {
            const current = focusDay === day.day;
            return (
              <div
                key={day.day}
                className="grid grid-cols-[3.25rem_1fr_5.5rem] items-center gap-2.5"
              >
                <dt
                  className={
                    current ? "text-(--on-table)" : "text-(--on-table-2)"
                  }
                >
                  第 {day.day} 天
                </dt>
                <span
                  aria-hidden
                  className="h-1.5 overflow-hidden rounded-full bg-(--table-3)"
                >
                  <span
                    className="block h-full rounded-full bg-(--on-table-2)"
                    style={{ width: `${(trip.costOf(day.day) / max) * 100}%` }}
                  />
                </span>
                <dd
                  className={cn(
                    "text-right",
                    current ? "text-(--on-table)" : "text-(--on-table-2)",
                  )}
                >
                  {formatCost(perPerson(trip.costOf(day.day)))}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}

/** The assistant's turn while it works: the same mark and words as the phone pill. */
function ThinkingLine({ className }: { className?: string }) {
  return (
    <p role="status" className={cn("flex items-center gap-2", className)}>
      <ThinkingStyles />
      <NorthStar aria-hidden className="ai-think-spin size-4 shrink-0" />
      <ThinkingWord />
    </p>
  );
}

/**
 * 「思考中」 with three dots that rise in turn, quietly: they fade a little
 * rather than bounce. Reduced motion leaves the dots still.
 */
export function ThinkingWord() {
  return (
    <span className="inline-flex items-baseline">
      思考中
      <span aria-hidden className="inline-flex w-[1.1em]">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="ai-think-dot"
            style={{ animationDelay: `${dot * 160}ms` }}
          >
            .
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * Keyframes for the thinking state (exploration only: they move to
 * globals.css when this is finalized). The mark turns one full turn quickly
 * and then rests, like most loaders, instead of spinning at a constant speed.
 */
export function ThinkingStyles() {
  return (
    <style>{`
@keyframes ai-think-spin {
  0% { transform: rotate(0deg); }
  45% { transform: rotate(360deg); }
  100% { transform: rotate(360deg); }
}
@keyframes ai-think-dot {
  0%, 60%, 100% { opacity: 0.25; transform: translateY(0); }
  30% { opacity: 1; transform: translateY(-0.12em); }
}
.ai-think-spin { animation: ai-think-spin 1.5s cubic-bezier(0.65, 0, 0.35, 1) infinite; }
.ai-think-dot { display: inline-block; animation: ai-think-dot 1.2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .ai-think-spin { animation-duration: 3s; }
  .ai-think-dot { animation: none; opacity: 0.6; }
}
`}</style>
  );
}

function AssistantTop({ trip }: { trip: Trip }) {
  const slots = useSlots();
  return slots.assistantTop?.({ trip }) ?? null;
}

/** The budget and the chat, as the right-hand panel; the phone chat round reuses it inside its own containers. */
export function Assistant({
  trip,
  focusDay,
  className,
  budget = true,
}: {
  trip: Trip;
  focusDay?: number;
  className?: string;
  /** Off: the chat alone (the budget round moves the budget out of the phone's chat). */
  budget?: boolean;
}) {
  return (
    <aside
      aria-label="預估花費與 AI 助理"
      className={cn(
        "flex flex-col lg:min-h-0 bg-(--table-2) text-(--on-table) xl:border-l xl:border-(--table-3)",
        className,
      )}
    >
      <AssistantTop trip={trip} />
      {budget && <Budget trip={trip} focusDay={focusDay} />}
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 py-5">
        <div className="flex-1" />
        {trip.messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} className="ml-8 self-end text-right">
              {message.context && (
                <p className={cn(TYPE.meta, "mb-1.5 text-(--on-table-2)")}>
                  關於 {message.context}
                </p>
              )}
              <p
                className={cn(
                  TYPE.body,
                  "inline-block rounded-2xl rounded-br-md bg-(--paper) px-4 py-2.5 text-left text-(--ink)",
                )}
              >
                {message.text}
              </p>
            </div>
          ) : (
            <div key={message.id} className="mr-4 flex flex-col gap-3">
              <p className={cn(TYPE.body, "leading-relaxed")}>{message.text}</p>
              {message.replies && (
                <div className="flex flex-wrap gap-2">
                  {QUICK_REPLIES.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      onClick={() => trip.send(reply)}
                      className={cn(
                        TYPE.body,
                        "rounded-full bg-(--table-3) px-3.5 py-1.5 max-sm:min-h-11 transition-colors hover:bg-(--on-table-2)/35 focus-visible:outline-2 focus-visible:outline-(--paper)",
                      )}
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ),
        )}
        {trip.thinking && (
          <ThinkingLine className={cn(TYPE.body, "text-(--on-table-2)")} />
        )}
      </div>
      <div className="px-6 pb-6">
        <ComposerField
          onSubmit={(text) => trip.send(text)}
          className="flex items-end gap-2 rounded-2xl bg-(--table-3) p-3 focus-within:ring-2 focus-within:ring-(--on-table-2)"
          fieldClassName="text-sm placeholder:text-(--on-table-2)"
          buttonClassName="inline-flex size-9 max-sm:size-11 shrink-0 items-center justify-center rounded-full bg-(--paper) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
          button={<ArrowUp />}
        />
      </div>
    </aside>
  );
}

function ViewSwitch({
  view,
  onChange,
}: {
  view: View;
  onChange: (view: View) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="瀏覽方式"
      className="flex rounded-full bg-(--table-2) p-1"
    >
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
            "rounded-full px-4 py-1.5 text-sm transition-colors max-sm:min-h-11",
            view === value
              ? "bg-primary text-primary-foreground"
              : "text-(--on-table-2) hover:text-(--on-table)",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Where the ticket's top lands when brought into view (its scroll-mt-6). */
const TICKET_TOP = 24;
/** How long the one smooth scroll to a ticket takes. */
const JUMP_MS = 450;

/** The element that scrolls the tickets: the middle column on desktop, the whole page grid on phones. */
function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
  }
  return null;
}

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/**
 * One smooth scroll that brings a ticket to the top while tickets around it
 * are still folding. It aims at where the ticket is on every frame rather than
 * where it was at the start, so it lands right however the folds move it.
 * A wheel, touch or key press hands the scroll back to the user.
 */
function chaseScroll(
  scroller: HTMLElement,
  ticket: () => HTMLElement | null,
): () => void {
  const start = scroller.scrollTop;
  const began = performance.now();
  const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
    ? 0
    : JUMP_MS;
  // Below lg the date strip sticks to the top of the same scroller: land under it, not behind it.
  const strip = scroller.querySelector<HTMLElement>("[data-sticky-strip]");
  const covered = strip && strip.offsetParent !== null ? strip.offsetHeight : 0;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of ["wheel", "touchstart", "keydown"] as const)
      scroller.removeEventListener(type, stop);
  };
  const tick = (now: number) => {
    const node = ticket();
    if (!node) return stop();
    const goal =
      scroller.scrollTop +
      node.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      TICKET_TOP -
      covered;
    const end = Math.max(
      0,
      Math.min(goal, scroller.scrollHeight - scroller.clientHeight),
    );
    const progress = duration === 0 ? 1 : Math.min(1, (now - began) / duration);
    scroller.scrollTop = start + (end - start) * easeInOut(progress);
    if (progress < 1) frame = requestAnimationFrame(tick);
    else stop();
  };
  for (const type of ["wheel", "touchstart", "keydown"] as const)
    scroller.addEventListener(type, stop, { passive: true });
  frame = requestAnimationFrame(tick);
  return stop;
}

/**
 * Room under the last ticket, so even the last day can scroll up to where the
 * contents count it as the day in view. Kept as its own block: a site footer
 * can go here later. From lg up only: below it the page ends just past the
 * chat pill, and the scroll-spy counts the end of the page as the last day.
 */
function BottomRoom({ area }: { area: RefObject<HTMLElement | null> }) {
  const room = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const main = area.current;
    if (!main) return;
    const measure = () => {
      if (!window.matchMedia(LG).matches) return setHeight(0);
      const tickets = main.querySelectorAll<HTMLElement>("[data-ticket]");
      const last = tickets[tickets.length - 1];
      const scroller = last && scrollParent(last);
      if (!last || !scroller || !room.current) return setHeight(0);
      // Everything from the last ticket's top to the end of the scroll, minus this room, must still fill the view.
      const below =
        scroller.scrollHeight -
        (scroller.scrollTop +
          last.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top) -
        room.current.offsetHeight;
      setHeight(Math.max(0, scroller.clientHeight - TICKET_TOP - below));
    };
    const resize = new ResizeObserver(measure);
    resize.observe(main);
    if (main.firstElementChild) resize.observe(main.firstElementChild);
    measure();
    return () => resize.disconnect();
  }, [area]);
  return <div ref={room} aria-hidden style={{ height }} />;
}

function Desk({
  trip,
  area,
}: {
  trip: Trip;
  area: RefObject<HTMLElement | null>;
}) {
  const [view, setView] = useState<View>("all");
  const [focus, setFocus] = useState(1);
  // Keyed by the plan's id, so a ticket stays open or closed when it is moved to another day.
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(trip.days.slice(0, 2).map((day) => day.id)),
  );
  const { dragging } = useDragState();
  const draggingDay = dragging
    ? trip.days.find((day) =>
        (trip.items[day.day] ?? []).some((item) => item.id === dragging.id),
      )?.day
    : undefined;
  const focusIndex = Math.max(
    0,
    trip.days.findIndex((day) => day.day === focus),
  );
  const focusDay = trip.days[focusIndex] ?? trip.days[0];
  const shownDay =
    view === "day" && draggingDay !== undefined
      ? (trip.days.find((day) => day.day === draggingDay) ?? focusDay)
      : focusDay;

  const step = (by: -1 | 1) => {
    const next = trip.days[focusIndex + by];
    if (next) setFocus(next.day);
  };
  useArrowKeys(view === "day", step);

  const slots = useSlots();
  const pageMenu: MenuEntry[] = [
    { label: "編輯偏好" },
    { label: "輸出成 PDF" },
    { label: "刪除行程", danger: true },
  ];
  const wide = useWide();
  const [navOpen, setNavOpen] = useState(true);
  const showNav = wide && navOpen;
  const [current, pinDay] = useCurrentDay(area, trip.days, view === "all");
  // Tickets that open or close off screen this time: no animation, nobody would see it.
  const [instant, setInstant] = useState<Set<string>>(() => new Set());
  // A jump in progress: the ticket to land on, and a ticket on screen to hold still while the ones off screen fold.
  const jump = useRef<{ day: number; anchor?: HTMLElement; anchorTop: number }>(
    undefined,
  );
  const stopJump = useRef<() => void>(undefined);
  useEffect(() => () => stopJump.current?.(), []);

  /**
   * Open the day's ticket and bring it to the top in one movement (contents,
   * dots, date strip, the dock's 「查看」). Other tickets stay as they are.
   * Opening off screen happens at once; one smooth scroll follows the ticket
   * to the top.
   */
  const showDay = (day: number) => {
    const id = trip.days.find((entry) => entry.day === day)?.id;
    setFocus(day);
    if (!id || view !== "all") return;
    pinDay(day);
    const main = area.current;
    const box = main?.getBoundingClientRect();
    const onScreen = (node: Element) => {
      const rect = node.getBoundingClientRect();
      const top = Math.max(box?.top ?? 0, 0);
      const bottom = Math.min(box?.bottom ?? innerHeight, innerHeight);
      return rect.bottom > top && rect.top < bottom;
    };
    const next = new Set(open).add(id);
    const changed = trip.days.filter(
      (entry) => next.has(entry.id) !== open.has(entry.id),
    );
    setInstant(
      new Set(
        changed
          .filter(
            (entry) =>
              !onScreen(
                document.getElementById(`v9-day-${entry.day}`) ?? document.body,
              ),
          )
          .map((entry) => entry.id),
      ),
    );
    setOpen(next);
    const anchor = main
      ? Array.from(main.querySelectorAll<HTMLElement>("[data-ticket]")).find(
          onScreen,
        )
      : undefined;
    jump.current = {
      day,
      anchor,
      anchorTop: anchor?.getBoundingClientRect().top ?? 0,
    };
  };

  // After the commit that folded the off-screen tickets (their blocks are already gone):
  // put back the height lost above the view, then scroll once to the ticket.
  useLayoutEffect(() => {
    const pending = jump.current;
    if (!pending) return;
    jump.current = undefined;
    const ticket = () => document.getElementById(`v9-day-${pending.day}`);
    const target = ticket();
    const scroller = target && scrollParent(target);
    if (!target || !scroller) {
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (pending.anchor?.isConnected)
      scroller.scrollTop +=
        pending.anchor.getBoundingClientRect().top - pending.anchorTop;
    stopJump.current?.();
    stopJump.current = chaseScroll(scroller, ticket);
  }, [open]);

  // `instant` describes one change only: any other open or close animates as usual.
  const toggle = (id: string) => {
    setInstant(new Set());
    setOpen((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className={cn(
        "grid min-h-0 flex-1 overflow-y-auto [overflow-anchor:none] lg:overflow-hidden",
        // 18rem contents, 22rem chat.
        showNav
          ? "lg:grid-cols-[18rem_minmax(0,1fr)_22rem]"
          : "lg:grid-cols-[minmax(0,1fr)_22rem]",
      )}
    >
      {showNav && (
        <TripNav
          trip={trip}
          current={view === "all" ? current : focusDay.day}
          onSelect={view === "all" ? showDay : setFocus}
          onCollapse={() => setNavOpen(false)}
        />
      )}
      <div className="relative min-w-0 lg:flex lg:min-h-0 lg:flex-col">
        {/* Contents folded away: no column left behind, only the icon in the top-left corner (where it sat in the contents) and the dots under it. */}
        {wide && !navOpen && (
          <button
            type="button"
            aria-label="展開目錄"
            title="展開目錄"
            onClick={() => setNavOpen(true)}
            className={cn(ON_TABLE_BTN, "absolute top-8 left-3 z-20 size-8")}
          >
            <PanelLeft />
          </button>
        )}
        {view === "all" && !showNav && (
          <DayDots
            days={trip.days}
            current={current}
            onSelect={showDay}
            className="absolute top-20 left-5 hidden lg:block"
          />
        )}
        <main
          ref={area}
          className={cn(
            // Below lg: enough room under the last ticket to clear the chat pill, no more.
            "min-w-0 px-4 pt-8 pb-24 [overflow-anchor:none] lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pb-32",
            showNav ? "md:px-8" : "md:px-10",
          )}
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            {/* Refined phones: the title and ⋯ share one row (no view switch: phones browse all days). */}
            <header
              className={cn(
                "flex flex-wrap items-end justify-between gap-x-6 gap-y-4 text-(--on-table)",
                slots.refined &&
                  "max-sm:flex-nowrap max-sm:items-start max-sm:gap-x-3",
              )}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <h1 className={TYPE.page}>{TRIP.title}</h1>
                  {slots.titleAfter?.({ trip })}
                </div>
                <p className={cn(TYPE.body, "mt-1 text-(--on-table-2)")}>
                  {TRIP.range}　{TRIP.party}　{TRIP.length}
                </p>
                {slots.belowTitle?.({ trip })}
                {slots.titleExtra?.({ trip })}
              </div>
              <div className="flex items-center gap-2">
                {slots.headerActions?.({ trip })}
                <div className={cn(slots.refined && "max-sm:hidden")}>
                  <ViewSwitch view={view} onChange={setView} />
                </div>
                <MoreMenu
                  trigger={
                    <button
                      type="button"
                      aria-label="行程動作"
                      className={ON_TABLE_BTN}
                    >
                      <Ellipsis />
                    </button>
                  }
                  contentClassName={MENU.content}
                  itemClassName={MENU.item}
                  dangerClassName={MENU.danger}
                  items={
                    slots.pageMenu?.({ trip, items: pageMenu }) ?? pageMenu
                  }
                />
              </div>
            </header>

            {/* Phones have no room beside the tickets for the dots: the days stay a strip there. */}
            {view === "all" && !showNav && (
              <DateStrip
                days={trip.days}
                current={current}
                onSelect={showDay}
                className="lg:hidden"
                end={slots.stripEnd?.({ trip })}
              />
            )}
            {view === "all" ? (
              <div className="flex flex-col gap-10">
                {stayGroups(trip.days).map((group) => (
                  <StayGroup
                    key={group.days[0].day}
                    lodging={group.lodging}
                    nights={group.nights}
                    days={group.days}
                    trip={trip}
                    onMove={(from, to) =>
                      trip.moveDay(group.days[from].day, group.days[to].day)
                    }
                    renderTicket={(day, sort) => (
                      <Ticket
                        day={day}
                        trip={trip}
                        open={open.has(day.id) || draggingDay === day.day}
                        instant={instant.has(day.id) && !dragging}
                        onToggle={() => toggle(day.id)}
                        onFocus={() => {
                          setFocus(day.day);
                          setView("day");
                        }}
                        sort={sort}
                      />
                    )}
                  />
                ))}
                {slots.afterTickets?.({ trip })}
                <BottomRoom area={area} />
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                <div
                  role="tablist"
                  aria-label="選一天"
                  className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
                >
                  {trip.days.map((day) => (
                    <DayPicker
                      key={day.day}
                      day={day}
                      active={day.day === shownDay.day}
                      onSelect={() => setFocus(day.day)}
                    />
                  ))}
                </div>
                <Ticket day={shownDay} trip={trip} open detailed />
                <div
                  className={cn(
                    TYPE.body,
                    "flex items-center justify-between text-(--on-table-2)",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    disabled={focusIndex === 0}
                    className="flex items-center gap-1 rounded-full px-3 py-1.5 max-sm:min-h-11 hover:bg-(--table-2) hover:text-(--on-table) disabled:invisible [&_svg]:size-4"
                  >
                    <ChevronLeft />第 {trip.days[focusIndex - 1]?.day} 天
                  </button>
                  <span className={TYPE.meta}>鍵盤 ← → 切換</span>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    disabled={focusIndex === trip.days.length - 1}
                    className="flex items-center gap-1 rounded-full px-3 py-1.5 max-sm:min-h-11 hover:bg-(--table-2) hover:text-(--on-table) disabled:invisible [&_svg]:size-4"
                  >
                    第 {trip.days[focusIndex + 1]?.day} 天
                    <ChevronRight />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
        <Dock onShowDay={showDay} />
      </div>
      <Assistant
        trip={trip}
        focusDay={view === "day" ? shownDay.day : undefined}
        className={cn(slots.phoneAssistant && "max-lg:hidden")}
      />
      {slots.phoneAssistant?.({ trip })}
    </div>
  );
}

/**
 * TOKEN_PALETTE reads the tickets palette's values, which only apply under
 * <html data-palette="tickets">. The design pages' shell sets it, but the
 * round frames render without the shell: the page sets it itself and puts
 * back whatever was there when it leaves.
 */
function useTicketsPalette() {
  // Before paint, so the page never shows a frame in the default colors.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const before = root.dataset.palette;
    root.dataset.palette = "tickets";
    return () => {
      if (before) root.dataset.palette = before;
      else delete root.dataset.palette;
    };
  }, []);
}

/** How long the mock assistant thinks before replying on the refined page. */
const THINK_MS = 2400;

export function TicketsMergedMockup({
  palette = TOKEN_PALETTE,
  slots = {},
}: {
  palette?: TicketsPalette;
  slots?: MergedSlots;
}) {
  // The refined page shows the assistant thinking (the phone pill, the chat), so its replies take a moment.
  const trip = useTrip({ replyMs: slots.refined ? THINK_MS : 0 });
  const area = useRef<HTMLElement>(null);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  useTicketsPalette();
  return (
    <div
      style={
        {
          ...palette,
          fontFamily: "var(--font-c-sans), sans-serif",
        } as CSSProperties
      }
      className={cn(
        sans.variable,
        "flex min-h-0 flex-1 flex-col bg-(--table) text-(--on-table) tabular-nums",
        // The rows' action column (see ROW_GRID): the phone's 44px ⋯, one or two hover icons wider.
        "[--act:2.75rem]",
        slots.refined
          ? slots.onSwap
            ? "lg:[--act:4.25rem]"
            : "lg:[--act:2rem]"
          : slots.onSwap
            ? "sm:[--act:4.25rem]"
            : "sm:[--act:2rem]",
      )}
    >
      <SlotsContext value={slots}>
        <LayerContext value={layer}>
          {slots.pageTop?.({ trip })}
          <TripDnd
            trip={trip}
            area={area}
            renderOverlay={(item) => <Line item={item} />}
          >
            <Desk trip={trip} area={area} />
          </TripDnd>
          {slots.overlay?.({ trip })}
        </LayerContext>
        {/* Overlays are portalled here (layer.tsx): after everything, inside the palette's variables. */}
        <div ref={setLayer} />
      </SlotsContext>
    </div>
  );
}

/** The page full-height, for the comparison board's frames (they render without the design shell). */
export function TicketsMergedFrame({ slots }: { slots?: MergedSlots }) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TicketsMergedMockup slots={slots} />
    </div>
  );
}
