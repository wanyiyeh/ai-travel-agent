import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { TIME_OF_DAY_LABELS, type TimeOfDay } from "./format";

/** 早上 / 下午 / 晚上 label with a hairline, at the first item of each part of the day. */
export function TimeOfDayDivider({ timeOfDay, className }: { timeOfDay: TimeOfDay; className?: string }) {
  return (
    <div className={cn("mb-1 flex items-center gap-2 py-2", className)}>
      <span className="text-xs font-semibold tracking-wider text-muted-foreground">{TIME_OF_DAY_LABELS[timeOfDay]}</span>
      <div className="h-px flex-1 bg-muted" />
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
    <div className="mb-1 flex items-center gap-2 py-1.5 pl-1">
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

/** Round icon at the start of every timeline row; the drag handle when `handleProps` is given. */
export function TimelineMarker({
  tone,
  children,
  handleProps,
  label,
}: {
  tone: "stop" | "meal";
  children: ReactNode;
  /** dnd-kit attributes and listeners; makes the marker the drag handle. */
  handleProps?: Record<string, unknown>;
  /** Tooltip for the handle, e.g. 「拖拉調整午餐的位置」. */
  label?: string;
}) {
  return (
    <div
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full text-base",
        tone === "stop" ? "bg-info-subtle text-muted-foreground" : "bg-meal-subtle",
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
    <svg className="size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
    </svg>
  );
}
