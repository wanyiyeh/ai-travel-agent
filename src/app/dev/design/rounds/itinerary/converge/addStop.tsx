"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import type { Day } from "../../../mockups/_kit/data";
import { X } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { NEARBY } from "../data";
import {
  AddRow,
  addPlace,
  AiChip,
  EmptyBox,
  itemsOf,
  keepClick,
  ON_PAPER_BTN,
  PlaceSearch,
  TYPE,
} from "../detail-add-stop/_shared";
import { NearbyCard } from "../detail-add-stop/suggest";
import { Sheet, usePhone } from "../detail-mobile-actions/_shared";
import { FloatingComposer, type MergedSlots } from "./TicketsMerged";

// 加景點 in the converged page: the 「先看附近建議」 variant the user picked,
// with two changes from its round. Its AI chip no longer drops a fixed request
// into the chat: it opens the same floating composer as every other AI icon,
// set up for recommendations, so a loose direction (公園, 放鬆, 甜點) can be
// typed or picked. And on phones the panel opens in a bottom sheet, like the
// rows' actions.

const MAX_CARDS = 3;

/** The composer target for a day's recommendations (its own key, so it opens under the ticket's footer). */
function recommendTarget(day: Day) {
  return { key: `add-${day.id}`, label: `第 ${day.day} 天：${day.theme}` };
}

function SuggestPanel({
  day,
  trip,
  focusField,
  onClose,
  onAsk,
}: {
  day: Day;
  trip: Trip;
  focusField: boolean;
  onClose?: () => void;
  onAsk: () => void;
}) {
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
      <div className="px-1">
        <AiChip onClick={onAsk}>描述想去的地方，請 AI 推薦</AiChip>
      </div>
    </div>
  );
}

/**
 * The footer entry. Wider screens: the quiet 「＋ 加景點」 row opens the panel
 * in place (always open in the single-day view). Phones: the row opens the
 * panel in a bottom sheet. Either way 請 AI 推薦 closes it and opens the
 * recommendation composer under the footer.
 */
function AddStop({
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
  const phone = usePhone();
  const [closed, setClosed] = useState(false);
  const target = recommendTarget(day);
  const asking = trip.editing?.key === target.key;
  const ask = () => {
    onClose();
    trip.openEdit(target);
  };
  const close = () => {
    setClosed(true);
    onClose();
  };

  let body;
  if (detailed && !phone)
    body = (
      <SuggestPanel day={day} trip={trip} focusField={false} onAsk={ask} />
    );
  else if (open && !phone)
    body = (
      <SuggestPanel
        day={day}
        trip={trip}
        focusField
        onClose={close}
        onAsk={ask}
      />
    );
  else body = <AddRow onClick={onOpen} refocus={closed && !open} />;

  return (
    <div className="relative">
      {body}
      {open && phone && (
        <Sheet label={`第 ${day.day} 天加景點`} onClose={close}>
          <div className="px-2">
            <p className={cn(TYPE.item, "px-1 pt-2")}>第 {day.day} 天加景點</p>
            <SuggestPanel
              day={day}
              trip={trip}
              focusField={false}
              onAsk={ask}
            />
          </div>
        </Sheet>
      )}
      {asking && (
        <FloatingComposer
          trip={trip}
          kind="recommend"
          className="top-full left-0 mt-1"
        />
      )}
    </div>
  );
}

/** The slots that put the entry on every ticket: under the rows, or inside the empty box. */
export function useAddStopSlots(): Pick<MergedSlots, "dayFooter" | "emptyDay"> {
  const [openDay, setOpenDay] = useState<string>();
  const entry = (day: Day, trip: Trip, detailed: boolean) => (
    <AddStop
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
  return {
    dayFooter: ({ day, trip, detailed }) =>
      itemsOf(trip, day).length > 0 ? (
        <div className="border-t border-(--paper-3) pt-1">
          {entry(day, trip, detailed)}
        </div>
      ) : null,
    emptyDay: ({ day, trip }) => <EmptyBox>{entry(day, trip, true)}</EmptyBox>,
  };
}
