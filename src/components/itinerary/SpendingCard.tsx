import { FOCUS_RING } from "@/components/ui/styles";
import { cn } from "@/lib/cn";

import { formatCost } from "./format";

export interface SpendingDay {
  /** e.g. 「第 1 天」. */
  label: string;
  cost: number;
}

export interface SpendingCardProps {
  /** Sum of the trip's estimated costs, already added up by the page. */
  total: number;
  currency?: string;
  /** Per-day breakdown shown when expanded. */
  days?: SpendingDay[];
  expanded?: boolean;
  onToggleExpanded?: () => void;
  className?: string;
}

/** Overlapping circles in the top half of the card. */
function SpendPattern() {
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 top-0 h-36 w-full text-spend-pattern"
      viewBox="0 0 260 140"
      preserveAspectRatio="xMidYMin slice"
      fill="currentColor"
      aria-hidden
    >
      <path d="M0 0h70a70 70 0 0 1-70 70Z" />
      <circle cx="132" cy="18" r="56" />
      <circle cx="224" cy="18" r="56" />
      <path d="M60 140a70 70 0 0 1 140 0Z" />
      <path d="M260 70a70 70 0 0 0-70 70h70Z" />
    </svg>
  );
}

/** Estimated spending for the whole trip in the sidebar; expands into a per-day list. */
export function SpendingCard({ total, currency, days = [], expanded = false, onToggleExpanded, className }: SpendingCardProps) {
  const canExpand = onToggleExpanded !== undefined && days.length > 0;
  return (
    <section
      data-slot="spending-card"
      aria-label="預估花費"
      className={cn("relative overflow-hidden rounded-2xl bg-spend text-spend-foreground shadow-sm", className)}
    >
      <SpendPattern />
      <div className="relative flex min-h-40 flex-col justify-between gap-6 p-4">
        <p className="text-xs font-semibold tracking-widest text-spend-muted uppercase">Estimated spending</p>
        <div className="flex items-end justify-between gap-3">
          <p className="text-2xl font-bold">{formatCost(total, currency)}</p>
          {canExpand && (
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-expanded={expanded}
              aria-label={expanded ? "收合每日花費" : "展開每日花費"}
              className={cn("flex size-8 items-center justify-center rounded-full hover:bg-spend-pattern", FOCUS_RING)}
            >
              <svg
                className={cn("size-4 transition-transform", expanded && "rotate-180")}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          )}
        </div>
      </div>
      {expanded && days.length > 0 && (
        <ul className="relative mx-4 mb-4 divide-y divide-spend-foreground/40 border-t border-spend-foreground/40">
          {days.map((day) => (
            <li key={day.label} className="flex items-center justify-between py-2 text-sm">
              <span>{day.label}</span>
              <span className="font-medium">{formatCost(day.cost, currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
