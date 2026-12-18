"use client";

import { useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

import type { TicketsSlots } from "../../../mockups/tickets/TicketsMockup";
import { GUEST } from "../data";

// Shared pieces for the detail-guest round (user story 7.1: a signed-out
// guest learns how long the trip is kept). Every variant uses the same copy,
// countdown and sign-in button, so the board compares placement only.

/** Under this many hours the notice turns urgent (rust). */
export const URGENT_HOURS = 2;

/** Hours up to 24 read as hours; beyond that, whole days (rounded down, so we never promise more time than is left). */
export function formatTimeLeft(hours: number) {
  if (hours > 24) return `${Math.floor(hours / 24)} 天`;
  return `${Math.max(1, Math.ceil(hours))} 小時`;
}

// The board has no clock: `?hours=1` on the frame's URL shows the urgent state.
const noSubscribe = () => () => {};
function readHours() {
  const value = Number(
    new URLSearchParams(window.location.search).get("hours"),
  );
  return Number.isFinite(value) && value > 0 ? value : GUEST.hoursLeft;
}

/** Hours left for the guest trip and whether that is urgent. */
export function useGuestTime() {
  const hours = useSyncExternalStore(
    noSubscribe,
    readHours,
    () => GUEST.hoursLeft,
  );
  return { hours, left: formatTimeLeft(hours), urgent: hours < URGENT_HOURS };
}

type PageMenu = NonNullable<TicketsSlots["pageMenu"]>;

/** Guests can't export yet: the PDF entry says what unlocks it. */
export const guestPageMenu: PageMenu = ({ items }) =>
  items.map((item) =>
    item.label === "輸出成 PDF" ? { ...item, label: "登入後下載 PDF" } : item,
  );

export const SIGN_IN_LABEL = "用 Google 登入並保存";

/**
 * The sign-in action, styled like the mock-up's light pill buttons on the
 * table (composer send, dock action). Nothing real happens on click; it just
 * swaps its text to show it was pressed (no dimming, to keep AA contrast). At least 44px tall on touch screens.
 */
export function SignInButton({ className }: { className?: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => setPressed(true)}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap pointer-coarse:min-h-11",
        "bg-(--paper) text-(--ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--paper)",
        className,
      )}
    >
      {pressed ? "正在前往 Google…" : SIGN_IN_LABEL}
    </button>
  );
}
