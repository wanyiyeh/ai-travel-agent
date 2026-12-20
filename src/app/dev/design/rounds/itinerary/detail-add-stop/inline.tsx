"use client";

import { useState } from "react";

import type { Day } from "../../../mockups/_kit/data";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import {
  AddRow,
  AiChip,
  EmptyBox,
  itemsOf,
  keepClick,
  PlaceSearch,
  SentNote,
  askNearby,
} from "./_shared";

// Variant: a quiet last row 「＋ 加景點」 on every ticket. Clicking it turns
// the row itself into the name field, in place, with the matches listed
// under it. Asking the AI is a separate, smaller chip under the field, with
// the AI mark: the field adds directly, the chip only asks. One field open
// at a time across the page.

function InlineAdd({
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
  const [sent, setSent] = useState(false);
  const [closed, setClosed] = useState(false);
  const close = () => {
    setClosed(true);
    onClose();
  };
  if (!open) return <AddRow onClick={onOpen} refocus={closed} />;
  return (
    <div onClick={keepClick} className="flex flex-col gap-2 py-2">
      <PlaceSearch day={day} trip={trip} onClose={close} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
        <AiChip
          onClick={() => {
            askNearby(trip, day);
            setSent(true);
          }}
        >
          問 AI 附近還有什麼
        </AiChip>
        {sent && <SentNote />}
        <button
          type="button"
          onClick={close}
          className="ml-auto min-h-11 rounded-full px-3 text-xs text-(--ink-2) transition-colors hover:text-(--ink) focus-visible:outline-2 focus-visible:outline-(--rust) sm:min-h-8"
        >
          完成
        </button>
      </div>
    </div>
  );
}

export function AddStopInline() {
  // Which day's field is open; opening another closes this one.
  const [openDay, setOpenDay] = useState<string>();
  const entry = (day: Day, trip: Trip) => (
    <InlineAdd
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
        // Under the rows, separated by the same hairline the rows use between them.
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
