import type { ReactNode } from "react";

import { formatCost, formatDuration } from "./format";
import { GripIcon, ItemCard, TimelineMarker } from "./TimelineParts";

export interface TransitLegProps {
  /** e.g. 「新幹線 東京 → 京都」; the heading when `from` and `to` are missing. */
  name: string;
  /** Departure and arrival, drawn as 「From 東京 → To 京都」. */
  from?: string;
  to?: string;
  description?: string;
  durationMinutes?: number;
  /** Omit or 0 when the fare isn't estimated: shows 「費用未估算」. */
  cost?: number;
  currency?: string;
  /** Next to the cities: the ⓘ details button. */
  details?: ReactNode;
  /** Round icon buttons in the tan tab on the right. */
  actions?: ReactNode;
  /** dnd-kit attributes and listeners for the grip. */
  handleProps?: Record<string, unknown>;
  className?: string;
}

function ClockIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-13a.75.75 0 00-1.5 0v5c0 .2.08.39.22.53l3 3a.75.75 0 101.06-1.06l-2.78-2.78V5z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Rust blob, slate circle and olive cloud on the right of the card. */
function TransitBackdrop() {
  return (
    <svg
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-64 max-w-[60%]"
      viewBox="0 0 260 88"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden
    >
      <path
        className="fill-decor-rust"
        d="M38 -6c10-6 22 2 24 12 9-4 20 3 18 13-2 8-11 11-18 9 3 9-4 18-13 16-6-1-9-7-9-12-8 4-18-1-18-10 0-7 6-11 12-11-6-7-2-16 4-17z"
      />
      <circle className="fill-decor-slate" cx="128" cy="76" r="40" />
      <path
        className="fill-decor-olive"
        d="M214 2c8-6 19-2 21 7 9-3 18 4 16 13 8 3 10 13 3 18 5 7 0 17-9 16-1 9-11 13-18 8-6 7-17 5-19-4-9 2-16-6-13-14-8-4-7-15 1-18-3-9 6-16 14-13 0-5 1-10 4-13z"
      />
    </svg>
  );
}

/**
 * A transit day's ride between cities (ADR-0009): a leg, not a place, so it
 * has no number or photo, and stops can be dragged before or after it but it
 * keeps its place.
 */
export function TransitLeg({
  name,
  from,
  to,
  description,
  durationMinutes,
  cost,
  currency,
  details,
  actions,
  handleProps,
  className,
}: TransitLegProps) {
  return (
    <ItemCard
      data-slot="transit-leg"
      tone="transit"
      className={className}
      backdrop={<TransitBackdrop />}
      leading={
        <TimelineMarker tone="transit" handleProps={handleProps}>
          <GripIcon />
        </TimelineMarker>
      }
      actions={actions}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2 pr-24 sm:pr-40">
        {from && to ? (
          <div className="flex items-end gap-3" aria-label={name}>
            <div className="flex flex-col">
              <span className="text-2xs text-transit-muted">From</span>
              <span className="text-lg leading-tight font-semibold">{from}</span>
            </div>
            <span className="pb-1 text-transit-muted" aria-hidden>
              →
            </span>
            <div className="flex flex-col">
              <span className="text-2xs text-transit-muted">To</span>
              <span className="text-lg leading-tight font-semibold">{to}</span>
            </div>
            {details && <span className="pb-1">{details}</span>}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 leading-snug font-semibold">
            {name}
            {details}
          </p>
        )}
        <p className="flex items-center gap-3 text-xs font-medium tracking-wide text-transit-muted">
          {durationMinutes !== undefined && durationMinutes > 0 && (
            <span className="flex items-center gap-1">
              <ClockIcon />
              {formatDuration(durationMinutes)}
            </span>
          )}
          <span>{cost !== undefined && cost > 0 ? formatCost(cost, currency) : "費用未估算"}</span>
        </p>
      </div>
      {description && <p className="pr-24 text-xs leading-relaxed text-transit-muted sm:pr-40">{description}</p>}
    </ItemCard>
  );
}
