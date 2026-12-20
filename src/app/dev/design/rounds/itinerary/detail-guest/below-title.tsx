"use client";

import { useState } from "react";

import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import {
  guestPageMenu,
  SIGN_IN_LABEL,
  SignInButton,
  useGuestTime,
} from "./_shared";

// Variant: one quiet line under the title and dates. It reads as another fact
// about the trip (like the dates), not as an alert, so it never competes with
// the tickets; the sign-in is an inline text button. Under two hours the line
// becomes a rust strip with a real button, since by then it is the most
// important thing on the page. The copy is kept short on purpose: this sits
// in the header's left column, and a long line would push the view switch onto
// its own row.

function QuietLine({ left }: { left: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-(--on-table-2)">
      <span>訪客行程，{left}後自動刪除。</span>
      <button
        type="button"
        aria-pressed={pressed}
        onClick={() => setPressed(true)}
        className="-mx-1 inline-flex items-center rounded-md px-1 py-0.5 font-medium text-(--on-table) underline decoration-(--on-table-2) underline-offset-4 transition-colors hover:decoration-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) pointer-coarse:min-h-11"
      >
        {pressed ? "正在前往 Google…" : SIGN_IN_LABEL}
      </button>
    </p>
  );
}

function UrgentLine({ left }: { left: string }) {
  return (
    <div
      role="status"
      className="mt-3 flex max-w-md flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-(--rust) py-2 pr-2 pl-4 text-sm text-(--paper)"
    >
      <span className="min-w-0 flex-1">
        <span className="font-semibold">剩不到 {left}</span>就會自動刪除
      </span>
      <SignInButton />
    </div>
  );
}

function Notice() {
  const { left, urgent } = useGuestTime();
  return urgent ? <UrgentLine left={left} /> : <QuietLine left={left} />;
}

export function GuestBelowTitle() {
  return (
    <TicketsFrame
      slots={{ belowTitle: () => <Notice />, pageMenu: guestPageMenu }}
    />
  );
}
