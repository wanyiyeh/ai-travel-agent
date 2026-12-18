"use client";

// Plus and Search are not in the mock-up's icon list; importing them here
// keeps this round from touching the shared kit (the package lacks "use
// client", which this module provides).
import { Plus } from "pulsoicon-react/icons/plus";
import { Search } from "pulsoicon-react/icons/search";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils";

import { formatMinutes, type Day, type Item } from "../../../mockups/_kit/data";
import { NorthStar, Star } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { SEARCHABLE } from "../data";

// Shared pieces for the detail-add-stop round (user story 2.6: type a place's
// name to add a stop the AI didn't schedule). Every variant uses the same
// search field, match list, error line and AI chip, so the board compares
// only where the entry lives and which pattern opens it. The look is copied
// from the tickets mock-up (ON_PAPER_BTN, MENU rows, the composer's chips).

export type Place = Omit<Item, "time">;

/** Where the piece sits: on a ticket (paper) or in a floating composer (the table's dark surface). */
export type Tone = "paper" | "table";

export const NOT_FOUND = "找不到這個景點，換個名稱試試";

/** Copied from the mock-up's TYPE scale, which is not exported. */
export const TYPE = {
  item: "text-base font-medium",
  body: "text-sm",
  meta: "text-xs",
};

/** The mock-up's round icon button on paper (not exported there). */
export const ON_PAPER_BTN =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-(--ink-2) transition-colors hover:bg-(--paper-2) hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) [&_svg]:size-4";

/** The floating composer's frame (FloatingComposer in the mock-up). */
export const COMPOSER_BOX =
  "rounded-2xl bg-(--table-2) p-3 text-(--on-table) shadow-2xl ring-1 ring-(--table-3)";

/**
 * Clicks on a ticket's plain surface open or close it. Our panels are plain
 * surfaces too (padding, labels), so they keep their clicks to themselves.
 */
export const keepClick = (event: ReactMouseEvent) => event.stopPropagation();

/** Places findable by name in the day's city; matched anywhere in the name, case ignored (Latin names). */
export function searchPlaces(city: string, query: string): Place[] {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  return (SEARCHABLE[city] ?? []).filter((place) =>
    place.name.toLowerCase().includes(text),
  );
}

let added = 0;

/**
 * Add a place to a day, at the end or before the item at `index`. Goes
 * through trip.addItem so the dock offers 「已加入「X」・復原」; a position
 * other than the end is a second, chained update that moves it there (復原
 * still restores the state before the add). Every add gets its own id, so the
 * same place can go on two days without colliding keys.
 */
export function addPlace(trip: Trip, day: Day, place: Place, index?: number) {
  const id = `${place.id}-add-${++added}`;
  trip.addItem(day.day, { ...place, id });
  if (index === undefined) return;
  trip.setItems((all) => {
    const list = all[day.day] ?? [];
    const item = list.find((entry) => entry.id === id);
    if (!item || index >= list.length - 1) return all;
    const rest = list.filter((entry) => entry.id !== id);
    return {
      ...all,
      [day.day]: [...rest.slice(0, index), item, ...rest.slice(index)],
    };
  });
}

/** Ask the chat for more places near the day; the reply shows in the AI panel, not on the ticket. */
export function askNearby(
  trip: Trip,
  day: Day,
  text = "這天附近還有什麼值得加的？",
) {
  trip.send(text, `第 ${day.day} 天：${day.theme}`);
}

const TONES: Record<
  Tone,
  {
    field: string;
    option: string;
    active: string;
    meta: string;
    error: string;
    add: string;
  }
> = {
  paper: {
    field:
      "bg-(--paper-2) text-(--ink) placeholder:text-(--ink-2) focus-within:outline-2 focus-within:outline-(--rust)",
    option: "text-(--ink)",
    active: "bg-(--paper-2)",
    meta: "text-(--ink-2)",
    error: "text-(--rust)",
    add: "text-(--ink-2)",
  },
  table: {
    field:
      "bg-(--table-3) text-(--on-table) placeholder:text-(--on-table-2) focus-within:outline-2 focus-within:outline-(--on-table-2)",
    option: "text-(--on-table)",
    active: "bg-(--table-3)",
    meta: "text-(--on-table-2)",
    error: "text-(--paper)",
    add: "text-(--on-table-2)",
  },
};

/**
 * The name field with its live matches (a combobox). Typing filters the
 * day's city; ↑ / ↓ move through the matches, Enter adds the highlighted one
 * (the first by default), Esc closes. Nothing matching shows the error line.
 * A match already on this day is listed but can't be added twice.
 */
export function PlaceSearch({
  day,
  trip,
  tone = "paper",
  index,
  onClose,
  onAdded,
  placeholder = "輸入景點名稱，例如「美術館」",
  label,
  autoFocus = true,
}: {
  day: Day;
  trip: Trip;
  tone?: Tone;
  /** Insert before this item; omitted, the place goes last. */
  index?: number;
  onClose: () => void;
  onAdded?: (place: Place) => void;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const colors = TONES[tone];
  const matches = searchPlaces(day.city, query);
  const onDay = new Set((trip.items[day.day] ?? []).map((item) => item.name));
  const notFound = query.trim() !== "" && matches.length === 0;
  const current = Math.min(active, Math.max(0, matches.length - 1));
  // A field the user just asked for: focusing it is the point of the click.
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const pick = (place: Place) => {
    if (onDay.has(place.name)) return;
    addPlace(trip, day, place, index);
    setQuery("");
    onAdded?.(place);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    // Keep keys away from the ticket and the drag sensors around it.
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown" && matches.length > 0) {
      event.preventDefault();
      setActive((current + 1) % matches.length);
    } else if (event.key === "ArrowUp" && matches.length > 0) {
      event.preventDefault();
      setActive((current - 1 + matches.length) % matches.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches[current]) pick(matches[current]);
    }
  };

  return (
    <div onClick={keepClick}>
      <label
        className={cn(
          TYPE.body,
          "flex min-h-11 items-center gap-2 rounded-lg px-3 sm:min-h-10",
          colors.field,
        )}
      >
        <Search
          aria-hidden
          animated={false}
          className={cn("size-4 shrink-0", colors.meta)}
        />
        <span className="sr-only">
          {label ?? `用名稱加景點到第 ${day.day} 天`}
        </span>
        <input
          ref={input}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-activedescendant={
            matches.length > 0 ? `${listId}-${current}` : undefined
          }
          aria-autocomplete="list"
          aria-invalid={notFound || undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          // 16px on phones so iOS doesn't zoom into the field.
          className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm"
        />
      </label>
      <ul
        id={listId}
        role="listbox"
        aria-label={`符合「${query.trim()}」的景點`}
        className={cn("flex flex-col", matches.length > 0 && "mt-1")}
      >
        {matches.map((place, position) => {
          const already = onDay.has(place.name);
          return (
            <li
              key={place.id}
              id={`${listId}-${position}`}
              role="option"
              aria-selected={position === current}
              aria-disabled={already || undefined}
              // Keep focus in the field, so Enter and ↑ / ↓ keep working after a click.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(position)}
              onClick={() => pick(place)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 sm:min-h-10",
                colors.option,
                position === current && !already && colors.active,
                already && "cursor-default opacity-50",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className={cn(TYPE.body, "block truncate font-medium")}>
                  {place.name}
                </span>
                <span className={cn(TYPE.meta, "block truncate", colors.meta)}>
                  {place.area}
                  {place.rating !== undefined && (
                    <>
                      ・
                      <Star
                        aria-hidden
                        solid
                        animated={false}
                        className="mr-0.5 inline-block size-3 -translate-y-px"
                      />
                      {place.rating.toFixed(1)}
                    </>
                  )}
                  ・{formatMinutes(place.minutes)}
                </span>
              </span>
              <span
                className={cn(
                  TYPE.meta,
                  "flex shrink-0 items-center gap-1",
                  colors.add,
                )}
              >
                {already ? (
                  "已在這天"
                ) : (
                  <>
                    <Plus aria-hidden animated={false} className="size-3.5" />
                    加入
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {/* Shown as soon as nothing matches; a live region, so screen readers hear it too. */}
      <p
        role="status"
        className={cn(
          TYPE.meta,
          "px-3",
          colors.error,
          notFound ? "mt-2" : "sr-only",
        )}
      >
        {notFound ? NOT_FOUND : ""}
      </p>
    </div>
  );
}

/**
 * Asking the AI, as opposed to adding yourself: always the NorthStar icon
 * (the mock-up's AI mark) on a pill, and the result lands in the chat.
 */
export function AiChip({
  tone = "paper",
  onClick,
  children,
}: {
  tone?: Tone;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        TYPE.meta,
        "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors sm:min-h-0 [&_svg]:size-3.5",
        tone === "paper"
          ? "bg-(--paper-2) text-(--ink) hover:bg-(--paper-3) focus-visible:outline-2 focus-visible:outline-(--rust)"
          : "bg-(--table-3) text-(--on-table) hover:bg-(--on-table-2)/35 focus-visible:outline-2 focus-visible:outline-(--paper)",
      )}
    >
      <NorthStar aria-hidden />
      {children}
    </button>
  );
}

/** Said after an AI chip: where the answer will show up, since it is not on the ticket. */
export function SentNote({
  tone = "paper",
  className,
}: {
  tone?: Tone;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn(
        TYPE.meta,
        tone === "paper" ? "text-(--ink-2)" : "text-(--on-table-2)",
        className,
      )}
    >
      已請 AI 助理推薦，回覆在對話裡。
    </p>
  );
}

/**
 * The quiet last row of a ticket: aligned with the rows' name column (the
 * rows' 3rem time column plus gap), no box, ink-2 until hovered.
 */
export function AddRow({
  onClick,
  children = "加景點",
  className,
  refocus = false,
}: {
  onClick: () => void;
  children?: ReactNode;
  className?: string;
  /** Take focus when shown: the field it opened was just closed with Esc or 完成, so keyboard users land back here. */
  refocus?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (refocus) button.current?.focus();
  }, [refocus]);
  return (
    <button
      ref={button}
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        TYPE.body,
        "group/add flex min-h-11 w-full items-center gap-x-3 rounded-lg text-left text-(--ink-2) transition-colors hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust) sm:gap-x-4",
        className,
      )}
    >
      <span aria-hidden className="flex w-12 shrink-0 justify-start">
        <span className="inline-flex size-6 items-center justify-center rounded-full border border-dashed border-(--paper-3) transition-colors group-hover/add:border-(--ink-2) [&_svg]:size-3.5">
          <Plus animated={false} />
        </span>
      </span>
      {children}
    </button>
  );
}

/** The empty ticket: the mock-up's dashed box, with the round's entry inside instead of the 「從 ⋯ 請 AI 安排」 hint. */
export function EmptyBox({ children }: { children: ReactNode }) {
  return (
    <div
      onClick={keepClick}
      className="mt-4 rounded-xl border border-dashed border-(--paper-3) p-4 sm:p-5"
    >
      <p className={cn(TYPE.body, "text-(--ink-2)")}>
        這張票還空著。輸入名稱加景點，或請 AI 安排。
      </p>
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** The day's items (the footer hides itself on an empty day: the empty box holds the entry there). */
export const itemsOf = (trip: Trip, day: Day) => trip.items[day.day] ?? [];
