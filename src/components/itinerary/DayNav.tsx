"use client";

import { useId, useState } from "react";

import { cn } from "@/lib/utils";

export interface DayNavProps {
  /** Number of days in the trip. */
  days: number;
  /** Each day's theme, e.g. 「抵達法國」; shown in the tooltip under 「第 1 天」. */
  themes?: (string | undefined)[];
  /** 1-based day currently in view. */
  active: number;
  onSelect: (day: number) => void;
  className?: string;
}

/**
 * A column of dots beside the itinerary, one per day; the dark one is the day
 * in view. Hovering or focusing a dot shows a tooltip with the day and its
 * theme (WCAG 1.4.13: it stays while the pointer is over it, and Esc hides it
 * without moving the pointer or focus).
 */
export function DayNav({ days, themes = [], active, onSelect, className }: DayNavProps) {
  const id = useId();
  const [dismissed, setDismissed] = useState<number>();

  return (
    <nav
      aria-label="跳到某一天"
      data-slot="day-nav" // z-10: the tooltips overlap the itinerary next to it, which comes later in the page.
      className={cn("relative z-10 flex flex-col items-center gap-1", className)}
    >
      {Array.from({ length: days }, (_, index) => {
        const day = index + 1;
        const current = day === active;
        const theme = themes[index];
        const tooltipId = `${id}-day-${day}`;
        return (
          <div
            key={day}
            className="group relative flex"
            onMouseLeave={() => setDismissed(undefined)}
            onBlur={() => setDismissed(undefined)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setDismissed(day);
            }}
          >
            <button
              type="button"
              onClick={() => onSelect(day)}
              aria-label={`第 ${day} 天`}
              aria-describedby={theme ? tooltipId : undefined}
              aria-current={current ? "true" : undefined}
              className={cn(
                "flex size-4 items-center justify-center rounded-full",
                "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              )}
            >
              <span
                className={cn(
                  "size-1 rounded-full transition-[background-color,scale]",
                  current
                    ? "bg-foreground"
                    : "bg-muted-foreground/50 group-hover:scale-150 group-hover:bg-muted-foreground",
                )}
              />
            </button>
            {/* The bridge (pl-2) keeps the tooltip open while the pointer moves onto it. */}
            <div
              role="tooltip"
              id={tooltipId}
              className={cn(
                "pointer-events-none invisible absolute top-1/2 left-full z-20 -translate-y-1/2 pl-2 opacity-0 transition-opacity",
                "group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100",
                "group-has-focus-visible:visible group-has-focus-visible:opacity-100",
                dismissed === day && "hidden",
              )}
            >
              <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-popover px-3 py-2 whitespace-nowrap text-popover-foreground shadow-md">
                <span className="text-2xs text-muted-foreground">第 {day} 天</span>
                {theme && <span className="text-sm font-semibold">{theme}</span>}
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
