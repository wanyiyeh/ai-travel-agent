"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { NorthStar, X } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { ConvergeRefined } from "./merged";
import { InLayer } from "./layer";
import { Assistant, ThinkingStyles, ThinkingWord } from "./TicketsMerged";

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
export function ChatSheet({
  trip,
  height,
  onClose,
  title = "預算與 AI 助理",
  children,
}: {
  trip: Trip;
  /** e.g. "h-[92dvh]". */
  height: string;
  onClose: () => void;
  title?: string;
  /** In place of the budget and chat panel (another round's content in the same sheet). */
  children?: ReactNode;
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
    <InLayer>
      <div
        className="fixed inset-0 z-50 flex items-end bg-(--table)/70 lg:hidden"
        onClick={onClose}
      >
        <div
          ref={panel}
          role="dialog"
          aria-modal
          aria-label={title}
          onClick={(event) => event.stopPropagation()}
          className={cn(
            "flex w-full flex-col overflow-hidden rounded-t-2xl bg-(--table-2) shadow-2xl ring-1 ring-(--table-3) transition-transform duration-200 motion-reduce:transition-none starting:translate-y-full",
            height,
          )}
        >
          <div className="flex items-center justify-between py-1 pr-2 pl-6 text-(--on-table)">
            <p className="text-sm font-medium">{title}</p>
            <button
              type="button"
              aria-label="關閉"
              onClick={onClose}
              className="inline-flex size-11 items-center justify-center rounded-full text-(--on-table-2) hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) [&_svg]:size-4"
            >
              <X />
            </button>
          </div>
          {children ?? (
            <Assistant
              trip={trip}
              className="min-h-0 flex-1 border-t border-(--table-3)"
            />
          )}
        </div>
      </div>
    </InLayer>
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
      {/* As the round compared them: the budget still inside each chat sheet, no line under the title. */}
      <ConvergeRefined
        extra={{
          phoneAssistant: ({ trip }) => render(trip),
          titleExtra: () => null,
        }}
      />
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
 * While the assistant works on a request sent from elsewhere (a row's AI
 * sheet), the pill says so: its words slide out, the mark turns, 思考中 comes
 * in. A dot afterwards says a reply is waiting.
 */
export function PillEntry({
  trip,
  budget = true,
}: {
  trip: Trip;
  /** Off: the sheet holds the chat alone (the budget round moved the budget elsewhere). */
  budget?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(trip.messages.length);
  const thinking = trip.thinking;
  const unread = !open && !thinking && trip.messages.length > seen;
  // Thinking and a waiting reply share one width (the words plus the dot), so the pill doesn't
  // change size between them; from idle the width eases over instead of jumping.
  const idleSizer = useRef<HTMLSpanElement>(null);
  const busySizer = useRef<HTMLSpanElement>(null);
  const [widths, setWidths] = useState<{ idle: number; busy: number }>();
  useEffect(() => {
    const idle = idleSizer.current;
    const busy = busySizer.current;
    if (!idle || !busy) return;
    // Fires once on observe and again when the font loads.
    const resize = new ResizeObserver(() =>
      setWidths({ idle: idle.offsetWidth, busy: busy.offsetWidth }),
    );
    resize.observe(busy);
    return () => resize.disconnect();
  }, []);
  const layer =
    "col-start-1 row-start-1 flex items-center transition-[opacity,translate,filter] duration-300 ease-out motion-reduce:transition-none";
  const dot = "size-1.5 shrink-0 rounded-full bg-destructive";
  return (
    <>
      <ThinkingStyles />
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex justify-center lg:hidden">
        <button
          type="button"
          aria-label={
            thinking
              ? "AI 助理思考中"
              : unread
                ? "問 AI 助理（有新回覆）"
                : "問 AI 助理"
          }
          onClick={() => {
            setOpen(true);
            setSeen(trip.messages.length);
          }}
          className="pointer-events-auto relative inline-flex min-h-11 items-center gap-2 rounded-full border border-(--on-table-2)/45 bg-(--table-3) px-5 text-sm font-medium whitespace-nowrap text-(--on-table) shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--paper) [&_svg]:size-4"
        >
          <NorthStar
            aria-hidden
            className={cn("shrink-0", thinking && "ai-think-spin")}
          />
          {/* Measuring copies, never seen: the idle words, and the words with the dot. */}
          <span aria-hidden className="pointer-events-none invisible absolute">
            <span ref={idleSizer}>問 AI 助理</span>
          </span>
          <span
            aria-hidden
            className="pointer-events-none invisible absolute flex items-center gap-2"
            ref={busySizer}
          >
            問 AI 助理
            <span className={dot} />
          </span>
          <span
            aria-hidden
            className="inline-grid overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={
              widths && {
                width: thinking || unread ? widths.busy : widths.idle,
              }
            }
          >
            <span
              className={cn(
                layer,
                "gap-2",
                thinking && "-translate-y-2 opacity-0 blur-[2px]",
              )}
            >
              問 AI 助理
              <span
                className={cn(
                  dot,
                  "transition-[opacity,scale] duration-300",
                  !unread && "scale-0 opacity-0",
                )}
              />
            </span>
            <span
              className={cn(
                layer,
                "text-(--on-table-2)",
                !thinking && "translate-y-2 opacity-0 blur-[2px]",
              )}
            >
              <ThinkingWord />
            </span>
          </span>
        </button>
        <span role="status" className="sr-only">
          {thinking ? "AI 助理思考中" : unread ? "AI 助理已回覆" : ""}
        </span>
      </div>
      {open && (
        <ChatSheet
          trip={trip}
          height="h-[62dvh]"
          title={budget ? "預算與 AI 助理" : "AI 助理"}
          onClose={() => {
            setOpen(false);
            setSeen(trip.messages.length);
          }}
        >
          {budget ? undefined : (
            <Assistant
              trip={trip}
              budget={false}
              className="min-h-0 flex-1 border-t border-(--table-3)"
            />
          )}
        </ChatSheet>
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
