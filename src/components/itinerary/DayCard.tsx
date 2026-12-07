import type { ComponentProps, ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { ChevronDown } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

import { formatCost, formatDuration } from "./format";

export type DayKind = "default" | "locked" | "transit";

export interface DayCardProps {
  /** 1-based day number. */
  day: number;
  theme?: string;
  /** `locked`: one full-day attraction (整天鎖定); `transit`: a cross-border travel day. */
  kind?: DayKind;
  /** Transit days: the next city. */
  transitTo?: string;
  totalDurationMinutes?: number;
  /** Omit to hide the cost. */
  cost?: number;
  currency?: string;
  /** e.g. 「日落約 16:30・這個月常下雨，記得帶傘」. */
  weatherNote?: string;
  /** Lodging line, e.g. 「Hotel Kanra Kyoto · 烏丸」. */
  lodging?: string;
  /** Icon buttons on the right of the heading, usually `DayHeaderAction`s (編輯、刪除). */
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

const KIND_TAGS: Record<Exclude<DayKind, "default">, { label: string; variant: "info" | "warning" }> = {
  transit: { label: "跨國移動", variant: "info" },
  locked: { label: "整天鎖定", variant: "warning" },
};

/**
 * One day of an itinerary: a heading row over the day's timeline, separated
 * from the next day by a hairline. Collapsed, only the heading shows.
 * Presentation only.
 */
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
  const tag = kind === "default" ? undefined : KIND_TAGS[kind];
  const title = (
    <>
      <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-200", collapsed && "-rotate-90")} />
      <span className="shrink-0 text-lg font-bold">第 {day} 天</span>
      {theme && <span className="truncate text-base text-foreground">{theme}</span>}
    </>
  );

  const meta = [
    totalDurationMinutes !== undefined && totalDurationMinutes > 0
      ? `總時長 ${formatDuration(totalDurationMinutes)}`
      : undefined,
    cost !== undefined ? `預估 ${formatCost(cost, currency)}` : undefined,
    weatherNote,
    lodging ? `住宿：${lodging}` : undefined,
  ].filter(Boolean);

  return (
    <section id={id} data-slot="day-card" className={cn("border-b border-border", className)}>
      <div className="flex items-center justify-between gap-3 py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {onToggleCollapsed ? (
            // The title is the collapse toggle, so it stays visible when printing (globals.css).
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-expanded={!collapsed}
              className={cn(
                "flex min-w-0 items-center gap-3 rounded-md text-left",
                "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              )}
              data-print-show
            >
              {title}
            </button>
          ) : (
            <div className="flex min-w-0 items-center gap-3">{title}</div>
          )}
          {tag && <Badge variant={tag.variant}>{tag.label}</Badge>}
          {kind === "transit" && transitTo && (
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              前往 {transitTo}
              {transitActions}
            </span>
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>

      {(busyLabel || (!collapsed && meta.length > 0)) && (
        <p className="-mt-2 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 pl-7 text-xs text-muted-foreground">
          {busyLabel ? (
            <span className="flex items-center gap-1.5">
              <Spinner className="size-3.5" aria-hidden />
              {busyLabel}
            </span>
          ) : (
            meta.map((item) => <span key={item}>{item}</span>)
          )}
        </p>
      )}

      {!collapsed && (
        <div className="flex flex-col gap-3 pb-6">
          {notice && <p className="text-xs text-muted-foreground">{notice}</p>}
          {children}
        </div>
      )}
    </section>
  );
}

/** A quiet icon or text button in a day's heading (編輯、刪除、導航). Pass `href` for a link. */
export function DayHeaderAction({ className, href, ...props }: ComponentProps<"button"> & { href?: string }) {
  const classes = cn(
    "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-md px-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent active:bg-muted [&_svg]:size-4",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:cursor-not-allowed disabled:opacity-50",
    className,
  );
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={classes}
        aria-label={props["aria-label"]}
        title={props.title}
        data-print-hidden
      >
        {props.children}
      </a>
    );
  }
  return <button type="button" className={classes} {...props} />;
}
