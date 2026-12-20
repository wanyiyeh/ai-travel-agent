"use client";

import { ArrowLeftRight } from "pulsoicon-react/icons/arrow-left-right";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { cn } from "@/lib/utils";

import {
  formatCost,
  formatMinutes,
  itemLabel,
  type Day,
  type Item,
} from "../../../mockups/_kit/data";
import { Star, X } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import type { MergedSlots } from "../converge/TicketsMerged";
import {
  SIMILAR_MEALS,
  SIMILAR_STAYS,
  SIMILAR_STOPS,
  type Candidate,
} from "../data";

// Pieces every detail-candidates variant shares: the candidate data and its
// batches, the facts a candidate shows, the swap itself, and focus handling.
// The look is copied from the tickets mock-up (its constants are not
// exported), so the variants differ in structure only, never in style.

/** The mock-up's type scale; nothing else sets a font size. */
export const TYPE = {
  day: "text-lg font-bold",
  item: "text-base font-medium",
  body: "text-sm",
  meta: "text-xs",
};

export const ON_PAPER_BTN =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink-2) transition-colors hover:bg-(--paper-2) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) [&_svg]:size-4";
export const ON_TABLE_BTN =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-(--on-table-2) transition-colors hover:bg-(--table-3) hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4";
/** The floating composer's suggestion chips, on the dark surface. */
export const TABLE_CHIP =
  "inline-flex items-center max-sm:min-h-11 rounded-full bg-(--table-3) px-3 py-1.5 text-xs text-(--on-table) transition-colors hover:bg-(--on-table-2)/35 focus-visible:outline-2 focus-visible:outline-(--paper)";
// Chips grow to 44px tall on phones: they are the panels' main controls there.
/** The same chip on paper: the menu's highlight tone at rest, one step darker on hover. */
export const PAPER_CHIP =
  "inline-flex items-center max-sm:min-h-11 rounded-full bg-(--paper-2) px-3 py-1.5 text-xs text-(--ink) transition-colors hover:bg-(--paper-3) focus-visible:outline-2 focus-visible:outline-(--rust)";
/** Paper popovers: the stay info card's surface. */
export const PAPER_CARD =
  "rounded-2xl bg-(--paper) text-(--ink) shadow-2xl ring-1 ring-(--paper-3)";

export type SwapKind = "stop" | "meal" | "stay";

/** What a panel is open for: one row, or one stay (every night of it). */
export type SwapTarget =
  | {
      kind: "stop" | "meal";
      key: string;
      item: Item;
      day: Day;
      returnTo: HTMLElement | null;
    }
  | {
      kind: "stay";
      key: string;
      lodging: string;
      days: Day[];
      returnTo: HTMLElement | null;
    };

export const VERB: Record<SwapKind, string> = {
  stop: "換一個",
  meal: "換一家",
  stay: "換一間",
};
export const NOUN: Record<SwapKind, string> = {
  stop: "景點",
  meal: "餐廳",
  stay: "住宿",
};
const EMPTY: Record<SwapKind, string> = {
  stop: "附近找不到可選的景點。",
  meal: "附近找不到可選的餐廳。",
  stay: "附近找不到可選的住宿。",
};

/** Transit rows have no swap: the flight or train is fixed by the tickets. */
export function swapKindOf(item: Item): "stop" | "meal" | undefined {
  return item.kind === "transit" ? undefined : item.kind;
}

export function itemTarget(
  item: Item,
  day: Day,
  returnTo: HTMLElement | null,
): SwapTarget | undefined {
  const kind = swapKindOf(item);
  return kind && { kind, key: `item-${item.id}`, item, day, returnTo };
}

export function stayTarget(
  lodging: string,
  days: Day[],
  returnTo: HTMLElement | null,
): SwapTarget {
  return { kind: "stay", key: `stay-${lodging}`, lodging, days, returnTo };
}

/** The stay's ⋯ button, so focus can go back there after a panel opened from its menu closes. */
export function stayMenuTrigger(lodging: string) {
  const label = `${lodging.split("・")[0]}的更多動作`;
  return (
    Array.from(
      document.querySelectorAll<HTMLElement>("button[aria-label]"),
    ).find((button) => button.getAttribute("aria-label") === label) ?? null
  );
}

/** The stay menu with 「換一間住宿（整段）」 wired to `open`; every other entry stays as the mock-up made it. */
export function withStaySwap<
  T extends { label: string; onSelect?: () => void },
>(items: T[], open: () => void): T[] {
  return items.map((entry) =>
    entry.label === "換一間住宿（整段）" ? { ...entry, onSelect: open } : entry,
  );
}

/** The label the composer uses for a target, so 「請 AI 幫我挑」 opens the same composer the row's AI button does. */
export function aiTarget(target: SwapTarget) {
  if (target.kind === "stay") {
    const nights = target.days.length;
    return {
      key: `stay-${target.days[0].id}`,
      label: `住 ${target.lodging.split("・")[0]} 的 ${nights} 晚`,
    };
  }
  return {
    key: target.key,
    label: `第 ${target.day.day} 天・${itemLabel(target.item)}`,
  };
}

export function targetName(target: SwapTarget) {
  return target.kind === "stay"
    ? target.lodging.split("・")[0]
    : itemLabel(target.item);
}

/** How many candidates show at once. */
const BATCH = 3;

export type Shown = Candidate & { lodging?: string };

function poolFor(kind: SwapKind): Shown[] {
  return kind === "stop"
    ? SIMILAR_STOPS
    : kind === "meal"
      ? SIMILAR_MEALS
      : SIMILAR_STAYS;
}

/**
 * Everything that could replace the target, in `order`. Places already in the
 * trip (including the one being replaced) never show.
 */
export function candidateList(
  trip: Trip,
  target: SwapTarget,
  order: (list: Shown[]) => Shown[] = (list) => list,
) {
  const taken =
    target.kind === "stay"
      ? new Set(trip.days.map((day) => day.lodging))
      : new Set(
          Object.values(trip.items)
            .flat()
            .map((item) => item.name),
        );
  return order(
    poolFor(target.kind).filter(
      (candidate) =>
        !taken.has(
          target.kind === "stay" ? (candidate.lodging ?? "") : candidate.name,
        ),
    ),
  );
}

/** Batch `batch` (from 0) of a list; empty once every batch has been shown. */
export function batchOf(list: Shown[], batch: number) {
  return list.slice(batch * BATCH, batch * BATCH + BATCH);
}

export function emptyText(target: SwapTarget) {
  return EMPTY[target.kind];
}

/**
 * The candidates a batch at a time. 換一批 steps through the batches; past the
 * last one the panel says nothing is left and offers to start over. Key the
 * panel by target so a new target starts at batch one.
 */
export function useBatches(trip: Trip, target: SwapTarget) {
  const [batch, setBatch] = useState(0);
  const list = candidateList(trip, target);
  const shown = batchOf(list, batch);
  return {
    shown,
    /** Nothing left to show: either none at all, or every batch has been seen. */
    empty: shown.length === 0,
    emptyText: EMPTY[target.kind],
    more: () => setBatch((value) => value + 1),
    /** Batch one again, after the last one. */
    restart: () => setBatch(0),
    canRestart: list.length > 0,
  };
}

/** The previous and next rows of the same day: what a replacement has to fit between. */
export function neighbours(trip: Trip, target: SwapTarget) {
  if (target.kind === "stay") return {};
  const list = trip.items[target.day.day] ?? [];
  const index = list.findIndex((entry) => entry.id === target.item.id);
  return {
    prev: index > 0 ? list[index - 1] : undefined,
    next: index >= 0 ? list[index + 1] : undefined,
  };
}

/** 「和下一站同在左岸」 when a candidate shares an area with its neighbours: the quickest read on whether it fits the route. */
export function fitNote(
  candidate: Shown,
  around: { prev?: Item; next?: Item },
) {
  if (!candidate.area) return undefined;
  if (around.prev?.area === candidate.area)
    return `和前一站同在${candidate.area}`;
  if (around.next?.area === candidate.area)
    return `和下一站同在${candidate.area}`;
  return undefined;
}

/** Put the candidate in the row's slot. Returns the new row's id (the old one is gone). */
export function swapItem(trip: Trip, item: Item, candidate: Shown) {
  const id = `${candidate.id}@${item.id}`;
  trip.replaceItem(item.id, {
    id,
    kind: candidate.kind,
    minutes: candidate.minutes,
    name: candidate.name,
    cost: candidate.cost,
    rating: candidate.rating,
    area: candidate.area,
    // The candidates carry no meal type: a lunch stays a lunch.
    mealType: item.kind === "meal" ? item.mealType : undefined,
  });
  return id;
}

export function swap(trip: Trip, target: SwapTarget, candidate: Shown) {
  if (target.kind === "stay") {
    if (candidate.lodging)
      trip.replaceLodging(target.lodging, candidate.lodging);
    return undefined;
  }
  return swapItem(trip, target.item, candidate);
}

/** Where focus goes when a panel closes: its trigger, or the trigger on the row that took the old one's place. */
export function focusBack(target: SwapTarget, pickedId?: string) {
  if (target.returnTo?.isConnected) return target.returnTo;
  if (pickedId)
    return document.querySelector<HTMLElement>(`[data-swap-for="${pickedId}"]`);
  return target.kind === "stay" ? stayMenuTrigger(target.lodging) : null;
}

/**
 * Focus moves into the panel when it mounts and back out when it unmounts.
 * Two frames' wait: a Radix menu hands focus back to its own trigger after an
 * item is chosen, and the panel must win that.
 */
export function usePanelFocus(
  panel: RefObject<HTMLElement | null>,
  restore: () => HTMLElement | null | undefined,
) {
  const latest = useRef(restore);
  useEffect(() => {
    latest.current = restore;
  });
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const node = panel.current;
        (
          node?.querySelector<HTMLElement>("[data-autofocus]") ??
          node?.querySelector<HTMLElement>("button, [tabindex='0']")
        )?.focus();
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      // After the commit that swapped the row, so its new trigger exists.
      requestAnimationFrame(() => latest.current()?.focus());
    };
  }, [panel]);
}

/** Esc closes (for panels that stay put on outside clicks). */
export function useEscape(onClose: () => void) {
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") latest.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

/**
 * The row's 換一個 / 換一家 button, in the hover actions before the AI button.
 * Text on wider screens; on phones only the icon, with its hit area grown to
 * 44px around it (the row has the room, the column doesn't).
 */
export function SwapButton({
  item,
  active,
  onOpen,
}: {
  item: Item;
  active: boolean;
  onOpen: (button: HTMLElement) => void;
}) {
  const kind = swapKindOf(item);
  if (!kind) return null;
  return (
    <button
      type="button"
      data-swap-for={item.id}
      aria-expanded={active}
      aria-label={`${VERB[kind]}：${itemLabel(item)}`}
      title={`${VERB[kind]}（看附近的${NOUN[kind]}）`}
      onClick={(event) => onOpen(event.currentTarget)}
      className={cn(
        TYPE.meta,
        "relative mr-0.5 inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-(--paper) px-2.5 font-medium text-(--ink-2) transition-colors hover:bg-(--paper-2) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) [&_svg]:size-3.5",
        "max-sm:w-7 max-sm:justify-center max-sm:px-0 max-sm:after:absolute max-sm:after:-inset-2",
        active && "bg-(--paper-2) text-(--ink)",
      )}
    >
      <ArrowLeftRight aria-hidden />
      <span className="max-sm:sr-only">{VERB[kind]}</span>
    </button>
  );
}

/** ★ 4.6 as the rows show it. */
export function Rating({ value }: { value?: number }) {
  if (value === undefined) return null;
  return (
    <>
      <Star
        aria-hidden
        solid
        animated={false}
        className="mr-0.5 inline-block size-3 -translate-y-px"
      />
      <span className="sr-only">評分 </span>
      {value.toFixed(1)}
    </>
  );
}

/** ★ 4.6・NT$800・停留 1 小時 30 分 (stays: price per night). */
export function Facts({
  candidate,
  kind,
  className,
}: {
  candidate: Shown;
  kind: SwapKind;
  className?: string;
}) {
  return (
    <p className={cn(TYPE.meta, "whitespace-nowrap", className)}>
      <Rating value={candidate.rating} />・
      {kind === "stay"
        ? `${formatCost(candidate.cost)}/晚`
        : formatCost(candidate.cost)}
      {kind !== "stay" && <>・停留 {formatMinutes(candidate.minutes)}</>}
    </p>
  );
}

/** 「距原地點 12 分」 plus, when it applies, the area it shares with a neighbour. */
export function Away({
  candidate,
  around,
  strong,
  className,
}: {
  candidate: Shown;
  around: { prev?: Item; next?: Item };
  strong: string;
  className?: string;
}) {
  const fit = fitNote(candidate, around);
  return (
    <p className={cn(TYPE.meta, className)}>
      距原地點 {candidate.away} 分
      {fit && (
        <>
          ・<span className={cn("font-medium", strong)}>{fit}</span>
        </>
      )}
    </p>
  );
}

/** One line of route: the stops a replacement sits between, so the choice can be judged in place. */
export function RouteLine({
  trip,
  target,
  className,
}: {
  trip: Trip;
  target: SwapTarget;
  className?: string;
}) {
  if (target.kind === "stay") {
    const first = target.days[0];
    const last = target.days.at(-1) ?? first;
    return (
      <p className={cn(TYPE.meta, className)}>
        第 {first.day}
        {last.day !== first.day && `–${last.day}`} 天・{target.days.length}{" "}
        晚，整段一起換
      </p>
    );
  }
  const { prev, next } = neighbours(trip, target);
  return (
    <p className={cn(TYPE.meta, "flex flex-wrap gap-x-3", className)}>
      <span>
        前一站　
        {prev
          ? `${prev.name}${prev.area ? `（${prev.area}）` : ""}`
          : "當天開始"}
      </span>
      <span>
        下一站　
        {next
          ? `${next.name}${next.area ? `（${next.area}）` : ""}`
          : "當天結束"}
      </span>
    </p>
  );
}

/** A panel's top line: what is being replaced, and a close button. */
export function PanelHeader({
  title,
  onClose,
  tone,
  children,
}: {
  title: string;
  onClose: () => void;
  tone: "paper" | "table";
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className={cn(TYPE.body, "font-medium")}>{title}</p>
        {children}
      </div>
      <button
        type="button"
        aria-label="關閉候選"
        title="關閉（Esc）"
        onClick={onClose}
        className={cn(
          tone === "paper" ? ON_PAPER_BTN : ON_TABLE_BTN,
          "-mt-1 -mr-1 size-8 max-sm:size-11",
        )}
      >
        <X />
      </button>
    </div>
  );
}

/** The plain block that stands in for a photo (as on the stay info card). */
export function Photo({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("shrink-0 rounded-lg bg-(--paper-2)", className)}
    />
  );
}

/**
 * A layer over the right-hand panel on wide screens (the assistant column is
 * 22rem from lg up) and a bottom sheet below that, where the assistant sits
 * under the tickets and would be out of reach. The sheet leaves the top of the
 * screen to the ticket, with the row being replaced scrolled up into it.
 */
export function SidePanel({
  panel,
  label,
  tone,
  children,
}: {
  panel: RefObject<HTMLDivElement | null>;
  label: string;
  tone: "paper" | "table";
  children: ReactNode;
}) {
  return (
    <>
      {/* Phones and tablets: dims the page behind the sheet; a press on it closes (useDismiss). */}
      <div
        aria-hidden
        className="fixed inset-0 z-40 bg-(--table)/40 lg:hidden"
      />
      <div
        ref={panel}
        role="dialog"
        aria-label={label}
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[65dvh] flex-col rounded-t-2xl shadow-2xl lg:inset-y-0 lg:right-0 lg:left-auto lg:max-h-none lg:w-[22rem] lg:rounded-none",
          tone === "paper"
            ? "bg-(--paper) text-(--ink)"
            : "bg-(--table-2) text-(--on-table) lg:border-l lg:border-(--table-3)",
        )}
      >
        {children}
      </div>
    </>
  );
}

/** Below lg the sheet covers the lower part of the screen: bring the row up into the part left open. */
export function revealRow(button: HTMLElement | null) {
  if (!button || matchMedia("(min-width: 1024px)").matches) return;
  button.closest("li")?.scrollIntoView({
    block: "start",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
  });
}

/** Marks the row being replaced while its candidates are open elsewhere (rendered in rowBelow; the row's li is the anchor). */
export function RowMark() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 -right-2 -left-2 rounded-xl ring-2 ring-(--rust)"
    />
  );
}

/** The slots a variant fills besides its entry (shared by the original page and the converged one). */
export type CandidateSlots = Pick<
  MergedSlots,
  "rowBelow" | "stayMenu" | "stayBelow" | "overlay"
>;
