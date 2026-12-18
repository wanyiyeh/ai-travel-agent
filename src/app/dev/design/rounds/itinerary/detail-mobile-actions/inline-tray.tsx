"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import type { Day, Item } from "../../../mockups/_kit/data";
import { useDragState } from "../../../mockups/_kit/dnd";
import { NorthStar } from "../../../mockups/_kit/icons";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import type { Trip } from "../../../mockups/_kit/useTrip";
import {
  canMove,
  DayChoices,
  editTarget,
  ItemFacts,
  MENU,
  PILL,
  usePhone,
} from "./_shared";

// Variant: on phones a tap on a row opens a tray right under it, inside the
// ticket, with 詳情 / 移到別天 / 請 AI 調整 / 刪除. Nothing floats over the page:
// the actions sit next to the thing they act on and the rest of the day stays
// readable. 移到別天 and 詳情 replace the tray's buttons in place.
//
// Instead of swipe-to-reveal: every row is a dnd-kit PointerSensor handle that
// starts a drag after 4px of travel in any direction, so a horizontal swipe
// would pick the row up. Telling the two apart needs an axis lock or a delay
// on the sensor (dnd.tsx), which would also change desktop drag. The tray
// keeps the same "actions live on the row" idea without a gesture.

type Mode = "actions" | "move" | "detail";

const TRAY_BTN =
  "flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-(--paper-2) px-3 text-sm transition-colors hover:bg-(--paper-3) focus-visible:outline-2 focus-visible:outline-(--rust) [&_svg]:size-4";

function Tray({
  item,
  day,
  trip,
  mode,
  setMode,
  onClose,
}: {
  item: Item;
  day: Day;
  trip: Trip;
  mode: Mode;
  setMode: (mode: Mode) => void;
  onClose: () => void;
}) {
  const { dragging } = useDragState();
  const box = useRef<HTMLDivElement>(null);
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) =>
      event.key === "Escape" && latestClose.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Keyboard users land on the tray's first button each time its content changes.
  useEffect(() => {
    box.current
      ?.querySelector<HTMLElement>("button:not([disabled])")
      ?.focus({ preventScroll: true });
  }, [mode]);

  // The order is in flux while anything is dragged: the tray steps aside and comes back after the drop.
  if (dragging) return null;

  return (
    <div
      ref={box}
      role="group"
      aria-label={`「${item.name}」的動作`}
      className="pb-3"
    >
      {mode === "actions" && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setMode("detail")}
            className={TRAY_BTN}
          >
            詳情
          </button>
          {canMove(item) && (
            <button
              type="button"
              onClick={() => setMode("move")}
              className={TRAY_BTN}
            >
              移到別天
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              trip.openEdit(editTarget(item, day));
            }}
            className={TRAY_BTN}
          >
            <NorthStar />請 AI 調整
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              trip.removeItem(item.id);
            }}
            className={cn(TRAY_BTN, MENU.danger)}
          >
            刪除
          </button>
        </div>
      )}
      {mode === "move" && (
        <div className="rounded-xl bg-(--paper-2) p-1">
          <div className="flex items-center justify-between">
            <p className={MENU.label}>移到這一天的最後</p>
            <button
              type="button"
              onClick={() => setMode("actions")}
              className={cn(PILL, "hover:bg-(--paper-3)")}
            >
              取消
            </button>
          </div>
          <DayChoices
            trip={trip}
            currentDay={day.day}
            onPick={(next) => {
              onClose();
              trip.moveTo(item.id, next);
            }}
          />
        </div>
      )}
      {mode === "detail" && (
        <div className="rounded-xl bg-(--paper-2) pt-3">
          <ItemFacts item={item} />
          <div className="flex justify-end px-1 pb-1">
            <button
              type="button"
              onClick={() => setMode("actions")}
              className={cn(PILL, "hover:bg-(--paper-3)")}
            >
              收起
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function MobileInlineTray() {
  const phone = usePhone();
  const [open, setOpen] = useState<string>();
  const [mode, setMode] = useState<Mode>("actions");
  const close = () => setOpen(undefined);

  return (
    <TicketsFrame
      slots={{
        onRowOpen: ({ item }) => {
          if (!phone) return false;
          // A second tap on the same row folds its tray away.
          setOpen((current) => (current === item.id ? undefined : item.id));
          setMode("actions");
          return true;
        },
        rowBelow: ({ item, day, trip }) =>
          phone && open === item.id && !trip.leaving.has(item.id) ? (
            <Tray
              item={item}
              day={day}
              trip={trip}
              mode={mode}
              setMode={setMode}
              onClose={close}
            />
          ) : null,
      }}
    />
  );
}
