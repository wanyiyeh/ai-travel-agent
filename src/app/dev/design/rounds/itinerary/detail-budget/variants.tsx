"use client";

import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { formatCost, TRIP } from "../../../mockups/_kit/data";
import { ChevronDown, NorthStar } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { ConvergeRefined } from "../converge/merged";
import { ChatSheet, PillEntry } from "../converge/phoneChat";
import {
  Budget,
  FloatingComposer,
  TYPE,
  type MergedSlots,
} from "../converge/TicketsMerged";

// Round detail-budget: where the budget lives below lg. The refined page put
// it on top of the chat in the pill's sheet, where it squeezed the chat and
// nobody would look for it. In every variant the pill opens the chat alone;
// the budget moves to a place of its own, and only below lg (wider screens
// keep the right-hand panel). Each variant still offers the daily breakdown
// and 請 AI 調整預算.

const perPerson = (cost: number) => Math.round(cost / TRIP.partySize);

/** The refined page, the pill without the budget, plus this variant's own place for it. */
function Variant({ slots }: { slots: MergedSlots }) {
  return (
    <ConvergeRefined
      extra={{
        phoneAssistant: ({ trip }) => <PillEntry trip={trip} budget={false} />,
        ...slots,
      }}
    />
  );
}

/** Per-day bars on the table, scaled to the costliest day (the right-hand panel's breakdown). */
function DayBars({ trip }: { trip: Trip }) {
  const max = Math.max(...trip.days.map((day) => trip.costOf(day.day)), 1);
  return (
    <dl className={cn(TYPE.meta, "flex flex-col gap-2")}>
      {trip.days.map((day) => (
        <div
          key={day.day}
          className="grid grid-cols-[3.25rem_1fr_5.5rem] items-center gap-2.5 text-(--on-table-2)"
        >
          <dt>第 {day.day} 天</dt>
          <span
            aria-hidden
            className="h-1.5 overflow-hidden rounded-full bg-(--table-3)"
          >
            <span
              className="block h-full rounded-full bg-(--on-table-2)"
              style={{ width: `${(trip.costOf(day.day) / max) * 100}%` }}
            />
          </span>
          <dd className="text-right">
            {formatCost(perPerson(trip.costOf(day.day)))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** 請 AI 調整預算: the same AI input as everywhere (a bottom sheet on phones). */
function AskBudget({ trip }: { trip: Trip }) {
  const editing = trip.editing?.key === "budget";
  return (
    <div className="relative">
      <button
        type="button"
        data-edit-trigger
        aria-expanded={editing}
        onClick={() => trip.openEdit({ key: "budget", label: "預算" })}
        className={cn(
          TYPE.meta,
          "-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-(--on-table-2) transition-colors hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) sm:min-h-0 sm:py-1.5 [&_svg]:size-3.5",
        )}
      >
        <NorthStar aria-hidden />請 AI 調整預算
      </button>
      {editing && (
        <FloatingComposer
          trip={trip}
          kind="budget"
          className="top-full left-0 mt-1"
        />
      )}
    </div>
  );
}

/** The budget in a sheet of its own, the chat's surface: the panel's block with its breakdown already open. */
function BudgetSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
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

/** A button that opens the budget sheet; `children` is the button's look. */
function OpensBudget({
  trip,
  className,
  children,
}: {
  trip: Trip;
  className: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={className}
      >
        {children}
      </button>
      {open && <BudgetSheet trip={trip} onClose={() => setOpen(false)} />}
    </>
  );
}

// ── 1. 標題下一行，就地展開 ──────────────────────────────────────────────────

function TitleLine({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="預估花費" className="mt-3 lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          TYPE.body,
          "-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-(--on-table-2) transition-colors hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) sm:min-h-0 sm:py-1",
        )}
      >
        預估每人
        <span className="font-medium text-(--on-table)">
          {formatCost(perPerson(trip.total))}
        </span>
        <ChevronDown
          aria-hidden
          className={cn("size-3.5 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <div className="mt-2 flex max-w-sm flex-col gap-3 rounded-2xl bg-(--table-2) px-4 pt-4 pb-2">
          <DayBars trip={trip} />
          <AskBudget trip={trip} />
        </div>
      )}
    </section>
  );
}

export function BudgetTitleLine() {
  return (
    <Variant slots={{ titleExtra: ({ trip }) => <TitleLine trip={trip} /> }} />
  );
}

// ── 2. 頁首右上的金額 ───────────────────────────────────────────────────────

export function BudgetHeaderChip() {
  return (
    <Variant
      slots={{
        headerActions: ({ trip }) => (
          <span className="lg:hidden">
            <OpensBudget
              trip={trip}
              // Two short lines, right-aligned: narrow enough to sit beside the title on a phone.
              className="-my-1 flex min-h-11 flex-col items-end justify-center rounded-xl px-2 py-1 text-right whitespace-nowrap transition-colors hover:bg-(--table-2) focus-visible:outline-2 focus-visible:outline-(--paper)"
            >
              <span className={cn(TYPE.body, "font-medium text-(--on-table)")}>
                {formatCost(perPerson(trip.total))}
              </span>
              <span className={cn(TYPE.meta, "text-(--on-table-2)")}>
                每人預估
              </span>
            </OpensBudget>
          </span>
        ),
      }}
    />
  );
}

// ── 3. 日期列最後一格 ───────────────────────────────────────────────────────

export function BudgetStripEnd() {
  return (
    <Variant
      slots={{
        stripEnd: ({ trip }) => (
          <OpensBudget
            trip={trip}
            // The days are filled chips; the budget is an outlined one, so it reads as another kind of stop on the strip.
            className={cn(
              TYPE.body,
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-(--on-table) ring-1 ring-(--on-table-2)/45 transition-colors ring-inset hover:bg-(--table-2) focus-visible:outline-2 focus-visible:outline-(--paper) max-sm:min-h-11",
            )}
          >
            預算
            <span className="text-(--on-table-2)">
              {formatCost(perPerson(trip.total))}/人
            </span>
          </OpensBudget>
        ),
      }}
    />
  );
}

// ── 4. 行程最後的結算 ───────────────────────────────────────────────────────

const RECEIPT_ID = "trip-receipt";

/** A last slip after the tickets: every day's cost, the total per person and for the party. */
function Receipt({ trip }: { trip: Trip }) {
  return (
    <section
      id={RECEIPT_ID}
      aria-label="整趟預估花費"
      className="scroll-mt-20 rounded-2xl border border-dashed border-(--table-3) px-5 pt-5 pb-3 lg:hidden"
    >
      <p className={cn(TYPE.meta, "text-(--on-table-2)")}>整趟預估花費</p>
      <p className="mt-1 flex items-baseline gap-1">
        <span className={TYPE.total}>{formatCost(perPerson(trip.total))}</span>
        <span className={cn(TYPE.meta, "text-(--on-table-2)")}>
          /人・{TRIP.party}共 {formatCost(trip.total)}
        </span>
      </p>
      <ul className={cn(TYPE.body, "mt-4 flex flex-col")}>
        {trip.days.map((day) => (
          <li
            key={day.id}
            className="flex items-baseline gap-3 border-t border-(--table-3) py-2.5"
          >
            <span
              className={cn(TYPE.meta, "w-12 shrink-0 text-(--on-table-2)")}
            >
              第 {day.day} 天
            </span>
            <span className="min-w-0 flex-1 truncate text-(--on-table-2)">
              {day.theme}
            </span>
            <span className="shrink-0">
              {formatCost(perPerson(trip.costOf(day.day)))}
            </span>
          </li>
        ))}
      </ul>
      <div className="border-t border-(--table-3) pt-1">
        <AskBudget trip={trip} />
      </div>
    </section>
  );
}

function ReceiptLink({ trip }: { trip: Trip }) {
  return (
    <a
      href={`#${RECEIPT_ID}`}
      onClick={(event) => {
        event.preventDefault();
        document
          .getElementById(RECEIPT_ID)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
      className={cn(
        TYPE.body,
        "-ml-2 mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-(--on-table-2) transition-colors hover:text-(--on-table) focus-visible:outline-2 focus-visible:outline-(--paper) sm:min-h-0 sm:py-1 lg:hidden",
      )}
    >
      預估每人
      <span className="font-medium text-(--on-table)">
        {formatCost(perPerson(trip.total))}
      </span>
      ・看明細
    </a>
  );
}

export function BudgetReceipt() {
  return (
    <Variant
      slots={{
        titleExtra: ({ trip }) => <ReceiptLink trip={trip} />,
        afterTickets: ({ trip }) => <Receipt trip={trip} />,
      }}
    />
  );
}
