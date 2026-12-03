import { cn } from "@/lib/cn";

import { formatCost, formatDuration } from "./format";

export interface TransitLegProps {
  /** e.g. 「新幹線 東京 → 京都」. */
  name: string;
  description?: string;
  durationMinutes?: number;
  /** Omit or 0 when the fare isn't estimated: shows 「費用未估算」. */
  cost?: number;
  currency?: string;
  className?: string;
}

/**
 * A transit day's ride between cities (ADR-0009): a leg, not a place, so it
 * has no number, photo or actions.
 */
export function TransitLeg({ name, description, durationMinutes, cost, currency, className }: TransitLegProps) {
  return (
    <div
      data-slot="transit-leg"
      className={cn(
        "flex items-start gap-3 rounded-lg border border-dashed border-transit-border bg-transit-subtle px-4 py-3",
        className,
      )}
    >
      <span className="mt-0.5 text-lg leading-none" aria-hidden>
        🚆
      </span>
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-semibold text-transit">{name}</p>
        {description && <p className="mt-0.5 text-sm leading-relaxed text-transit-muted">{description}</p>}
        <p className="mt-1 text-xs font-medium text-transit-muted">
          {durationMinutes !== undefined && durationMinutes > 0 && <>⏱ {formatDuration(durationMinutes)}</>}
          {cost !== undefined && cost > 0 ? (
            <span className="ml-2 text-success">💴 {formatCost(cost, currency)}</span>
          ) : (
            <span className="ml-2 opacity-80">費用未估算</span>
          )}
        </p>
        <p className="mt-1 text-2xs text-transit-muted opacity-80">移動日的交通，位置固定；景點可以拖到它的前面或後面。</p>
      </div>
    </div>
  );
}
