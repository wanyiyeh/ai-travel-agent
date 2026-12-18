"use client";

import { Plus } from "pulsoicon-react/icons/plus";
import { useState } from "react";

import { cn } from "@/lib/utils";

import type { Day, Item } from "../../../mockups/_kit/data";
import { useDragState } from "../../../mockups/_kit/dnd";
import { X } from "../../../mockups/_kit/icons";
import type { Trip } from "../../../mockups/_kit/useTrip";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import {
  AddRow,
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

// Variant: add at a chosen position, not just at the end. With a mouse, a ＋
// appears in the margin on the rule between two rows (hovering either row
// or the rule, like the leg text does); it opens the name field right there,
// between those two rows. Touch has no hover, so the ticket's bottom row
// 「＋ 加景點」 opens the same field with a 「放在」 picker; it is shown on
// every device so the feature can be found without hovering.

/** Where a new place goes: before the item at `index` (the list's length means last). */
type Slot = { dayId: string; index: number };

function slotLabel(list: Item[], index: number) {
  if (list.length === 0 || index >= list.length) return "加在最後";
  if (index === 0) return `加在「${list[0].name}」之前`;
  return `加在「${list[index - 1].name}」和「${list[index].name}」之間`;
}

/** The field plus its AI chip, for one slot. `picker` adds the 「放在」 select (the bottom entry). */
function SlotPanel({
  day,
  trip,
  index,
  picker,
  onPick,
  onClose,
}: {
  day: Day;
  trip: Trip;
  index: number;
  picker: boolean;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  const [sent, setSent] = useState(false);
  const list = itemsOf(trip, day);
  return (
    <div onClick={keepClick} className="flex flex-col gap-2 py-2">
      <div className="flex min-h-8 items-center gap-2 px-1">
        {picker && list.length > 0 ? (
          <label
            className={cn(
              TYPE.meta,
              "flex min-w-0 flex-1 items-center gap-2 text-(--ink-2)",
            )}
          >
            放在
            <select
              value={index}
              onChange={(event) => onPick(Number(event.target.value))}
              className={cn(
                TYPE.body,
                "min-h-11 min-w-0 flex-1 truncate rounded-lg bg-(--paper-2) px-2 text-(--ink) focus-visible:outline-2 focus-visible:outline-(--rust) sm:min-h-8 sm:flex-none",
              )}
            >
              <option value={0}>最前面</option>
              {list.map((item, position) => (
                <option key={item.id} value={position + 1}>
                  {position + 1 === list.length
                    ? `最後（「${item.name}」之後）`
                    : `「${item.name}」之後`}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p
            className={cn(TYPE.meta, "min-w-0 flex-1 truncate text-(--ink-2)")}
          >
            {slotLabel(list, index)}
          </p>
        )}
        <button
          type="button"
          aria-label="關閉"
          onClick={onClose}
          className={cn(ON_PAPER_BTN, "max-sm:size-11")}
        >
          <X />
        </button>
      </div>
      <PlaceSearch
        day={day}
        trip={trip}
        index={index}
        onClose={onClose}
        onAdded={onClose}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
        <AiChip
          onClick={() => {
            askNearby(
              trip,
              day,
              `第 ${day.day} 天${slotLabel(list, index).replace("加在", "")}，還能加什麼？`,
            );
            setSent(true);
          }}
        >
          問 AI 這裡能加什麼
        </AiChip>
        {sent && <SentNote />}
      </div>
    </div>
  );
}

/** The ＋ on the rule under a row. Mouse only: touch uses the bottom entry. Hidden while anything is being dragged. */
function GapPlus({ label, onClick }: { label: string; onClick: () => void }) {
  const { dragging } = useDragState();
  if (dragging) return null;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        ON_PAPER_BTN,
        // Centered on the 16px rule below this row, in the margin where the row's grip hangs.
        "absolute -bottom-2 -left-7 z-10 size-5 translate-y-1/2 bg-(--paper) ring-1 ring-(--paper-3) max-sm:-left-6 [&_svg]:size-3",
        // Same reveal as the leg text: this row hovered, the rule under it hovered, or keyboard focus.
        "opacity-0 transition-opacity focus-visible:opacity-100 [[data-row]:has(+li:hover)_&]:opacity-100 [[data-row]:hover_&]:opacity-100",
        "pointer-coarse:hidden",
      )}
    >
      <Plus animated={false} />
    </button>
  );
}

export function AddStopBetween() {
  const [slot, setSlot] = useState<Slot>();
  // Whether the open field came from the bottom entry (with the picker) or a ＋ between rows.
  const [fromBottom, setFromBottom] = useState(false);
  const close = () => setSlot(undefined);

  const bottom = (day: Day, trip: Trip) => {
    const list = itemsOf(trip, day);
    if (fromBottom && slot?.dayId === day.id) {
      return (
        <SlotPanel
          day={day}
          trip={trip}
          index={slot.index}
          picker
          onPick={(index) => setSlot({ dayId: day.id, index })}
          onClose={close}
        />
      );
    }
    return (
      <AddRow
        onClick={() => {
          setFromBottom(true);
          setSlot({ dayId: day.id, index: list.length });
        }}
      />
    );
  };

  return (
    <TicketsFrame
      slots={{
        rowBelow: ({ item, day, trip }) => {
          const list = itemsOf(trip, day);
          const index = list.findIndex((entry) => entry.id === item.id) + 1;
          const open =
            !fromBottom && slot?.dayId === day.id && slot.index === index;
          return open ? (
            <SlotPanel
              day={day}
              trip={trip}
              index={index}
              picker={false}
              onPick={() => {}}
              onClose={close}
            />
          ) : (
            <GapPlus
              label={`在「${item.name}」之後加景點`}
              onClick={() => {
                setFromBottom(false);
                setSlot({ dayId: day.id, index });
              }}
            />
          );
        },
        dayFooter: ({ day, trip }) =>
          itemsOf(trip, day).length > 0 ? (
            <div className="border-t border-(--paper-3) pt-1">
              {bottom(day, trip)}
            </div>
          ) : null,
        emptyDay: ({ day, trip }) => <EmptyBox>{bottom(day, trip)}</EmptyBox>,
      }}
    />
  );
}
