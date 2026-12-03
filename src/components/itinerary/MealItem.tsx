import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import type { MealType } from "@/types/itinerary";

import { formatCost } from "./format";
import { TimelineMarker } from "./TimelineParts";

export const MEAL_LABELS: Record<MealType, { label: string; icon: string }> = {
  breakfast: { label: "早餐", icon: "🌅" },
  lunch: { label: "午餐", icon: "☀️" },
  snack: { label: "點心", icon: "🍰" },
  dinner: { label: "晚餐", icon: "🌙" },
  nightcap: { label: "小酌", icon: "🍷" },
};

export interface MealItemProps {
  mealType: MealType;
  /** Omit for an empty slot: a dashed placeholder with `actions` (e.g. 「選擇午餐」). */
  name?: string;
  description?: string;
  address?: string;
  cost?: number;
  currency?: string;
  /** `cost` is a floor (「NT$ 2,000 起」). */
  costFrom?: boolean;
  /** A reservation (固定行程) standing in for the meal. */
  fixed?: boolean;
  /** e.g. 「第 2 次・上次在第 3 天」. */
  repeatNote?: string;
  media?: ReactNode;
  details?: ReactNode;
  /** Replaces the plain cost line, e.g. an inline price editor. */
  costSlot?: ReactNode;
  /** Text actions on the right: 換一家, 刪除. */
  actions?: ReactNode;
  /** dnd-kit attributes and listeners: lunch, snack and dinner can move. */
  handleProps?: Record<string, unknown>;
  className?: string;
}

/** A meal inside a day's timeline, or an empty slot for one. Presentation only. */
export function MealItem({
  mealType,
  name,
  description,
  address,
  cost,
  currency,
  costFrom = false,
  fixed = false,
  repeatNote,
  media,
  details,
  costSlot,
  actions,
  handleProps,
  className,
}: MealItemProps) {
  const { label, icon } = MEAL_LABELS[mealType];
  return (
    <div data-slot="meal-item" className={cn("flex gap-3 sm:gap-4", className)}>
      <TimelineMarker tone="meal" handleProps={handleProps} label={handleProps ? `拖拉調整${label}的位置` : undefined}>
        <span aria-hidden>{icon}</span>
      </TimelineMarker>

      {name === undefined ? (
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {actions && <div className="flex items-center gap-3">{actions}</div>}
        </div>
      ) : (
        <>
          {media}
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-meal">
                  {label}
                  {repeatNote && (
                    <span className="ml-1.5 rounded-sm bg-muted px-1.5 py-0.5 font-normal text-muted-foreground">
                      {repeatNote}
                    </span>
                  )}
                </p>
                <p className="leading-snug font-semibold text-foreground">
                  {fixed && <span aria-label="固定行程">📌 </span>}
                  {name}
                </p>
              </div>
              {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
            </div>
            {description && <p className="mt-1 text-sm leading-snug text-muted-foreground">{description}</p>}
            {address && <p className="mt-1 line-clamp-1 text-xs leading-tight text-muted-foreground">{address}</p>}
            {details && <div className="mt-1">{details}</div>}
            {costSlot ??
              (cost !== undefined && (
                <p className="mt-1 text-xs font-medium text-success">{formatCost(cost, currency, { from: costFrom })}</p>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
