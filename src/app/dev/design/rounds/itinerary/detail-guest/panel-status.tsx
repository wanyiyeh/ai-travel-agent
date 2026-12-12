"use client";

import { cn } from "@/lib/utils";

import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { guestPageMenu, SignInButton, useGuestTime } from "./_shared";

// Variant: the notice is part of the trip's status in the right-hand panel,
// a block above the budget built like the budget block (same padding, same
// divider). It stays out of the itinerary entirely. Below lg the panel stacks
// under the tickets, where nobody would see it early, so a small chip under
// the title (phones and tablets only) carries the countdown and jumps to it.
// Under two hours the block and the chip turn rust.

const BLOCK_ID = "guest-status";

function StatusBlock({ left, urgent }: { left: string; urgent: boolean }) {
  return (
    <section
      id={BLOCK_ID}
      tabIndex={-1}
      aria-label="訪客行程"
      className={cn(
        "scroll-mt-6 border-b px-6 pt-5 pb-4 outline-none",
        urgent
          ? "border-(--rust) bg-(--rust) text-(--paper)"
          : "border-(--table-3)",
      )}
    >
      <p
        className={cn(
          "text-xs",
          urgent ? "text-(--paper)" : "text-(--on-table-2)",
        )}
      >
        訪客行程
      </p>
      <p className="mt-0.5 text-base font-semibold">
        {urgent ? `剩不到 ${left}` : `${left}後自動刪除`}
      </p>
      <p
        className={cn(
          "mt-1 text-sm leading-relaxed",
          urgent ? "text-(--paper)" : "text-(--on-table-2)",
        )}
      >
        {urgent ? "時間一到就會自動刪除。" : "你目前是訪客。"}
        登入即可永久保存，並下載 PDF。
      </p>
      <SignInButton className="mt-3" />
    </section>
  );
}

/** Only where the panel is stacked below the tickets (under lg). */
function JumpChip({ left, urgent }: { left: string; urgent: boolean }) {
  const jump = () => {
    const block = document.getElementById(BLOCK_ID);
    block?.scrollIntoView({ behavior: "smooth", block: "start" });
    block?.focus({ preventScroll: true });
  };
  return (
    <button
      type="button"
      onClick={jump}
      className={cn(
        "mt-3 inline-flex items-center rounded-full px-3 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-(--paper) pointer-coarse:min-h-11 lg:hidden",
        urgent
          ? "bg-(--rust) font-medium text-(--paper)"
          : "bg-(--table-2) text-(--on-table-2) hover:bg-(--table-3) hover:text-(--on-table)",
      )}
    >
      訪客行程・{left}後刪除・登入保存
    </button>
  );
}

export function GuestPanelStatus() {
  const { left, urgent } = useGuestTime();
  return (
    <TicketsFrame
      slots={{
        assistantTop: () => <StatusBlock left={left} urgent={urgent} />,
        belowTitle: () => <JumpChip left={left} urgent={urgent} />,
        pageMenu: guestPageMenu,
      }}
    />
  );
}
