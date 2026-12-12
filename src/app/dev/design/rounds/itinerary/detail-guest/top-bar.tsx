"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import { X } from "../../../mockups/_kit/icons";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { guestPageMenu, SignInButton, useGuestTime } from "./_shared";

// Variant: the conventional full-width bar above the whole page, with the full
// message. It is the most noticeable placement but costs a row on every
// screen, so 「收起」 folds it into a small chip under the title that keeps
// the countdown in view and opens the bar again. Under two hours the bar (or
// the chip) turns rust.

export function GuestBar({
  left,
  urgent,
  onCollapse,
}: {
  left: string;
  urgent: boolean;
  onCollapse: () => void;
}) {
  return (
    <section
      aria-label="訪客行程提醒"
      className={cn(
        "flex items-center gap-3 border-b px-4 py-2.5 md:px-6",
        urgent
          ? "border-(--rust) bg-(--rust) text-(--paper)"
          : "border-(--table-3) bg-(--table-2) text-(--on-table)",
      )}
    >
      <div className="mx-auto flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <p className="min-w-0 text-sm">
          {urgent ? (
            <>
              <span className="font-medium">剩不到 {left}</span>
              ，這個訪客行程就會自動刪除。
            </>
          ) : (
            <>
              你目前是訪客，這個行程會在{" "}
              <span className="font-medium">{left}</span>後自動刪除。
            </>
          )}
          <span className={urgent ? "text-(--paper)" : "text-(--on-table-2)"}>
            登入即可永久保存，並下載 PDF。
          </span>
        </p>
        <SignInButton />
      </div>
      <button
        type="button"
        aria-label="收起提醒"
        title="收起"
        onClick={onCollapse}
        className={cn(
          "inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-(--paper) pointer-coarse:size-11 [&_svg]:size-4",
          urgent
            ? "text-(--paper) hover:bg-(--paper)/15"
            : "text-(--on-table-2) hover:bg-(--table-3) hover:text-(--on-table)",
        )}
      >
        <X />
      </button>
    </section>
  );
}

/** The folded bar: a chip like the quick replies, under the dates. */
export function GuestChip({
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
      onClick={onExpand}
      className={cn(
        "mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-(--paper) pointer-coarse:min-h-11",
        urgent
          ? "bg-(--rust) font-medium text-(--paper)"
          : "bg-(--table-2) text-(--on-table-2) hover:bg-(--table-3) hover:text-(--on-table)",
      )}
    >
      訪客行程・{left}後刪除・登入保存
    </button>
  );
}

export function GuestTopBar() {
  const [collapsed, setCollapsed] = useState(false);
  const { left, urgent } = useGuestTime();
  return (
    <TicketsFrame
      slots={{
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
      }}
    />
  );
}
