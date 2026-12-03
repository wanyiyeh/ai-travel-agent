import { cva } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";

import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { DISABLED, FOCUS_RING } from "@/components/ui/styles";
import { cn } from "@/lib/cn";

import { formatCost, formatDuration } from "./format";

export type DayKind = "default" | "locked" | "transit";

const headerVariants = cva("px-5 py-4 text-day-header-foreground", {
  variants: {
    kind: {
      default: "bg-(image:--day-header)",
      locked: "bg-(image:--day-header-locked)",
      transit: "bg-(image:--day-header-transit)",
    },
  },
  defaultVariants: { kind: "default" },
});

export interface DayCardProps {
  /** 1-based day number. */
  day: number;
  theme?: string;
  /** `locked`: one full-day attraction (整天鎖定); `transit`: a cross-border travel day. */
  kind?: DayKind;
  /** Transit days: the next city. */
  transitTo?: string;
  totalDurationMinutes?: number;
  /** Omit to hide the cost line. */
  cost?: number;
  currency?: string;
  /** e.g. 「日落約 16:30・這個月常下雨，記得帶傘」. */
  weatherNote?: string;
  /** Lodging line, e.g. 「Hotel Kanra Kyoto · 烏丸」. */
  lodging?: string;
  /** Header buttons, usually `DayHeaderAction`s (重算交通, 導航, 編輯本日). */
  actions?: ReactNode;
  /** Next to 「前往 X」 on transit days, e.g. a remove-city action. */
  transitActions?: ReactNode;
  /** Replaces duration and cost while the day is being recalculated. */
  busyLabel?: string;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Shown above the timeline, e.g. 「載入地點名稱中…」. */
  notice?: ReactNode;
  /** The timeline: StopItem, MealItem, TransitLeg, TimeOfDayDivider, TravelConnector. */
  children?: ReactNode;
  id?: string;
  className?: string;
}

/** One day of an itinerary: a colored header band and the day's timeline. Presentation only. */
export function DayCard({
  day,
  theme,
  kind = "default",
  transitTo,
  totalDurationMinutes,
  cost,
  currency,
  weatherNote,
  lodging,
  actions,
  transitActions,
  busyLabel,
  collapsed = false,
  onToggleCollapsed,
  notice,
  children,
  id,
  className,
}: DayCardProps) {
  const title = (
    <>
      <svg
        className={cn("size-4 shrink-0 opacity-80 transition-transform duration-200", collapsed && "-rotate-90")}
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
      <span className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-bold">
        <span className="shrink-0">第 {day} 天</span>
        {kind === "locked" && <HeaderTag>🔒 整天鎖定</HeaderTag>}
        {kind === "transit" && <HeaderTag>⇉ 跨國移動日</HeaderTag>}
        {theme && <span className="truncate text-sm font-normal opacity-90">· {theme}</span>}
      </span>
    </>
  );

  return (
    <Card id={id} padding="none" className={cn("overflow-hidden", className)} data-slot="day-card">
      <div className={headerVariants({ kind })}>
        <div className="flex items-center justify-between gap-3">
          {onToggleCollapsed ? (
            // The title is the collapse toggle, so it stays visible when printing (globals.css).
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-expanded={!collapsed}
              className={cn("flex min-w-0 items-center gap-2 rounded-md text-left", FOCUS_RING, "focus-visible:ring-day-header-foreground focus-visible:ring-offset-0")}
              data-print-show
            >
              {title}
            </button>
          ) : (
            <div className="flex min-w-0 items-center gap-2">{title}</div>
          )}
          {kind === "transit" && transitTo && (
            <div className="flex shrink-0 items-center gap-2 text-sm opacity-90">
              <span>📍 前往 {transitTo}</span>
              {transitActions}
            </div>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          {busyLabel ? (
            <span className="flex items-center gap-1.5 opacity-80">
              <Spinner className="size-3.5" />
              {busyLabel}
            </span>
          ) : (
            <>
              {totalDurationMinutes !== undefined && totalDurationMinutes > 0 && (
                <span className="opacity-90">總時長：{formatDuration(totalDurationMinutes)}</span>
              )}
              {cost !== undefined && <span className="opacity-90">預估花費：{formatCost(cost, currency)}</span>}
            </>
          )}
          {weatherNote && <span className="opacity-90">{weatherNote}</span>}
          {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
        </div>

        {lodging && (
          <p className="mt-2 flex items-center gap-1.5 text-xs opacity-80">
            <span aria-hidden>🛏</span>
            住宿建議：{lodging}
          </p>
        )}
      </div>

      {!collapsed && (
        <div className="p-4 sm:p-5">
          {notice && <p className="mb-3 text-xs text-muted-foreground">{notice}</p>}
          {children}
        </div>
      )}
    </Card>
  );
}

function HeaderTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-day-header-foreground/25 px-2 py-0.5 text-xs font-semibold">
      {children}
    </span>
  );
}

/** A translucent button that sits on the colored day header. Pass `href` for a link (導航). */
export function DayHeaderAction({
  className,
  href,
  ...props
}: ComponentProps<"button"> & { href?: string }) {
  const classes = cn(
    "inline-flex items-center gap-1 rounded-md bg-day-header-foreground/20 px-2.5 py-1 text-xs font-medium text-day-header-foreground transition-colors hover:bg-day-header-foreground/30 [&_svg]:size-3.5",
    FOCUS_RING,
    "focus-visible:ring-day-header-foreground focus-visible:ring-offset-0",
    DISABLED,
    "disabled:opacity-30",
    className,
  );
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={classes} data-print-hidden>
        {props.children}
      </a>
    );
  }
  return <button type="button" className={classes} {...props} />;
}
