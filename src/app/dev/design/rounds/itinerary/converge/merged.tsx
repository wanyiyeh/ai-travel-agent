"use client";

import { useState } from "react";

import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { guestPageMenu, useGuestTime } from "../detail-guest/_shared";
import { GuestBar, GuestChip } from "../detail-guest/top-bar";
import { useAddStopSlots } from "./addStop";
import { TicketsMergedFrame, type MergedSlots } from "./TicketsMerged";

// The two variants of the converge round: the tickets mock-up as it was
// (base), and the converged page (merged) with the warnings fixed and the
// picks folded in: the guest notice as a top bar (detail-guest/top-bar), 加景點
// with nearby suggestions first (detail-add-stop/suggest-first, reworked in
// addStop.tsx), and the phone's ⋯ action sheet (built into TicketsMerged's
// rows). The candidate lists stay a round of their own; they plug in through
// `extra`.

export function ConvergeBase() {
  return <TicketsFrame />;
}

/** The guest notice: a bar over the page that folds into a chip under the title. */
function useGuestSlots(): Pick<
  MergedSlots,
  "pageTop" | "belowTitle" | "pageMenu"
> {
  const [collapsed, setCollapsed] = useState(false);
  const { left, urgent } = useGuestTime();
  return {
    pageTop: () =>
      collapsed ? null : (
        <GuestBar
          left={left}
          urgent={urgent}
          onCollapse={() => setCollapsed(true)}
        />
      ),
    belowTitle: () =>
      collapsed ? (
        <GuestChip
          left={left}
          urgent={urgent}
          onExpand={() => setCollapsed(false)}
        />
      ) : null,
    pageMenu: guestPageMenu,
  };
}

/** The converged page; `extra` adds a round's own slots (the candidate lists). */
export function ConvergeMerged({ extra }: { extra?: MergedSlots }) {
  const guest = useGuestSlots();
  const addStop = useAddStopSlots();
  return <TicketsMergedFrame slots={{ ...guest, ...addStop, ...extra }} />;
}
