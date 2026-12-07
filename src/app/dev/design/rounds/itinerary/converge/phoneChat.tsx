"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { NorthStar, X } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { ConvergeRefined } from "./merged";
import { Assistant } from "./TicketsMerged";

// Round detail-phone-chat: where the budget and chat live on phones (below
// lg, where the right-hand panel used to stack under every ticket). All four
// reuse the panel as it is (budget on top, messages, composer) and only change
// how it is reached. Guidance found (uxdesign.cc, LogRocket, PatternFly, the
// Gemini pill test): an always-there input for an assistant people reach for
// often, a launcher button for occasional use, an expanding sheet in between;
// whichever, the keyboard must not cover the field.

/** Tall enough for a 44px control plus padding and the safe area. */
export const BAR = "max-lg:[--phone-bar:4.5rem]";

/**
 * The panel in a bottom sheet: Esc, ✕ or the backdrop close it, and its
 * composer takes focus so the keyboard comes up with it.
 */
function ChatSheet({
  trip,
  height,
  onClose,
}: {
  trip: Trip;
  /** e.g. "h-[92dvh]". */
  height: string;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("textarea, input")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-(--table)/70 lg:hidden"
      onClick={onClose}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal
        aria-label="預估花費與 AI 助理"
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "flex w-full flex-col overflow-hidden rounded-t-2xl bg-(--table-2) shadow-2xl ring-1 ring-(--table-3) transition-transform duration-200 motion-reduce:transition-none starting:translate-y-full",
          height,
        )}
      >
        <div className="flex items-center justify-between py-1 pr-2 pl-6 text-(--on-table)">
          <p className="text-sm font-medium">預算與 AI 助理</p>
          <button
            type="button"
            aria-label="關閉"
            onClick={onClose}
            className="inline-flex size-11 items-center justify-center rounded-full text-(--on-table-2) hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4"
          >
            <X />
          </button>
        </div>
        <Assistant
          trip={trip}
          className="min-h-0 flex-1 border-t border-(--table-3)"
        />
      </div>
    </div>
  );
}

/** A round variant: the refined page with this chat entry on phones. */
function PhoneChat({
  bar = false,
  render,
}: {
  bar?: boolean;
  render: (trip: Trip) => ReactNode;
}) {
  return (
    <div className={cn("contents", bar && BAR)}>
      <ConvergeRefined extra={{ phoneAssistant: ({ trip }) => render(trip) }} />
    </div>
  );
}

/** 1. An input bar always at the bottom; touching it opens the chat full height. */
function BarEntry({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-(--table-3) bg-(--table) px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 w-full items-center gap-2 rounded-2xl bg-(--table-3) px-4 text-left text-sm text-(--on-table-2) focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4"
        >
          <NorthStar aria-hidden className="shrink-0 text-(--on-table)" />
          <span className="min-w-0 flex-1 truncate">
            問 AI 助理：改行程、找景點、壓預算
          </span>
        </button>
      </div>
      {open && (
        <ChatSheet
          trip={trip}
          height="h-[92dvh]"
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function PhoneChatBar() {
  return <PhoneChat bar render={(trip) => <BarEntry trip={trip} />} />;
}

/**
 * 2. A small pill at the bottom centre (the Gemini test); it opens a
 * half-height sheet over the tickets. Picked: the table's brown with a thin
 * rim, so it reads as part of the table rather than another paper ticket.
 */
export function PillEntry({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex justify-center lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-(--on-table-2)/45 bg-(--table-3) px-5 text-sm font-medium text-(--on-table) shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--paper) [&_svg]:size-4"
        >
          <NorthStar aria-hidden />問 AI 助理
        </button>
      </div>
      {open && (
        <ChatSheet
          trip={trip}
          height="h-[62dvh]"
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function PhoneChatPill() {
  return <PhoneChat bar render={(trip) => <PillEntry trip={trip} />} />;
}

/**
 * 3. A round button in the bottom-right corner, out of the content's way; a
 * dot says the assistant has replied since it was last opened.
 */
function FabEntry({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(trip.messages.length);
  const unread = !open && trip.messages.length > seen;
  return (
    <>
      <button
        type="button"
        aria-label={unread ? "預算與 AI 助理（有新回覆）" : "預算與 AI 助理"}
        onClick={() => {
          setOpen(true);
          setSeen(trip.messages.length);
        }}
        className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 inline-flex size-14 items-center justify-center rounded-full bg-(--paper) text-(--ink) shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--paper) lg:hidden [&_svg]:size-5"
      >
        <NorthStar aria-hidden />
        {unread && (
          <span className="absolute top-2 right-2 size-2.5 rounded-full bg-(--rust) ring-2 ring-(--paper)" />
        )}
      </button>
      {open && (
        <ChatSheet
          trip={trip}
          height="h-[78dvh]"
          onClose={() => {
            setOpen(false);
            setSeen(trip.messages.length);
          }}
        />
      )}
    </>
  );
}

export function PhoneChatFab() {
  return <PhoneChat render={(trip) => <FabEntry trip={trip} />} />;
}

/** 4. Two tabs at the bottom, 行程 and 預算與 AI: the chat is a screen of its own, one tap away. */
function TabsEntry({ trip }: { trip: Trip }) {
  const [tab, setTab] = useState<"trip" | "ai">("trip");
  const tabs = [
    ["trip", "行程"],
    ["ai", "預算與 AI"],
  ] as const;
  return (
    <>
      {tab === "ai" && (
        <div className="fixed inset-x-0 top-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex flex-col lg:hidden">
          <Assistant trip={trip} className="min-h-0 flex-1" />
        </div>
      )}
      <nav
        aria-label="切換畫面"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 border-t border-(--table-3) bg-(--table) pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-current={tab === value ? "page" : undefined}
            onClick={() => setTab(value)}
            className={cn(
              "flex h-[4.5rem] flex-col items-center justify-center gap-1.5 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--paper)",
              tab === value ? "text-(--on-table)" : "text-(--on-table-2)",
            )}
          >
            <span className={cn(tab === value && "font-medium")}>{label}</span>
            <span
              aria-hidden
              className={cn(
                "h-0.5 w-6 rounded-full",
                tab === value ? "bg-(--on-table)" : "bg-transparent",
              )}
            />
          </button>
        ))}
      </nav>
    </>
  );
}

export function PhoneChatTabs() {
  return <PhoneChat bar render={(trip) => <TabsEntry trip={trip} />} />;
}
