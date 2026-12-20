"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

import { itemLabel } from "../../../mockups/_kit/data";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import type { Trip } from "../../../mockups/_kit/useTrip";
import {
  canMove,
  DayChoices,
  locate,
  MENU,
  PILL,
  Sheet,
  TOUCH_AREA,
  usePhone,
} from "./_shared";

// Variant: a 「選取」 switch under the trip title (phones only) turns every
// row into a checkable item; a bar at the bottom, where the delete dock
// appears, then moves or deletes everything picked at once. Tests whether
// batch actions are worth a mode: a single move costs one extra tap
// (選取 → row → 移到… → day) compared with a per-row entry.
// Out of select mode a tap opens the details as before; drag works in both.
// Rides can't change day (as with drag), so they can't be picked here.

/** The bar sits where the dock appears (bottom-6), one layer under it (z-30 < the dock's z-40) so dragging to delete still works. */
const BAR =
  "pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center px-4";

function SelectBar({
  trip,
  ids,
  onDone,
}: {
  trip: Trip;
  ids: string[];
  onDone: () => void;
}) {
  const [moving, setMoving] = useState(false);
  const days = new Set(ids.map((id) => locate(trip, id)?.day.day));
  // All picked from one day: that day is where they already are.
  const sameDay = days.size === 1 ? [...days][0] : undefined;
  const none = ids.length === 0;

  return (
    <>
      <div className={BAR}>
        <div
          role="toolbar"
          aria-label="選取的項目"
          className="pointer-events-auto flex h-14 min-w-72 items-center gap-1 rounded-full bg-(--paper) pr-2 pl-5 text-sm text-(--ink) shadow-2xl"
        >
          <span role="status" className="mr-auto">
            {none ? "點項目來選取" : `已選 ${ids.length} 項`}
          </span>
          <button
            type="button"
            disabled={none}
            onClick={() => setMoving(true)}
            className={cn(
              PILL,
              "disabled:opacity-40 disabled:hover:bg-transparent",
            )}
          >
            移到…
          </button>
          <button
            type="button"
            disabled={none}
            onClick={() => {
              // One snapshot per call, all taken from the same state: 復原 brings every one back.
              for (const id of ids) trip.removeItem(id);
              onDone();
            }}
            className={cn(
              PILL,
              MENU.danger,
              "disabled:opacity-40 disabled:hover:bg-transparent",
            )}
          >
            刪除
          </button>
        </div>
      </div>
      {moving && (
        <Sheet label="把選取的項目移到哪一天" onClose={() => setMoving(false)}>
          <div className="px-3 pt-2 pb-3">
            <p className="text-base font-medium">移到哪一天？</p>
            <p className="mt-0.5 truncate text-xs text-(--ink-2)">
              {ids.map((id) => itemLabel(trip.findItem(id))).join("、")}
            </p>
          </div>
          <p className={MENU.label}>移到這一天的最後</p>
          <DayChoices
            trip={trip}
            currentDay={sameDay}
            onPick={(next) => {
              for (const id of ids) trip.moveTo(id, next);
              setMoving(false);
              onDone();
            }}
          />
        </Sheet>
      )}
    </>
  );
}

export function MobileSelectMode() {
  const phone = usePhone();
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const active = phone && selecting;
  const done = () => {
    setSelecting(false);
    setPicked([]);
  };
  const toggle = (id: string) =>
    setPicked((list) =>
      list.includes(id) ? list.filter((entry) => entry !== id) : [...list, id],
    );

  // Esc leaves select mode (an open sheet takes Esc first: it closes on keydown before this sees the next one).
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("[aria-modal]"))
        return;
      setSelecting(false);
      setPicked([]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  return (
    <TicketsFrame
      slots={{
        belowTitle: () =>
          phone ? (
            <button
              type="button"
              aria-pressed={selecting}
              onClick={() => (selecting ? done() : setSelecting(true))}
              className={cn(
                "mt-3 inline-flex min-h-11 items-center rounded-full px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-(--paper)",
                selecting
                  ? "bg-(--paper) font-medium text-(--ink)"
                  : "bg-(--table-2) text-(--on-table-2) hover:text-(--on-table)",
              )}
            >
              {selecting ? "完成" : "選取"}
            </button>
          ) : null,
        onRowOpen: ({ item }) => {
          if (!active || !canMove(item)) return false;
          toggle(item.id);
          return true;
        },
        rowActions: ({ item }) => {
          if (!active || !canMove(item)) return null;
          const on = picked.includes(item.id);
          return (
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-label={`選取「${itemLabel(item)}」`}
              onClick={() => toggle(item.id)}
              className={cn(
                TOUCH_AREA,
                "mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust)",
                on
                  ? "bg-(--ink) text-(--paper) ring-(--ink)"
                  : "text-transparent ring-(--paper-3)",
              )}
            >
              ✓
            </button>
          );
        },
        overlay: ({ trip }) => {
          if (!active) return null;
          // Drop picks that left the trip some other way (dragged to the dock).
          const ids = picked.filter(
            (id) => locate(trip, id) && !trip.leaving.has(id),
          );
          return <SelectBar trip={trip} ids={ids} onDone={done} />;
        },
      }}
    />
  );
}
