"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { TriangleAlert, X } from "../../../mockups/_kit/icons";
import { useInlineCandidateSlots } from "../detail-candidates/inline";
import { guestPageMenu, useGuestTime } from "../detail-guest/_shared";
import { GuestBar, GuestChip } from "../detail-guest/top-bar";
import { useAddStopSlots } from "./addStop";
import { BudgetLine } from "./budget";
import { BAR, PillEntry } from "./phoneChat";
import {
  TicketsMergedFrame,
  TicketsMergedMockup,
  type MergedSlots,
} from "./TicketsMerged";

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

/**
 * Phones (converge-2): the notice as one slim line, the way apps show a guest
 * or offline state: what is going on, one action, a close. The full sentence
 * and the pill button only fit on wider screens.
 */
function GuestLine({
  left,
  urgent,
  onCollapse,
}: {
  left: string;
  urgent: boolean;
  onCollapse: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <section
      aria-label="訪客行程提醒"
      className={cn(
        "flex items-center gap-1 border-b pl-4 text-sm sm:hidden",
        urgent
          ? "border-(--rust) bg-(--rust) text-(--paper)"
          : "border-(--table-3) bg-(--table-2) text-(--on-table-2)",
      )}
    >
      <p className="min-w-0 flex-1 truncate">
        訪客行程・
        <span className={urgent ? "font-medium" : "text-(--on-table)"}>
          {urgent ? `剩不到 ${left}` : `${left}後刪除`}
        </span>
      </p>
      <button
        type="button"
        onClick={() => setPressed(true)}
        className={cn(
          "min-h-11 shrink-0 px-2 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-(--paper)",
          urgent ? "text-(--paper)" : "text-(--on-table)",
        )}
      >
        {pressed ? "前往 Google…" : "登入保存"}
      </button>
      <button
        type="button"
        aria-label="收起提醒"
        onClick={onCollapse}
        className="inline-flex size-11 shrink-0 items-center justify-center focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4"
      >
        <X />
      </button>
    </section>
  );
}

/**
 * The folded notice on the refined page: no chip under the title, only a
 * small warning mark right after it; pressing it brings the bar back.
 */
function GuestMark({
  left,
  urgent,
  onExpand,
}: {
  left: string;
  urgent: boolean;
  onExpand: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={false}
      aria-label={`訪客行程，${urgent ? `剩不到 ${left}` : `${left}後刪除`}：顯示提醒`}
      title="訪客行程：登入保存"
      onClick={onExpand}
      className={cn(
        "-my-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-(--table-2) focus-visible:outline-2 focus-visible:outline-(--paper) sm:size-9 [&_svg]:size-4",
        urgent ? "text-destructive" : "text-warning",
      )}
    >
      <TriangleAlert aria-hidden />
    </button>
  );
}

/** The guest notice: a bar over the page that folds into a chip under the title (a mark beside it on the refined page). */
function useGuestSlots({ compact = false }: { compact?: boolean } = {}): Pick<
  MergedSlots,
  "pageTop" | "belowTitle" | "titleAfter" | "pageMenu"
> {
  const [collapsed, setCollapsed] = useState(false);
  const { left, urgent } = useGuestTime();
  return {
    pageTop: () =>
      collapsed ? null : compact ? (
        <>
          <GuestLine
            left={left}
            urgent={urgent}
            onCollapse={() => setCollapsed(true)}
          />
          <div className="max-sm:hidden">
            <GuestBar
              left={left}
              urgent={urgent}
              onCollapse={() => setCollapsed(true)}
            />
          </div>
        </>
      ) : (
        <GuestBar
          left={left}
          urgent={urgent}
          onCollapse={() => setCollapsed(true)}
        />
      ),
    titleAfter: () =>
      collapsed && compact ? (
        <GuestMark
          left={left}
          urgent={urgent}
          onExpand={() => setCollapsed(false)}
        />
      ) : null,
    belowTitle: () =>
      collapsed && !compact ? (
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

/**
 * Converge-2, the refined page: the first converge plus the phone fixes
 * (slim guest line, no view switch, ⋯ beside the title, tickets without a date
 * stub, AI inputs as bottom sheets, no durations), the inline candidate
 * lists, whose AI entry opens inside the strip, and the chat pill on phones.
 */
export function ConvergeRefined({
  extra,
  inShell = false,
}: {
  extra?: MergedSlots;
  /** Fill the design pages' shell (under its top bar) instead of the whole window. */
  inShell?: boolean;
}) {
  const guest = useGuestSlots({ compact: true });
  const addStop = useAddStopSlots();
  const candidates = useInlineCandidateSlots();
  // Phones reach the budget and chat through the pill picked in detail-phone-chat (a round's `extra` may swap it).
  const Page = inShell ? TicketsMergedMockup : TicketsMergedFrame;
  return (
    <div className={cn("contents", BAR)}>
      <Page
        slots={{
          refined: true,
          // Below lg the budget has its own line under the title (detail-budget), so the pill opens the chat alone.
          phoneAssistant: ({ trip }) => (
            <PillEntry trip={trip} budget={false} />
          ),
          titleExtra: ({ trip }) => <BudgetLine trip={trip} />,
          ...guest,
          ...addStop,
          ...candidates,
          ...extra,
        }}
      />
    </div>
  );
}
