"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import {
  formatCost,
  formatMinutes,
  itemLabel,
  MEAL_LABEL,
  type Day,
  type Item,
} from "../../../mockups/_kit/data";
import type { MenuStyle } from "../../../mockups/_kit/ui";
import type { EditTarget, Trip } from "../../../mockups/_kit/useTrip";
import { InLayer } from "../converge/layer";

// Shared pieces for the detail-mobile-actions round: how a variant tells a
// phone from a desktop, the sheet every variant opens, the day picker and a
// stand-in for the item details. The look is copied from the tickets mock-up
// (its MENU, buttons and dialogs); only the interaction varies per variant.

/**
 * Phones and other touch screens get the tap patterns; mice keep the mock-up
 * exactly as it is. Narrow windows count too, so a desktop browser resized to
 * phone width (or the board's 375 frame) shows the phone pattern.
 */
const PHONE_QUERY = "(max-width: 639px), (pointer: coarse)";

export function usePhone() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(PHONE_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(PHONE_QUERY).matches,
    // The server has no screen: render the desktop pattern, which adds nothing.
    () => false,
  );
}

/**
 * Below lg the page has no right-hand panel and no room beside a row: panels
 * that open from a row (the candidate lists) become bottom sheets there.
 */
const COMPACT_QUERY = "(max-width: 1023px), (pointer: coarse)";

export function useCompact() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(COMPACT_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(COMPACT_QUERY).matches,
    () => false,
  );
}

/** Same as the mock-up's MENU, with rows tall enough for a finger (44px). */
export const MENU: MenuStyle = {
  content:
    "min-w-48 rounded-xl bg-(--paper) p-1 text-(--ink) shadow-2xl ring-1 ring-(--paper-3)",
  item: "flex min-h-11 cursor-default items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none data-highlighted:bg-(--paper-2) data-disabled:opacity-40 data-[state=open]:bg-(--paper-2)",
  danger: "text-(--rust)",
  separator: "my-1 h-px bg-(--paper-3)",
  label: "px-3 pt-1.5 pb-1 text-xs text-(--ink-2)",
};

/** The mock-up's round icon button on paper. */
export const ON_PAPER_BTN =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink-2) transition-colors hover:bg-(--paper-2) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) [&_svg]:size-4";

/**
 * Grows a small round button's hit area to 44px without changing how it looks
 * or how much room it takes in the row (the row's action column is only 2rem).
 */
export const TOUCH_AREA =
  "relative after:absolute after:-inset-2 after:content-['']";

/** A row inside a sheet: MENU's item, as a real button. */
export const SHEET_ITEM =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors outline-none hover:bg-(--paper-2) focus-visible:bg-(--paper-2) disabled:opacity-40 disabled:hover:bg-transparent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-(--ink-2)";

/** Pill button on paper (the mock-up's 關閉 / dock action). */
export const PILL =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors hover:bg-(--paper-2) focus-visible:outline-2 focus-visible:outline-(--rust) [&_svg]:size-4";

/** 景點 / 早餐 / 午餐 / 晚餐 / 交通, as on the row. */
export function kindLabel(item: Item) {
  if (item.kind === "transit") return "交通";
  if (item.kind === "meal" && item.mealType) return MEAL_LABEL[item.mealType];
  return "景點";
}

/** The floating composer's target for a row: must match the row's own key and label so the composer opens under it. */
export function editTarget(item: Item, day: Day): EditTarget {
  return {
    key: `item-${item.id}`,
    label: `第 ${day.day} 天・${itemLabel(item)}`,
  };
}

/** Rides can't be dragged to another day (dnd.tsx disables them), so the tap patterns don't offer it either. */
export const canMove = (item: Item) => item.kind !== "transit";

/** Where an item is now: it may have moved since a sheet opened. */
export function locate(
  trip: Trip,
  id: string,
): { item: Item; day: Day } | undefined {
  for (const day of trip.days) {
    const item = (trip.items[day.day] ?? []).find((entry) => entry.id === id);
    if (item) return { item, day };
  }
  return undefined;
}

const FOCUSABLE =
  "button:not([disabled]), [href], textarea, input, [tabindex]:not([tabindex='-1'])";

/**
 * A bottom sheet over the page, the full width of phones and tablets. Esc and the backdrop close it; Tab stays
 * inside; focus goes to its first button whenever `step` changes and back to
 * what had it when it closes. The backdrop closes on click, not on press: a
 * press would unmount it and let the click land on the row underneath.
 */
export function Sheet({
  label,
  step,
  onClose,
  children,
}: {
  label: string;
  step?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        latestClose.current();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const nodes = Array.from(
        panel.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const inside = panel.current.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !inside)
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    panel.current
      ?.querySelector<HTMLElement>(FOCUSABLE)
      ?.focus({ preventScroll: true });
  }, [step]);

  return (
    <InLayer>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-(--table)/70"
        // The layer sits inside a ticket in the React tree: keep its click from reaching the ticket, which would fold it.
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <div
          ref={panel}
          role="dialog"
          aria-modal
          aria-label={label}
          onClick={(event) => event.stopPropagation()}
          className="max-h-[85dvh] w-full overflow-y-auto lg:max-w-md overscroll-contain rounded-t-2xl bg-(--paper) px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-(--ink) shadow-2xl ring-1 ring-(--paper-3) transition-transform duration-200 motion-reduce:transition-none starting:translate-y-full"
        >
          {children}
        </div>
      </div>
    </InLayer>
  );
}

/** The item a sheet is about: name on top, day, time and kind under it. */
export function SheetHeader({
  item,
  day,
  before,
}: {
  item: Item;
  day: Day;
  before?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1 px-3 pt-2 pb-3">
      {before}
      <div className="min-w-0">
        <p className="truncate text-base font-medium">{item.name}</p>
        <p className="mt-0.5 text-xs text-(--ink-2)">
          第 {day.day} 天・{item.time}・{kindLabel(item)}
        </p>
      </div>
    </div>
  );
}

/**
 * Every day with its date and theme, the current one disabled. Picking one
 * moves the item to the end of that day, like dropping it on the date strip.
 */
export function DayChoices({
  trip,
  currentDay,
  onPick,
}: {
  trip: Trip;
  currentDay?: number;
  onPick: (day: number) => void;
}) {
  return (
    <ul className="flex flex-col">
      {trip.days.map((day) => {
        const here = day.day === currentDay;
        return (
          <li key={day.id}>
            <button
              type="button"
              disabled={here}
              onClick={() => onPick(day.day)}
              className={SHEET_ITEM}
            >
              <span className="w-12 shrink-0 text-(--ink-2)">
                第 {day.day} 天
              </span>
              <span className="w-9 shrink-0 text-(--ink-2)">{day.date}</span>
              <span className="min-w-0 flex-1 truncate">{day.theme}</span>
              {here && (
                <span className="shrink-0 text-xs text-(--ink-2)">目前</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Stand-in for the item details (their form is still open, brief.md): the
 * facts the row already has, plus the note and area the single-day view shows.
 */
export function ItemFacts({ item }: { item: Item }) {
  return (
    <div className="px-3 pb-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-(--ink-2)">停留</dt>
        <dd>{formatMinutes(item.minutes)}</dd>
        <dt className="text-(--ink-2)">花費</dt>
        <dd>{formatCost(item.cost)}</dd>
        {item.area && (
          <>
            <dt className="text-(--ink-2)">區域</dt>
            <dd>{item.area}</dd>
          </>
        )}
      </dl>
      {item.note && (
        <p className="mt-3 max-w-prose text-sm leading-relaxed text-(--ink-2)">
          {item.note}
        </p>
      )}
      <p className="mt-3 text-xs text-(--ink-2)">
        詳情的形式還沒決定，這裡先列出項目上已有的資料。
      </p>
    </div>
  );
}
