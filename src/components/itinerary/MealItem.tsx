import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { MealType } from "@/types/itinerary";

import { formatCost } from "./format";
import { GripIcon, ItemCard, TimelineMarker } from "./TimelineParts";

export const MEAL_LABELS: Record<MealType, { label: string }> = {
  breakfast: { label: "早餐" },
  lunch: { label: "午餐" },
  snack: { label: "點心" },
  dinner: { label: "晚餐" },
  nightcap: { label: "小酌" },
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
  /** Round icon buttons, the same as StopItem's (編輯、刪除). In the tab on the right; under the content on phones. */
  actions?: ReactNode;
  /** dnd-kit attributes and listeners: lunch, snack and dinner can move. Without it the grip is left out. */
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
  const { label } = MEAL_LABELS[mealType];
  // Same leading grip as a stop; meals that keep their place (breakfast,
  // nightcap) get an empty marker so the content still lines up.
  const marker = (
    <TimelineMarker tone="stop" handleProps={handleProps} label={handleProps ? `拖拉調整${label}的位置` : undefined}>
      {handleProps && <GripIcon />}
    </TimelineMarker>
  );

  if (name === undefined) {
    return (
      <div
        data-slot="meal-item"
        className={cn("flex items-center gap-3 rounded-3xl border border-dashed border-border px-4 py-3", className)}
      >
        {marker}
        <p className="flex-1 text-xs font-medium text-muted-foreground">{label}</p>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    );
  }

  return (
    <ItemCard data-slot="meal-item" className={className} leading={marker} actions={actions}>
      <div className="flex min-w-0 gap-4">
        {media}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-xs font-medium text-meal">
            {label}
            {repeatNote && (
              <span className="ml-1.5 rounded-sm bg-muted px-1.5 py-0.5 font-normal text-muted-foreground">{repeatNote}</span>
            )}
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <p className="leading-snug font-semibold text-foreground">
              {fixed && <span aria-label="固定行程">📌 </span>}
              {name}
            </p>
            {details}
          </div>
          {description && <p className="text-sm leading-snug text-foreground/85">{description}</p>}
          {address && <p className="line-clamp-1 text-xs leading-tight text-muted-foreground">{address}</p>}
          {costSlot ??
            (cost !== undefined && (
              <p className="text-xs text-muted-foreground">{formatCost(cost, currency, { from: costFrom })}</p>
            ))}
        </div>
      </div>
    </ItemCard>
  );
}
