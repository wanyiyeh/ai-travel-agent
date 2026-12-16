"use client";

import { Plus } from "pulsoicon-react/icons/plus";
import { useState } from "react";

import { cn } from "@/lib/utils";

import type { Day } from "../../../mockups/_kit/data";
import { Star, X } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import { NEARBY, type Candidate } from "../data";
import {
  AddRow,
  addPlace,
  AiChip,
  EmptyBox,
  itemsOf,
  keepClick,
  ON_PAPER_BTN,
  PlaceSearch,
  SentNote,
  TYPE,
  askNearby,
} from "./_shared";

// Variant: browsing and typing side by side. The panel leads with two or
// three places near the end of the day (NEARBY), each added with one press,
// and the name field sits above them for when you already know the place.
// Both add directly; only the AI chip at the bottom asks for more. The
// single-day view (made for detail) shows the panel open; the all-days view
// keeps it behind the quiet 「＋ 加景點」 row so every ticket isn't longer.

const MAX_CARDS = 3;

export function NearbyCard({
  place,
  added,
  onAdd,
}: {
  place: Candidate;
  added: boolean;
  onAdd: () => void;
}) {
  return (
    <button
      type="button"
      disabled={added}
      aria-label={added ? `「${place.name}」已在這天` : `加入「${place.name}」`}
      onClick={(event) => {
        event.stopPropagation();
        onAdd();
      }}
      className="group/card flex min-w-0 items-start gap-3 rounded-xl bg-(--paper-2) p-3 text-left text-(--ink) transition-colors hover:bg-(--paper-3) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--rust) disabled:cursor-default disabled:opacity-60 disabled:hover:bg-(--paper-2)"
    >
      <span className="min-w-0 flex-1">
        <span className={cn(TYPE.body, "block truncate font-medium")}>
          {place.name}
        </span>
        <span className={cn(TYPE.meta, "mt-0.5 block truncate text-(--ink-2)")}>
          {place.rating !== undefined && (
            <>
              <Star
                aria-hidden
                solid
                animated={false}
                className="mr-0.5 inline-block size-3 -translate-y-px"
              />
              {place.rating.toFixed(1)}・
            </>
          )}
          離最後一站 {place.away} 分
        </span>
        <span className={cn(TYPE.meta, "mt-1.5 block text-(--ink-2)")}>
          {place.why}
        </span>
      </span>
      <span
        aria-hidden
        className={cn(
          TYPE.meta,
          "flex shrink-0 items-center gap-0.5 text-(--ink-2) group-hover/card:text-(--ink) [&_svg]:size-3.5",
        )}
      >
        {added ? (
          "已加入"
        ) : (
          <>
            <Plus animated={false} />
            加入
          </>
        )}
      </span>
    </button>
  );
}

function SuggestPanel({
  day,
  trip,
  focusField,
  onClose,
}: {
  day: Day;
  trip: Trip;
  focusField: boolean;
  onClose?: () => void;
}) {
  const [sent, setSent] = useState(false);
  const names = new Set(itemsOf(trip, day).map((item) => item.name));
  const nearby = (NEARBY[day.day] ?? []).slice(0, MAX_CARDS);
  return (
    <div onClick={keepClick} className="flex flex-col gap-3 py-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <PlaceSearch
            day={day}
            trip={trip}
            autoFocus={focusField}
            onClose={onClose ?? (() => {})}
            placeholder="知道名稱？直接輸入"
          />
        </div>
        {onClose && (
          <button
            type="button"
            aria-label="收起加景點"
            onClick={onClose}
            className={cn(ON_PAPER_BTN, "max-sm:size-11")}
          >
            <X />
          </button>
        )}
      </div>
      {nearby.length > 0 && (
        <section aria-label="附近可以加的景點" className="flex flex-col gap-2">
          <h3 className={cn(TYPE.meta, "px-1 text-(--ink-2)")}>
            附近可以加・點一下直接加入
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {nearby.map((place) => (
              <NearbyCard
                key={place.id}
                place={place}
                added={names.has(place.name)}
                onAdd={() => addPlace(trip, day, place)}
              />
            ))}
          </div>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
        <AiChip
          onClick={() => {
            askNearby(trip, day, "再推薦幾個這天附近可以加的地方");
            setSent(true);
          }}
        >
          請 AI 再推薦
        </AiChip>
        {sent && <SentNote />}
      </div>
    </div>
  );
}

function SuggestAdd({
  day,
  trip,
  detailed,
  open,
  onOpen,
  onClose,
}: {
  day: Day;
  trip: Trip;
  detailed: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [closed, setClosed] = useState(false);
  // Single-day view: always shown, and not grabbing focus (nobody asked for it yet).
  if (detailed)
    return <SuggestPanel day={day} trip={trip} focusField={false} />;
  if (!open) return <AddRow onClick={onOpen} refocus={closed} />;
  return (
    <SuggestPanel
      day={day}
      trip={trip}
      focusField
      onClose={() => {
        setClosed(true);
        onClose();
      }}
    />
  );
}

export function AddStopSuggestFirst() {
  const [openDay, setOpenDay] = useState<string>();
  const entry = (day: Day, trip: Trip, detailed: boolean) => (
    <SuggestAdd
      key={`${day.id}-${detailed}`}
      day={day}
      trip={trip}
      detailed={detailed}
      open={openDay === day.id}
      onOpen={() => setOpenDay(day.id)}
      onClose={() =>
        setOpenDay((current) => (current === day.id ? undefined : current))
      }
    />
  );
  return (
    <TicketsFrame
      slots={{
        dayFooter: ({ day, trip, detailed }) =>
          itemsOf(trip, day).length > 0 ? (
            <div className="border-t border-(--paper-3) pt-1">
              {entry(day, trip, detailed)}
            </div>
          ) : null,
        // An empty day has nothing else to show: the suggestions are the most useful thing on it.
        emptyDay: ({ day, trip }) => (
          <EmptyBox>{entry(day, trip, true)}</EmptyBox>
        ),
      }}
    />
  );
}
