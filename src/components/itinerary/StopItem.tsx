import type { ReactNode } from "react";

import { Badge } from "@/components/ui/Badge";

import { formatCost, formatDuration } from "./format";
import { GripIcon, ItemCard, TimelineMarker } from "./TimelineParts";

export interface StopWarning {
  /** Short badge text, e.g. 「可疑」「重複」. */
  label: string;
  /** Tooltip explaining why. */
  reason?: string;
}

export interface StopItemProps {
  /** 1-based position in the day; read out to screen readers, not drawn. */
  index: number;
  name: string;
  description?: string;
  address?: string;
  durationMinutes?: number;
  /** A 固定行程's booked time; replaces the duration. */
  fixedTime?: { start: string; end: string };
  cost?: number;
  currency?: string;
  /** Google rating, e.g. 4.7. */
  rating?: number;
  /** 固定行程: pinned with 📌. */
  fixed?: boolean;
  warnings?: StopWarning[];
  /** Photo thumbnail (PlacePhotoThumb); hidden while editing. */
  media?: ReactNode;
  /** Next to the name: the ⓘ button that opens 照片與詳情. */
  details?: ReactNode;
  /** Extra lines under the meta line, e.g. tour links. */
  extra?: ReactNode;
  /** Round icon buttons (Button variant="soft" shape="round"). Shown in the tab on the right; under the content on phones. */
  actions?: ReactNode;
  /** Replaces the action tab, e.g. a bulk-edit checkbox. */
  aside?: ReactNode;
  /** Replaces the content with an edit form. */
  editor?: ReactNode;
  /** dnd-kit attributes and listeners for the grip. */
  handleProps?: Record<string, unknown>;
  state?: "idle" | "loading" | "dragging";
  className?: string;
}

function StarIcon() {
  return (
    <svg className="size-3" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path d="M10 1.5l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L10 14.9l-5.3 2.9 1.1-5.9L1.4 7.8l6-.8L10 1.5z" />
    </svg>
  );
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
  rating,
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
  const time = fixedTime
    ? `🕒 ${fixedTime.start}～${fixedTime.end}`
    : durationMinutes !== undefined && durationMinutes > 0
      ? formatDuration(durationMinutes)
      : undefined;
  const price = cost === undefined ? undefined : formatCost(cost, currency);
  const meta = [time, price].filter(Boolean);

  return (
    <ItemCard
      data-slot="stop-item"
      state={state}
      className={className}
      leading={
        <TimelineMarker tone="stop" handleProps={editing || state === "loading" ? undefined : handleProps}>
          <GripIcon />
        </TimelineMarker>
      }
      actions={editing ? undefined : actions}
      aside={aside}
    >
      {editing ? (
        editor
      ) : (
        <div className="flex min-w-0 gap-4">
          {media}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="sr-only">第 {index} 個景點：</span>
                <p className="text-base leading-snug font-semibold text-foreground">
                  {fixed && <span aria-label="固定行程">📌 </span>}
                  {name}
                </p>
                {details}
                {warnings.map((warning) => (
                  <Badge key={warning.label} variant="warning" title={warning.reason}>
                    {warning.label}
                  </Badge>
                ))}
              </div>
              {rating !== undefined && (
                <span className="flex shrink-0 items-center gap-0.5 pt-1 text-xs font-medium text-foreground">
                  <StarIcon />
                  <span className="sr-only">評分</span>
                  {rating.toFixed(1)}
                </span>
              )}
            </div>
            {description && <p className="text-sm leading-relaxed text-foreground/85">{description}</p>}
            {(meta.length > 0 || address) && (
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {meta.map((item) => (
                  <span key={item}>{item}</span>
                ))}
                {address && <span className="line-clamp-1 min-w-0">{address}</span>}
              </p>
            )}
            {extra}
          </div>
        </div>
      )}
    </ItemCard>
  );
}
