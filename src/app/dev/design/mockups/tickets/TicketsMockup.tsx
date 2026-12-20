"use client";

import { Noto_Sans_TC } from "next/font/google";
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
} from "../_kit/data";
import {
  DayList,
  TripDnd,
  useDayDrop,
  useDeleteDock,
  useDragState,
  useTripItem,
} from "../_kit/dnd";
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
} from "../_kit/icons";
import {
  ComposerField,
  MoreMenu,
  useArrowKeys,
  useAutoDismiss,
  useDismiss,
  type MenuStyle,
} from "../_kit/ui";
import { FOLD_MS, useTrip, type Trip } from "../_kit/useTrip";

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
// Latin, in a small scale (see TYPE). No mono:
// in this layout it read as decoration, not as a label.
// Icons: only the day's ⋯ and fold arrow, send, and the day stepper are
// always visible; row actions appear on hover or focus.
// Dark: birch tickets read as objects on the oak.

const sans = Noto_Sans_TC({
  weight: ["400", "500", "600", "700"],
  preload: false,
  variable: "--font-c-sans",
});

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
  "--ink-2": "#6F5E4C",
  "--on-table": "#EFE4D2",
  "--on-table-2": "#B7A38B",
  "--rust": "#9C4322",
};

/**
 * The type scale. Nothing else sets a font size. The day title is a step
 * smaller and heavier than the 20px semibold it started at (design review).
 */
const TYPE = {
  page: "text-2xl font-semibold tracking-tight",
  day: "text-lg font-bold",
  item: "text-base font-medium",
  body: "text-sm",
  meta: "text-xs",
};

const ON_PAPER_BTN =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink-2) transition-colors hover:bg-(--paper-2) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) [&_svg]:size-4";
const ON_TABLE_BTN =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-(--on-table-2) transition-colors hover:bg-(--table-3) hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4";
/** Hidden until the row is hovered or focused; always shown on touch screens. */
// Keyboard focus only (focus-visible): a row keeps plain focus after a mouse drag, and that must not keep its grip and AI button showing.
const REVEAL =
  "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 pointer-coarse:opacity-100";

const MENU: MenuStyle = {
  content:
    "min-w-48 rounded-xl bg-(--paper) p-1 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)",
  item: "flex cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--paper-2) data-disabled:opacity-40 data-[state=open]:bg-(--paper-2)",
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
export type TicketsSlots = {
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
};

const SlotsContext = createContext<TicketsSlots>({});
const useSlots = () => useContext(SlotsContext);

/** 景點 / 早餐 / 午餐 / 晚餐 / 交通: the first word of the line under the name. */
function kindLabel(item: Item) {
  if (item.kind === "transit") return "交通";
  if (item.kind === "meal" && item.mealType) return MEAL_LABEL[item.mealType];
  return "景點";
}

/** Three tones on paper (sights, meals, rides), dark enough for 12px text (AA on --paper). */
const KIND_TONE: Record<Item["kind"], string> = {
  stop: "#4F5B36",
  meal: "#8A5418",
  transit: "#3D5D67",
};

/**
 * One column grid shared by every row (and the drag overlay), so time, name,
 * duration and price line up across rows (the layout picked as 集大成 on
 * /dev/design/mockups/items). Phones fold duration and price under the name.
 */
const ROW_GRID =
  "grid grid-cols-[3rem_minmax(0,1fr)_2rem] items-center gap-x-3 sm:grid-cols-[3rem_minmax(0,1fr)_5.5rem_4.75rem_2rem] sm:gap-x-4";

function Cells({
  item,
  detailed = false,
  actions,
}: {
  item: Item;
  detailed?: boolean;
  actions?: ReactNode;
}) {
  return (
    <>
      <span className={cn(TYPE.body, "text-(--ink-2)")}>{item.time}</span>
      <div className="min-w-0">
        <p className={cn(TYPE.item, "truncate")}>{item.name}</p>
        <p className={cn(TYPE.meta, "mt-0.5 text-(--ink-2)")}>
          <span style={{ color: KIND_TONE[item.kind] }} className="font-medium">
            {kindLabel(item)}
          </span>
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
            ・{formatMinutes(item.minutes)}・{formatCost(item.cost)}
          </span>
        </p>
      </div>
      <span
        className={cn(TYPE.meta, "hidden text-right text-(--ink-2) sm:block")}
      >
        {formatMinutes(item.minutes)}
      </span>
      <span
        className={cn(TYPE.meta, "hidden text-right text-(--ink-2) sm:block")}
      >
        {formatCost(item.cost)}
      </span>
      <div className="flex justify-end">{actions}</div>
      {/* Single-day detail: a second row under the name that spans the name, duration and price columns. */}
      {detailed && (item.note || item.area) && (
        <div className="col-start-2 sm:col-end-5">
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
function legBetween(from: Item, to: Item) {
  if (from.kind === "transit" || to.kind === "transit") return "計程車 25 分";
  if (from.area && from.area === to.area)
    return `步行 ${6 + (from.id.charCodeAt(1) % 6)} 分`;
  return `地鐵 ${15 + (to.id.charCodeAt(1) % 8)} 分`;
}

/**
 * The rule between two rows. The way between them shows in its middle only
 * while the rule (a 16px target) or the row above it is hovered; touch screens
 * always show it. Hidden while anything is being dragged: the order is in flux.
 */
function Leg({ text, hidden }: { text: string; hidden: boolean }) {
  return (
    <li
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
          "absolute left-1/2 -translate-x-1/2 bg-(--paper) px-2 text-(--ink-2) opacity-0 transition-opacity group-hover/leg:opacity-100 pointer-coarse:opacity-100 [[data-row]:hover+li_&]:opacity-100",
        )}
      >
        {text}
      </span>
    </li>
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
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-(--table)/70 p-6"
      onClick={onClose}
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
              "rounded-full px-4 py-1.5 font-medium transition-colors hover:bg-(--paper-2) focus-visible:outline-2 focus-visible:outline-(--rust)",
            )}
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
    <div
      className={cn(
        ROW_GRID,
        "w-[40rem] max-w-[85vw] rounded-xl bg-(--paper) px-4 py-3 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)",
      )}
    >
      <Cells item={item} />
    </div>
  );
}

/** What the floating composer is about; picks its suggested requests. */
type EditKind = "day" | "stop" | "meal" | "stay" | "budget";

/** Common requests offered under the floating composer, one set per kind of target. */
const EDIT_SUGGESTIONS: Record<EditKind, string[]> = {
  day: ["放慢節奏", "加入室內行程", "換個區域玩", "早點結束"],
  stop: ["換一個類似的景點", "縮短停留時間", "改到別天", "找更便宜的"],
  meal: ["換一家餐廳", "找在地特色", "預算低一點", "離上個景點近一點"],
  stay: ["換一間住宿", "找更便宜的", "離車站近一點", "多住一晚"],
  budget: [
    "壓低總花費",
    "餐費省一點",
    "住宿可以升級",
    "每人控制在 NT$ 20,000 內",
  ],
};

function FloatingComposer({
  trip,
  kind,
  className,
}: {
  trip: Trip;
  kind: EditKind;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useDismiss(box, trip.closeEdit, Boolean(trip.editing));
  if (!trip.editing) return null;
  return (
    <div
      ref={box}
      role="dialog"
      aria-label={`請 AI 調整：${trip.editing.label}`}
      className={cn(
        "absolute z-30 w-full max-w-md rounded-2xl bg-(--table-2) p-3 text-(--on-table) shadow-2xl ring-1 ring-(--table-3)",
        className,
      )}
    >
      <ComposerField
        autoFocus
        placeholder={`想怎麼調整「${trip.editing.label}」？`}
        onSubmit={trip.sendEdit}
        className="flex items-end gap-2"
        fieldClassName="text-sm placeholder:text-(--on-table-2)"
        buttonClassName="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--paper) text-(--ink) disabled:opacity-40 [&_svg]:size-4"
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
              "rounded-full bg-(--table-3) px-3 py-1.5 text-(--on-table) transition-colors hover:bg-(--on-table-2)/35 focus-visible:outline-2 focus-visible:outline-(--paper)",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const stop = (event: { stopPropagation: () => void }) =>
  event.stopPropagation();

function Row({
  item,
  day,
  trip,
  detailed,
}: {
  item: Item;
  day: Day;
  trip: Trip;
  detailed: boolean;
}) {
  const { rowRef, rowStyle, foldRef, handleProps, isDragging } = useTripItem(
    item,
    { gap: 0 },
  );
  const [showDetail, setShowDetail] = useState(false);
  const slots = useSlots();
  const open = (event: ReactMouseEvent | ReactKeyboardEvent) => {
    if (!slots.onRowOpen?.({ item, day, trip, event })) setShowDetail(true);
  };
  const key = `item-${item.id}`;
  const label = `第 ${day.day} 天・${itemLabel(item)}`;
  const editing = trip.editing?.key === key;
  // The whole row is the drag handle. Enter opens the details instead of picking the row up; Space still picks it up.
  const {
    onKeyDown: dragKey,
    ref: activatorRef,
    ...drag
  } = (handleProps ?? {}) as Record<string, unknown> & {
    onKeyDown?: (event: ReactKeyboardEvent) => void;
    ref?: (node: HTMLElement | null) => void;
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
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
        <div
          {...drag}
          ref={activatorRef}
          tabIndex={0}
          role="button"
          aria-roledescription="可點擊查看詳情、可拖拉的行程項目"
          aria-label={label}
          onKeyDown={onKeyDown}
          onClick={open}
          className={cn(
            ROW_GRID,
            "group/row relative cursor-pointer outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust)",
            detailed ? "py-4" : "py-3",
            isDragging && "opacity-30",
          )}
        >
          {/* A hint only: the whole row drags. It sits in the margin, so the time column lines up with the day title above it. */}
          {handleProps && (
            <span
              aria-hidden
              className={cn(
                "absolute top-1/2 -left-7 flex size-5 -translate-y-1/2 items-center justify-center text-(--ink-2) max-sm:-left-6 [&_svg]:size-4",
                REVEAL,
              )}
            >
              <GripVertical />
            </span>
          )}
          <Cells
            item={item}
            detailed={detailed}
            actions={
              <span
                className={cn("flex", editing ? "opacity-100" : REVEAL)}
                onPointerDown={stop}
                onKeyDown={stop}
                onClick={stop}
              >
                {slots.rowActions?.({ item, day, trip })}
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
      {slots.rowBelow?.({ item, day, trip })}
      {editing && (
        <FloatingComposer
          trip={trip}
          kind={item.kind === "meal" ? "meal" : "stop"}
          className="top-full right-0 mt-1"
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
      className={cn(
        "group/ticket relative flex scroll-mt-6 rounded-2xl bg-(--paper) text-(--ink) shadow-[0_24px_40px_-28px_rgba(0,0,0,0.8)]",
        onToggle && "cursor-pointer",
        sort?.lifted && "z-20 cursor-grabbing shadow-2xl",
        sort?.outside && "opacity-70",
      )}
    >
      {sort?.grip}
      {/* Stub: the date the way it reads on a ticket. */}
      <div className="flex w-20 shrink-0 flex-col items-center gap-3 px-2 py-5 sm:w-24">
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
      {/* Perforation */}
      <span
        aria-hidden
        className="relative w-0 border-l-2 border-dashed border-(--paper-3)"
      >
        <span className="absolute -top-3 -left-3 size-6 rounded-full bg-(--table)" />
        <span className="absolute -bottom-3 -left-3 size-6 rounded-full bg-(--table)" />
      </span>
      {/* Body */}
      <div className="relative min-w-0 flex-1 py-5 pr-4 pl-5 sm:pr-5 sm:pl-7">
        {/* The last two columns mirror the rows' price and action columns (sm:gap-x-4, 2rem), so the day total sits over the prices. */}
        <header className="grid grid-cols-[minmax(0,1fr)_auto_2rem] items-start gap-x-3 sm:gap-x-4">
          <div className="min-w-0 flex-1">
            <p className={cn(TYPE.meta, "text-(--ink-2)")}>
              第 {day.day} 天　{day.city}
            </p>
            <h2 className={cn(TYPE.day, "mt-0.5")}>
              {onToggle ? (
                <button
                  type="button"
                  onClick={onToggle}
                  aria-expanded={open}
                  className="group/fold inline-flex items-center gap-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust)"
                >
                  {day.theme}
                  <ChevronDown
                    aria-hidden
                    className={cn(
                      "size-4 text-(--ink-2) transition-transform group-hover/fold:text-(--ink)",
                      !open && "-rotate-90",
                    )}
                  />
                </button>
              ) : (
                day.theme
              )}
            </h2>
          </div>
          <span className={cn(TYPE.body, "pt-5 font-medium")}>
            {formatCost(trip.costOf(day.day))}
          </span>
          <div className="flex justify-end pt-3.5">
            <MoreMenu
              trigger={
                <button
                  type="button"
                  aria-label={`第 ${day.day} 天的更多動作`}
                  className={ON_PAPER_BTN}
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
            <div className={detailed ? "pt-5" : "pt-4"}>
              <DayList
                day={day.day}
                items={list}
                className="border-t border-(--paper-3)"
              >
                {list.map((item, index) => (
                  <Fragment key={item.id}>
                    {index > 0 && (
                      <Leg
                        text={legBetween(list[index - 1], item)}
                        hidden={Boolean(dragging)}
                      />
                    )}
                    <Row
                      item={item}
                      day={day}
                      trip={trip}
                      detailed={detailed}
                    />
                  </Fragment>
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
            </div>
          </div>
        )}
        {summaryMounted && (
          <div ref={summaryRef}>
            <p className={cn(TYPE.body, "truncate pt-2 text-(--ink-2)")}>
              {list.length > 0
                ? list.map((item) => item.name).join("　›　")
                : "還沒有安排"}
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
          className="rounded-md text-left underline-offset-4 transition-colors hover:text-(--on-table) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--paper)"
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
                    "absolute top-1.5 left-1.5 z-10 size-6 cursor-grab touch-none",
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

/** The day whose ticket is at the top of the scrolling area (scroll-spy). */
function useCurrentDay(
  area: RefObject<HTMLElement | null>,
  days: Day[],
  enabled: boolean,
) {
  const [current, setCurrent] = useState<number>();
  useEffect(() => {
    const main = area.current;
    if (!main || !enabled) return;
    const onScroll = () => {
      const line = main.getBoundingClientRect().top + 120;
      let found = days[0]?.day;
      for (const day of days) {
        const ticket = document.getElementById(`v9-day-${day.day}`);
        if (ticket && ticket.getBoundingClientRect().top <= line)
          found = day.day;
      }
      setCurrent(found);
    };
    onScroll();
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, [area, days, enabled]);
  return current;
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
        className="flex size-3.5 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-(--paper)"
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
          <span className={cn(TYPE.body, "font-semibold")}>{day.theme}</span>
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
  const { setNodeRef, isOver } = useDayDrop(day.day);
  return (
    <li ref={setNodeRef} className="shrink-0">
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "location" : undefined}
        className={cn(
          TYPE.body,
          "rounded-full px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-(--paper)",
          active
            ? "bg-(--paper) text-(--ink)"
            : "bg-(--table-2) text-(--on-table-2) hover:text-(--on-table)",
          isOver && "ring-2 ring-(--paper)",
        )}
      >
        第 {day.day} 天<span className="ml-1.5 opacity-70">{day.date}</span>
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
}: {
  days: Day[];
  current?: number;
  onSelect: (day: number) => void;
  className?: string;
}) {
  return (
    <nav
      aria-label="跳到某一天"
      className={cn(
        "sticky top-0 z-20 -mx-1 -mt-2 bg-(--table) px-1 py-2",
        className,
      )}
    >
      <ol className="flex gap-1.5 overflow-x-auto">
        {days.map((day) => (
          <StripDay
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
        "group flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 transition-colors",
        active
          ? "bg-(--paper) text-(--ink)"
          : "bg-(--table-2) text-(--on-table-2) hover:text-(--on-table)",
        isOver && "ring-2 ring-(--paper)",
      )}
    >
      <span className={TYPE.body}>
        第 {day.day} 天
        <span className="ml-1.5 text-(--ink-2) group-aria-[selected=false]:text-(--on-table-2)">
          {day.date}
        </span>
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
        className="-mr-2 rounded-full bg-(--ink) px-4 py-1.5 font-medium text-(--paper)"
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
    <div className="pointer-events-none absolute inset-x-0 bottom-6 z-40 flex justify-center px-4">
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
function Budget({ trip, focusDay }: { trip: Trip; focusDay?: number }) {
  const [open, setOpen] = useState(false);
  const perPerson = (cost: number) => Math.round(cost / TRIP.partySize);
  const max = Math.max(...trip.days.map((day) => trip.costOf(day.day)), 1);
  const editing = trip.editing?.key === "budget";
  return (
    <section
      aria-label="預估花費"
      className="group/row relative border-b border-(--table-3) px-6 pt-5 pb-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-0.5">
          <p className="flex items-baseline gap-1">
            <span className="sr-only">預估花費每人 </span>
            <span className="text-xl font-semibold">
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
              "-ml-2 flex items-center gap-1 rounded-full px-2 py-1.5 text-(--on-table-2) transition-colors hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper)",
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
            editing ? "bg-(--table-3) text-(--on-table) opacity-100" : REVEAL,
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

function AssistantTop({ trip }: { trip: Trip }) {
  const slots = useSlots();
  return slots.assistantTop?.({ trip }) ?? null;
}

function Assistant({ trip, focusDay }: { trip: Trip; focusDay?: number }) {
  return (
    <aside
      aria-label="預估花費與 AI 助理"
      className="flex flex-col lg:min-h-0 bg-(--table-2) text-(--on-table) xl:border-l xl:border-(--table-3)"
    >
      <AssistantTop trip={trip} />
      <Budget trip={trip} focusDay={focusDay} />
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
                        "rounded-full bg-(--table-3) px-3.5 py-1.5 transition-colors hover:bg-(--on-table-2)/35 focus-visible:outline-2 focus-visible:outline-(--paper)",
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
            "rounded-full px-4 py-1.5 text-sm transition-colors",
            view === value
              ? "bg-(--paper) text-(--ink)"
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
      TICKET_TOP;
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
 * can go here later.
 */
function BottomRoom({ area }: { area: RefObject<HTMLElement | null> }) {
  const room = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const main = area.current;
    if (!main) return;
    const measure = () => {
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
  const current = useCurrentDay(area, trip.days, view === "all");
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
            "min-w-0 px-4 pt-8 pb-32 [overflow-anchor:none] lg:flex-1 lg:overflow-y-auto lg:overscroll-contain",
            showNav ? "md:px-8" : "md:px-10",
          )}
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 text-(--on-table)">
              <div>
                <h1 className={TYPE.page}>{TRIP.title}</h1>
                <p className={cn(TYPE.body, "mt-1 text-(--on-table-2)")}>
                  {TRIP.range}　{TRIP.party}　{TRIP.length}
                </p>
                {slots.belowTitle?.({ trip })}
              </div>
              <div className="flex items-center gap-2">
                <ViewSwitch view={view} onChange={setView} />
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
                    className="flex items-center gap-1 rounded-full px-3 py-1.5 hover:bg-(--table-2) hover:text-(--on-table) disabled:invisible [&_svg]:size-4"
                  >
                    <ChevronLeft />第 {trip.days[focusIndex - 1]?.day} 天
                  </button>
                  <span className={TYPE.meta}>鍵盤 ← → 切換</span>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    disabled={focusIndex === trip.days.length - 1}
                    className="flex items-center gap-1 rounded-full px-3 py-1.5 hover:bg-(--table-2) hover:text-(--on-table) disabled:invisible [&_svg]:size-4"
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
      />
    </div>
  );
}

export function TicketsMockup({
  palette = OAK_PALETTE,
  slots = {},
}: {
  palette?: TicketsPalette;
  slots?: TicketsSlots;
}) {
  const trip = useTrip();
  const area = useRef<HTMLElement>(null);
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
      )}
    >
      <SlotsContext value={slots}>
        {slots.pageTop?.({ trip })}
        <TripDnd
          trip={trip}
          area={area}
          renderOverlay={(item) => <Line item={item} />}
        >
          <Desk trip={trip} area={area} />
        </TripDnd>
        {slots.overlay?.({ trip })}
      </SlotsContext>
    </div>
  );
}

/** The mock-up as a full page, for the comparison board's frames (they render without the design shell). */
export function TicketsFrame({ slots }: { slots?: TicketsSlots }) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TicketsMockup slots={slots} />
    </div>
  );
}
