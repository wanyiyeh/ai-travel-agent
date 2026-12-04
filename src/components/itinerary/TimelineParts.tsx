import { cva } from "class-variance-authority";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { TIME_OF_DAY_LABELS, type TimeOfDay } from "./format";

/** 早上 / 下午 / 晚上 centered between two hairlines, at the first item of each part of the day. */
export function TimeOfDayDivider({ timeOfDay, className }: { timeOfDay: TimeOfDay; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 py-2", className)}>
      <div className="h-px flex-1 bg-border" />
      <span className="text-2xs tracking-widest text-muted-foreground">{TIME_OF_DAY_LABELS[timeOfDay]}</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

/**
 * How to get here from the previous stop, e.g. 「步行約 10 分鐘」. Pass
 * `afterMeal` when a meal sits in between: the leg is still measured from the
 * previous stop, so the text says so.
 */
export function TravelConnector({ children, afterMeal = false }: { children: ReactNode; afterMeal?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-1 pl-4">
      <svg className="size-3.5 shrink-0 text-muted-foreground/60" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
      </svg>
      <span className="text-xs text-muted-foreground">
        {afterMeal && "從上一個景點："}
        {children}
      </span>
    </div>
  );
}

/**
 * Leading mark of every timeline row: a grip for stops and transit legs, the
 * meal emoji on a round fill for meals. It is the drag handle when
 * `handleProps` is given.
 */
export function TimelineMarker({
  tone,
  children,
  handleProps,
  label,
}: {
  tone: "stop" | "meal" | "transit";
  children: ReactNode;
  /** dnd-kit attributes and listeners; makes the marker the drag handle. */
  handleProps?: Record<string, unknown>;
  /** Tooltip for the handle, e.g. 「拖拉調整午餐的位置」. */
  label?: string;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        tone === "stop" && "size-8 text-muted-foreground/50",
        tone === "transit" && "size-8 text-transit-muted/60",
        tone === "meal" && "size-9 bg-meal-subtle text-base",
        handleProps && "cursor-grab active:cursor-grabbing",
      )}
      title={label}
      data-print-hidden={handleProps ? true : undefined}
      data-drag-handle={handleProps ? true : undefined}
      {...handleProps}
    >
      {children}
    </div>
  );
}

/** The grip drawn inside a stop's marker. */
export function GripIcon() {
  return (
    <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeWidth={2.5} d="M5 9h14M5 15h14" />
    </svg>
  );
}

const itemCardVariants = cva("relative flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-4 py-4 shadow-sm sm:gap-4", {
  variants: {
    tone: {
      default: "bg-card text-card-foreground",
      transit: "overflow-hidden bg-transit text-transit-foreground",
    },
  },
  defaultVariants: { tone: "default" },
});

const actionTabVariants = cva("hidden shrink-0 items-center justify-center gap-2 rounded-2xl px-3 shadow-sm sm:flex", {
  variants: {
    tone: {
      default: "bg-card",
      transit: "bg-transit-action",
    },
  },
  defaultVariants: { tone: "default" },
});

export interface ItemCardProps {
  tone?: "default" | "transit";
  /** Usually a TimelineMarker. */
  leading?: ReactNode;
  children: ReactNode;
  /** Buttons in the tab on the right; on phones they move under the content. */
  actions?: ReactNode;
  /** Replaces the action tab, e.g. a bulk-edit checkbox. */
  aside?: ReactNode;
  /** Decoration painted behind the content, e.g. the transit card's shapes. */
  backdrop?: ReactNode;
  state?: "idle" | "loading" | "dragging";
  className?: string;
  "data-slot"?: string;
}

/**
 * The rounded card every timeline row sits in, with its actions in a
 * separate tab on the right. StopItem, MealItem and TransitLeg build on it.
 */
export function ItemCard({
  tone = "default",
  leading,
  children,
  actions,
  aside,
  backdrop,
  state = "idle",
  className,
  "data-slot": dataSlot = "item-card",
}: ItemCardProps) {
  const tab = aside ?? actions;
  return (
    <div
      data-slot={dataSlot}
      className={cn(
        "flex items-stretch gap-1 transition-opacity",
        state === "loading" && "opacity-50",
        state === "dragging" && "opacity-30",
        className,
      )}
    >
      <div className={itemCardVariants({ tone })}>
        {backdrop}
        {leading && <div className="relative">{leading}</div>}
        <div className="relative flex min-w-0 flex-1 flex-col gap-2">
          {children}
          {actions && !aside && <div className="flex gap-2 sm:hidden">{actions}</div>}
        </div>
      </div>
      {/* An aside (e.g. a checkbox) replaces the actions on every screen size. */}
      {tab && <div className={cn(actionTabVariants({ tone }), aside && "flex")}>{tab}</div>}
    </div>
  );
}
