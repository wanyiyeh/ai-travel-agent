"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import { formatCost, TRIP } from "../../../mockups/_kit/data";
import { ChevronRight } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { ChatSheet } from "./phoneChat";
import { Budget, TYPE } from "./TicketsMerged";

// The budget below lg (picked in detail-budget): no longer on top of the chat
// in the pill's sheet. A line under the trip's title, with the trip's other
// facts, opens it in a sheet of its own; wider screens keep the right panel.

export const perPerson = (cost: number) => Math.round(cost / TRIP.partySize);

/** The budget in a sheet of its own, on the chat's surface: the panel's block, its breakdown already open. */
export function BudgetSheet({
  trip,
  onClose,
}: {
  trip: Trip;
  onClose: () => void;
}) {
  return (
    <ChatSheet
      trip={trip}
      title="預估花費"
      height="max-h-[80dvh]"
      onClose={onClose}
    >
      <Budget
        trip={trip}
        defaultOpen
        showAi
        className="border-t border-b-0 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      />
    </ChatSheet>
  );
}

/** 「預估每人 NT$ ›」 under the title: a quiet line that opens the budget sheet. */
export function BudgetLine({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          TYPE.body,
          "-ml-2 mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-(--on-table-2) transition-colors hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) sm:min-h-0 sm:py-1 lg:hidden",
        )}
      >
        預估每人
        <span className="font-medium text-(--on-table)">
          {formatCost(perPerson(trip.total))}
        </span>
        <ChevronRight aria-hidden className="size-3.5" />
      </button>
      {open && <BudgetSheet trip={trip} onClose={() => setOpen(false)} />}
    </>
  );
}
