"use client";

import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/utils";

import {
  DAYS,
  formatCost,
  INITIAL_ITEMS,
  type Item,
} from "../../../mockups/_kit/data";
import { ChevronDown, Ellipsis, Star } from "../../../mockups/_kit/icons";
import {
  KIND_TONE,
  kindLabel,
  legBetween,
  OAK_PALETTE,
  TICKETS_FONT,
  TYPE,
} from "../converge/TicketsMerged";
import { AddRow } from "../detail-add-stop/_shared";

// Round detail-ticket-head: the top of a ticket on phones (375 only). The
// refined page put the day, date, city and the day's total on one small line
// over the title; the total made that line heavy and the block lopsided. Every
// variant keeps all four facts (the user wants them all) and only changes how
// they are arranged. One ticket, drawn as the refined page draws it; the rows
// under the perforation are the same in every variant.

const DAY = DAYS[0];
const ITEMS = INITIAL_ITEMS[1];
const TOTAL = formatCost(ITEMS.reduce((sum, item) => sum + item.cost, 0));
const DATE = `${DAY.date} ${DAY.weekday}`;

/** The page's round ⋯ on paper: 44px to tap, a 32px circle to see. */
const MORE =
  "relative isolate inline-flex size-11 shrink-0 items-center justify-center rounded-full text-(--ink-2) before:absolute before:inset-1.5 before:-z-10 before:rounded-full before:transition-colors before:content-[''] hover:text-(--ink) hover:before:bg-(--paper-2) focus-visible:outline-2 focus-visible:outline-(--rust) [&_svg]:size-4";

function More() {
  return (
    <button type="button" aria-label="第 1 天的更多動作" className={MORE}>
      <Ellipsis />
    </button>
  );
}

function Title({ className }: { className?: string }) {
  return (
    <h2 className={cn(TYPE.day, className)}>
      <button
        type="button"
        aria-expanded
        className="-my-2 inline-flex items-center gap-1.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--rust)"
      >
        {DAY.theme}
        <ChevronDown aria-hidden className="size-4 shrink-0 text-(--ink-2)" />
      </button>
    </h2>
  );
}

const meta = cn(TYPE.meta, "text-(--ink-2)");
const money = cn(TYPE.body, "font-medium text-(--ink)");

function Row({ item, previous }: { item: Item; previous?: Item }) {
  return (
    <li>
      {previous && (
        <div
          role="separator"
          aria-label={legBetween(previous, item)}
          className="relative flex h-4 items-center"
        >
          <span className="h-px flex-1 bg-(--paper-3)" />
          <span
            aria-hidden
            className={cn(
              meta,
              "absolute left-1/2 -translate-x-1/2 bg-(--paper) px-2",
            )}
          >
            {legBetween(previous, item)}
          </span>
        </div>
      )}
      <div className="grid grid-cols-[3rem_minmax(0,1fr)_2.75rem] items-center gap-x-3 py-3">
        <span className={cn(TYPE.body, "text-(--ink-2)")}>{item.time}</span>
        <div className="min-w-0">
          <p className={cn(TYPE.item, "truncate")}>{item.name}</p>
          <p className={cn(meta, "mt-0.5")}>
            <span
              className="font-medium"
              style={{ color: KIND_TONE[item.kind] }}
            >
              {kindLabel(item)}
            </span>
            {item.rating !== undefined && (
              <>
                ・
                <Star
                  aria-hidden
                  solid
                  animated={false}
                  className="mr-0.5 inline-block size-3 -translate-y-px"
                />
                <span className="sr-only">評分 </span>
                {item.rating.toFixed(1)}
              </>
            )}
            ・{formatCost(item.cost)}
          </p>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            aria-label={`「${item.name}」的動作`}
            className={MORE}
          >
            <Ellipsis />
          </button>
        </div>
      </div>
    </li>
  );
}

/** One ticket on the table: a header, the perforation, the rows, and an optional foot. */
function Ticket({ header, foot }: { header: ReactNode; foot?: ReactNode }) {
  return (
    <div
      style={
        {
          ...OAK_PALETTE,
          fontFamily: "var(--font-c-sans), sans-serif",
        } as CSSProperties
      }
      className={cn(
        TICKETS_FONT,
        "min-h-dvh bg-(--table) px-4 py-8 text-(--on-table) tabular-nums",
      )}
    >
      <article
        aria-label={`第 1 天：${DAY.theme}`}
        className="rounded-2xl bg-(--paper) text-(--ink) shadow-[0_24px_40px_-28px_rgba(0,0,0,0.8)]"
      >
        <header className="px-4 pt-5 pb-4">{header}</header>
        <span
          aria-hidden
          className="relative block border-t-2 border-dashed border-(--paper-3)"
        >
          <span className="absolute -top-3 -left-3 size-6 rounded-full bg-(--table)" />
          <span className="absolute -top-3 -right-3 size-6 rounded-full bg-(--table)" />
        </span>
        <div className="px-4 pt-1 pb-5">
          <ol>
            {ITEMS.map((item, index) => (
              <Row key={item.id} item={item} previous={ITEMS[index - 1]} />
            ))}
          </ol>
          <AddRow onClick={() => {}} className="mt-1" />
          {foot}
        </div>
      </article>
    </div>
  );
}

// 1. The refined page as it is, with the taller header (more room above and below).
export function HeadCurrent() {
  return (
    <Ticket
      header={
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
          <div className="min-w-0">
            <p className={cn(meta, "flex justify-between gap-3")}>
              <span className="truncate">
                第 {DAY.day} 天・{DATE}　{DAY.city}
              </span>
              <span className="shrink-0 font-medium text-(--ink)">{TOTAL}</span>
            </p>
            <Title className="mt-0.5" />
          </div>
          <More />
        </div>
      }
    />
  );
}

// 2. The total leaves the small line: day and date over the title, then city and total as a third, quieter line.
export function HeadTotalUnder() {
  return (
    <Ticket
      header={
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
          <div className="min-w-0">
            <p className={meta}>
              第 {DAY.day} 天・{DATE}
            </p>
            <Title className="mt-0.5" />
            <p className={cn(meta, "mt-1.5")}>
              {DAY.city}・預估{" "}
              <span className="font-medium text-(--ink)">{TOTAL}</span>
            </p>
          </div>
          <div className="-mt-2.5">
            <More />
          </div>
        </div>
      }
    />
  );
}

// 3. Title first: the theme leads, every fact sits on one quiet line under it.
export function HeadTitleFirst() {
  return (
    <Ticket
      header={
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
          <div className="min-w-0">
            <Title />
            <p className={cn(meta, "mt-1")}>
              第 {DAY.day} 天・{DATE}・{DAY.city}・
              <span className="font-medium text-(--ink)">{TOTAL}</span>
            </p>
          </div>
          <More />
        </div>
      }
    />
  );
}

// 4. The total on the title's line, at the right: title and money balance each other; the ⋯ moves up to the small line.
export function HeadTitleTotal() {
  return (
    <Ticket
      header={
        <div>
          <div className="-my-2 flex items-center justify-between gap-3">
            <p className={cn(meta, "truncate")}>
              第 {DAY.day} 天・{DATE}　{DAY.city}
            </p>
            <div>
              <More />
            </div>
          </div>
          <div className="mt-0.5 flex items-baseline justify-between gap-3">
            <Title className="min-w-0" />
            <span className={cn(money, "shrink-0")}>{TOTAL}</span>
          </div>
        </div>
      }
    />
  );
}

// 5. Two quiet lines frame the title: when (day, date, ⋯) above, where and how much (city, total) below.
export function HeadSplit() {
  return (
    <Ticket
      header={
        <div>
          <div className="-my-2 flex items-center justify-between gap-3">
            <p className={meta}>
              第 {DAY.day} 天・{DATE}
            </p>
            <div>
              <More />
            </div>
          </div>
          <Title className="mt-0.5" />
          <div
            className={cn(
              meta,
              "mt-1.5 flex items-baseline justify-between gap-3",
            )}
          >
            <span>{DAY.city}</span>
            <span className={money}>{TOTAL}</span>
          </div>
        </div>
      }
    />
  );
}

// 6. A receipt: the header keeps when and where; the total moves to the foot of the ticket, under the rows it adds up.
export function HeadReceipt() {
  return (
    <Ticket
      header={
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
          <div className="min-w-0">
            <p className={meta}>
              第 {DAY.day} 天・{DATE}　{DAY.city}
            </p>
            <Title className="mt-0.5" />
          </div>
          <More />
        </div>
      }
      foot={
        <div className="mt-3 flex items-baseline justify-between border-t border-dashed border-(--paper-3) pt-3">
          <span className={meta}>當天預估花費</span>
          <span className={money}>{TOTAL}</span>
        </div>
      }
    />
  );
}
