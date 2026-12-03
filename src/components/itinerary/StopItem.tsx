import type { ReactNode } from "react";

import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";

import { formatCost, formatDuration } from "./format";
import { GripIcon, TimelineMarker } from "./TimelineParts";

export interface StopWarning {
  /** Short badge text, e.g. 「可疑」「重複」. */
  label: string;
  /** Tooltip explaining why. */
  reason?: string;
}

export interface StopItemProps {
  /** 1-based number shown on the right; transit legs take no number. */
  index: number;
  name: string;
  description?: string;
  address?: string;
  durationMinutes?: number;
  /** A 固定行程's booked time; replaces the duration line. */
  fixedTime?: { start: string; end: string };
  cost?: number;
  currency?: string;
  /** 固定行程: pinned with 📌. */
  fixed?: boolean;
  warnings?: StopWarning[];
  /** Photo thumbnail (PlacePhotoThumb); hidden while editing. */
  media?: ReactNode;
  /** Under the address: 「照片與詳情」, map link. */
  details?: ReactNode;
  /** Extra lines under duration and cost, e.g. tour links. */
  extra?: ReactNode;
  /** Icon buttons (edit, swap, move, delete). Shown on the right on desktop and under the content on phones. */
  actions?: ReactNode;
  /** Replaces the right-hand actions, e.g. a bulk-edit checkbox. */
  aside?: ReactNode;
  /** Replaces the content with an edit form. */
  editor?: ReactNode;
  /** dnd-kit attributes and listeners for the marker. */
  handleProps?: Record<string, unknown>;
  state?: "idle" | "loading" | "dragging";
  className?: string;
}

/**
 * One place in a day's timeline. Presentation only: everything interactive
 * (photo, details dialog, actions, drag) comes in through props, so the
 * itinerary page owns the data and API calls.
 */
export function StopItem({
  index,
  name,
  description,
  address,
  durationMinutes,
  fixedTime,
  cost,
  currency,
  fixed = false,
  warnings = [],
  media,
  details,
  extra,
  actions,
  aside,
  editor,
  handleProps,
  state = "idle",
  className,
}: StopItemProps) {
  const editing = editor !== undefined;
  return (
    <div
      data-slot="stop-item"
      className={cn(
        "flex gap-3 border-b border-muted pb-6 transition-opacity last:border-b-0 last:pb-0 sm:gap-4",
        state === "loading" && "opacity-50",
        state === "dragging" && "opacity-30",
        className,
      )}
    >
      <TimelineMarker tone="stop" handleProps={editing || state === "loading" ? undefined : handleProps}>
        <GripIcon />
      </TimelineMarker>
      {!editing && media}

      <div className="min-w-0 flex-1">
        {editing ? (
          editor
        ) : (
          <>
            <div className="mb-1 flex items-start gap-1.5">
              <p className="leading-snug font-semibold text-foreground">
                {fixed && <span aria-label="固定行程">📌 </span>}
                {name}
              </p>
              {warnings.map((warning) => (
                <Badge key={warning.label} variant="warning" title={warning.reason} className="mt-0.5">
                  {warning.label}
                </Badge>
              ))}
            </div>
            {description && <p className="mb-2 text-sm leading-relaxed text-muted-foreground">{description}</p>}
            {address && (
              <p className="mb-1.5 line-clamp-1 flex items-center gap-1 text-2xs leading-tight text-muted-foreground">
                <svg className="size-3 shrink-0 opacity-60" fill="currentColor" viewBox="0 0 20 20" aria-hidden>
                  <path
                    fillRule="evenodd"
                    d="M9.69 18.933l.003.001C9.89 19.02 10 19 10 19s.11.02.308-.066l.002-.001.006-.003.018-.008a5.741 5.741 0 00.281-.14c.186-.096.446-.24.757-.433.62-.384 1.445-.966 2.274-1.765C15.302 14.988 17 12.493 17 9A7 7 0 103 9c0 3.492 1.698 5.988 3.355 7.584a13.731 13.731 0 002.273 1.765 11.842 11.842 0 00.976.544l.062.029.018.008.006.003zM10 11.25a2.25 2.25 0 100-4.5 2.25 2.25 0 000 4.5z"
                    clipRule="evenodd"
                  />
                </svg>
                {address}
              </p>
            )}
            {details && <div className="mb-1.5">{details}</div>}
            {fixedTime ? (
              <p className="text-xs font-medium text-info">
                🕒 {fixedTime.start}～{fixedTime.end}
              </p>
            ) : (
              durationMinutes !== undefined &&
              durationMinutes > 0 && <p className="text-xs font-medium text-info">⏱ {formatDuration(durationMinutes)}</p>
            )}
            {cost !== undefined && (
              <p className="mt-0.5 text-xs font-medium text-success">
                {cost === 0 ? "免費" : `💴 ${formatCost(cost, currency)}`}
              </p>
            )}
            {extra}
            {actions && <div className="mt-1 -ml-2.5 flex gap-1 sm:hidden">{actions}</div>}
          </>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">
          {index}
        </span>
        {aside ?? (!editing && actions && <div className="hidden gap-1 sm:flex">{actions}</div>)}
      </div>
    </div>
  );
}
