"use client";

import { useCallback, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import type { Day } from "../../../mockups/_kit/data";
import { ArrowUp } from "../../../mockups/_kit/icons";
import { ComposerField, useDismiss } from "../../../mockups/_kit/ui";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import {
  AddRow,
  AiChip,
  COMPOSER_BOX,
  EmptyBox,
  itemsOf,
  keepClick,
  PlaceSearch,
  SentNote,
  TYPE,
  askNearby,
} from "./_shared";

// Variant: one floating composer (the mock-up's FloatingComposer look) opened
// from the ticket's bottom row, with two modes side by side as a segmented
// switch: 「搜尋地點」 adds what you pick right away, 「請 AI 推薦」 sends a
// request to the chat. Both ways of adding live behind one entry, and the
// switch names which one you are in.

type Mode = "search" | "ai";

const MODES: [Mode, string][] = [
  ["search", "搜尋地點"],
  ["ai", "請 AI 推薦"],
];

/** Requests offered in the AI mode, like the composer's EDIT_SUGGESTIONS. */
const AI_SUGGESTIONS = [
  "附近順路的景點",
  "下雨也能去的",
  "免費的景點",
  "適合傍晚的",
];

/** The mock-up's ViewSwitch, on the composer's surface. */
function ModeSwitch({
  mode,
  onChange,
}: {
  mode: Mode;
  onChange: (mode: Mode) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="加景點的方式"
      className="flex rounded-full bg-(--table) p-1"
    >
      {MODES.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          onClick={() => onChange(value)}
          className={cn(
            TYPE.body,
            "min-h-11 flex-1 rounded-full px-4 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-(--paper) sm:min-h-0",
            mode === value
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

function ComposerAdd({
  day,
  trip,
  open,
  onOpen,
  onClose,
}: {
  day: Day;
  trip: Trip;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>("search");
  const [sent, setSent] = useState(false);
  const [closed, setClosed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setClosed(true);
    onClose();
  }, [onClose]);
  useDismiss(box, close, open);

  const ask = (text: string) => {
    askNearby(trip, day, text);
    setSent(true);
    close();
  };

  return (
    // The trigger is inside the dismiss box, so pressing it again toggles instead of closing and reopening.
    <div ref={box} onClick={keepClick} className="relative">
      <AddRow
        onClick={() => {
          setSent(false);
          if (open) close();
          else onOpen();
        }}
        refocus={closed && !open}
      />
      {sent && !open && <SentNote className="pb-2 pl-15 sm:pl-16" />}
      {open && (
        <div
          role="dialog"
          aria-label={`加景點到第 ${day.day} 天`}
          className={cn(
            COMPOSER_BOX,
            "absolute top-full right-0 left-0 z-30 mt-1 flex flex-col gap-3 sm:left-auto sm:w-md",
          )}
        >
          <ModeSwitch mode={mode} onChange={setMode} />
          {mode === "search" ? (
            <>
              <PlaceSearch day={day} trip={trip} tone="table" onClose={close} />
              <p className={cn(TYPE.meta, "px-1 text-(--on-table-2)")}>
                選一個就直接加到這天最後，可以連續加。
              </p>
            </>
          ) : (
            <>
              <ComposerField
                autoFocus
                label={`請 AI 推薦第 ${day.day} 天可以加的景點`}
                placeholder="想加什麼樣的地方？例如「安靜的咖啡館」"
                onSubmit={ask}
                className="flex items-end gap-2"
                fieldClassName="text-base placeholder:text-(--on-table-2) sm:text-sm"
                buttonClassName="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-(--paper) text-(--ink) disabled:opacity-40 sm:size-9 [&_svg]:size-4"
                button={<ArrowUp />}
              />
              <div className="-mx-3 flex flex-wrap gap-1.5 border-t border-(--table-3) px-3 pt-3">
                {AI_SUGGESTIONS.map((text) => (
                  <AiChip key={text} tone="table" onClick={() => ask(text)}>
                    {text}
                  </AiChip>
                ))}
              </div>
              <p className={cn(TYPE.meta, "px-1 text-(--on-table-2)")}>
                AI 的建議會出現在對話裡，不會直接改行程。
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function AddStopComposer() {
  const [openDay, setOpenDay] = useState<string>();
  const entry = (day: Day, trip: Trip) => (
    <ComposerAdd
      key={day.id}
      day={day}
      trip={trip}
      open={openDay === day.id}
      onOpen={() => setOpenDay(day.id)}
      onClose={() =>
        setOpenDay((current) => (current === day.id ? undefined : current))
      }
    />
  );
  return (
    <TicketsFrame
      slots={{
        dayFooter: ({ day, trip }) =>
          itemsOf(trip, day).length > 0 ? (
            <div className="border-t border-(--paper-3) pt-1">
              {entry(day, trip)}
            </div>
          ) : null,
        emptyDay: ({ day, trip }) => <EmptyBox>{entry(day, trip)}</EmptyBox>,
      }}
    />
  );
}
