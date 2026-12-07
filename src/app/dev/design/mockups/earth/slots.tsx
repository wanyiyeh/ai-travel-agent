"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLayoutEffect, useRef, type ReactNode } from "react";

import { StopItem } from "@/components/itinerary/StopItem";
import { TransitLeg } from "@/components/itinerary/TransitLeg";
import { cn } from "@/lib/utils";

import { DetailsLink, ItemActions, TRIP_CURRENCY, TRIP_STOPS, TRIP_TRANSIT } from "../../_preview/itineraryFixtures";

// The mock-up's timeline rows: sample data, and the sortable wrapper that
// turns a StopItem or TransitLeg into a dnd-kit item.

type Stop = { name: string; description: string; durationMinutes: number; cost: number; rating: number };
export type Slot = { id: string; timeOfDay: "morning" | "afternoon"; stop?: Stop; transit?: boolean };
export type Slots = Record<number, Slot[]>;

const [LUXEMBOURG, SAINT_GERMAIN, PISA] = TRIP_STOPS;

export const INITIAL_SLOTS: Slots = {
  1: [
    { id: "1a", timeOfDay: "morning", stop: LUXEMBOURG },
    { id: "1b", timeOfDay: "morning", stop: SAINT_GERMAIN },
    { id: "1c", timeOfDay: "afternoon", stop: LUXEMBOURG },
  ],
  2: [{ id: "2a", timeOfDay: "morning", stop: SAINT_GERMAIN }],
  3: [{ id: "3a", timeOfDay: "afternoon", stop: LUXEMBOURG }],
  4: [
    { id: "4a", timeOfDay: "morning", stop: LUXEMBOURG },
    { id: "4b", timeOfDay: "morning", stop: SAINT_GERMAIN },
    { id: "4c", timeOfDay: "afternoon", stop: LUXEMBOURG },
    { id: "4t", timeOfDay: "afternoon", transit: true },
    { id: "4d", timeOfDay: "afternoon", stop: PISA },
  ],
  5: [{ id: "5a", timeOfDay: "morning", stop: PISA }],
};

/** How long a row takes to fold away or unfold. */
export const COLLAPSE_MS = 220;

export function slotLabel(slot: Slot | undefined): string {
  return slot?.stop?.name ?? (slot?.transit ? TRIP_TRANSIT.name : "項目");
}

interface SlotCardProps {
  slot: Slot;
  /** 1-based stop number, read out to screen readers. */
  index: number;
  actions?: ReactNode;
  handleProps?: Record<string, unknown>;
  /** The original row while its copy is being dragged. */
  placeholder?: boolean;
  /** The copy that follows the pointer: raised and slightly tilted. */
  lifted?: boolean;
}

/** One row as it looks in the list, or lifted in the drag overlay. */
export function SlotCard({ slot, index, actions, handleProps, placeholder = false, lifted = false }: SlotCardProps) {
  const className = cn(lifted && "scale-102 -rotate-1 cursor-grabbing shadow-xl");
  if (slot.transit) {
    return (
      <TransitLeg
        {...TRIP_TRANSIT}
        currency={TRIP_CURRENCY}
        details={<DetailsLink />}
        actions={actions}
        handleProps={handleProps}
        className={className}
      />
    );
  }
  if (!slot.stop) return null;
  return (
    <StopItem
      index={index}
      {...slot.stop}
      currency={TRIP_CURRENCY}
      details={<DetailsLink />}
      actions={actions}
      handleProps={handleProps}
      state={placeholder ? "dragging" : "idle"}
      className={className}
    />
  );
}

/**
 * A row that can be dragged by its grip. Transit legs keep their place
 * (ADR-0009): stops move around them, so they have no grip.
 */
export function SortableSlot({
  slot,
  index,
  onEdit,
  onDelete,
  composer,
  collapsed = false,
  animateEnter = false,
}: {
  slot: Slot;
  index: number;
  onEdit: () => void;
  onDelete: () => void;
  /** The floating composer, when this row's edit button opened it. */
  composer?: ReactNode;
  /**
   * Folds the row to nothing, so the rows under it slide up: while it is
   * being deleted, and while it is dragged outside the itinerary.
   */
  collapsed?: boolean;
  /** Unfold from nothing when it appears, e.g. brought back by 復原. */
  animateEnter?: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: slot.id,
    disabled: slot.transit,
  });

  const row = useRef<HTMLDivElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const folds = useRef<Animation[]>([]);
  const firstRender = useRef(true);

  // Fold by animating the measured height to 0 (and the 12px gap above it
  // with a negative margin), so the rows below slide up instead of jumping.
  useLayoutEffect(() => {
    const first = firstRender.current;
    firstRender.current = false;
    if (first && !collapsed && !animateEnter) return;
    if (!row.current || !box.current) return;

    for (const animation of folds.current) animation.cancel();
    const open = { height: `${box.current.scrollHeight}px`, opacity: 1 };
    const shut = { height: "0px", opacity: 0 };
    const options: KeyframeAnimationOptions = {
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : COLLAPSE_MS,
      easing: "ease-out",
      fill: "forwards",
    };
    folds.current = [
      box.current.animate(collapsed ? [open, shut] : [shut, open], options),
      row.current.animate(collapsed ? [{ marginTop: "0px" }, { marginTop: "-12px" }] : [{ marginTop: "-12px" }, { marginTop: "0px" }], options),
    ];
    // Once open again, drop the animation so the row goes back to its natural height.
    if (!collapsed) {
      for (const animation of folds.current) animation.finished.then(() => animation.cancel()).catch(() => {});
    }
  }, [collapsed, animateEnter]);

  return (
    <div
      ref={(node) => {
        row.current = node;
        setNodeRef(node);
      }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative", composer && "z-20")}
      aria-hidden={collapsed || undefined}
    >
      {/* overflow-hidden for the fold; -m-2 p-2 leaves room for the card's shadow. */}
      <div ref={box} className="-m-2 overflow-hidden p-2">
        <SlotCard
          slot={slot}
          index={index}
          placeholder={isDragging}
          handleProps={
            slot.transit
              ? undefined
              : { ...attributes, ...listeners, ref: setActivatorNodeRef, "aria-label": `拖拉調整「${slotLabel(slot)}」的位置` }
          }
          actions={<ItemActions onEdit={onEdit} onDelete={onDelete} />}
        />
      </div>
      {composer}
    </div>
  );
}
