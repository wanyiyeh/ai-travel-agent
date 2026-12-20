"use client";

import type { HTMLAttributes } from "react";
import type { Meal, MealType } from "@/types/itinerary";
import { InlinePriceEditor } from "@/components/InlinePriceEditor";
import { PlacePhotoThumb } from "@/components/PlacePhotoThumb";
import { buildItemMapsUrl } from "@/lib/googleMapsUrl";
import { Button } from "@/components/ui/button";
import { PlaceDetailsButton } from "@/components/PlaceDetailsButton";
import { PlaceTitleLink } from "@/components/PlaceTitleLink";
import { useShownDescription } from "@/components/PlaceDescription";

export const MEAL_META: Record<MealType, { label: string; icon: string }> = {
  breakfast: { label: "早餐", icon: "🌅" },
  lunch: { label: "午餐", icon: "☀️" },
  snack: { label: "點心", icon: "🍰" },
  dinner: { label: "晚餐", icon: "🌙" },
  nightcap: { label: "小酌", icon: "🍷" },
};

interface MealTimelineRowProps {
  mealType: MealType;
  meal: Meal | null;
  currency?: string;
  // False for a day without an id yet (mid-stream) — nothing to save against.
  editable: boolean;
  isPicking: boolean;
  onPick: () => void;
  onSaveCost: (value: number | undefined) => Promise<void>;
  /** Shown when this place already came earlier in the trip, e.g. "第 2 次・上次在第 3 天". */
  repeatNote?: string;
  /** Lunch, snack and dinner can be dragged within the day (ADR-0010): the icon is the handle. */
  dragHandle?: HTMLAttributes<HTMLDivElement>;
  /** Deletes the meal: no slot is left for it (ADR-0010). */
  onDelete?: () => void;
}

/**
 * A meal shown inline in a day's stop timeline (see lib/dayTimeline.ts for
 * where it's placed). Lunch, snack and dinner can be dragged by their icon;
 * breakfast and the 小酌 stay put. Any meal can be swapped, repriced or deleted.
 */
export function MealTimelineRow({
  mealType,
  meal,
  currency,
  editable,
  isPicking,
  onPick,
  onSaveCost,
  repeatNote,
  dragHandle,
  onDelete,
}: MealTimelineRowProps) {
  const { label, icon } = MEAL_META[mealType];
  const description = useShownDescription(meal ?? {});
  const deleteButton = editable &&
    !isPicking &&
    onDelete &&
    !meal?.fixedEvent && (
      <button
        onClick={onDelete}
        className="shrink-0 -my-2 py-2 sm:my-0 sm:py-0 text-xs text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
        title={`刪除${label}`}
      >
        刪除
      </button>
    );

  return (
    <div className="flex gap-3 sm:gap-4">
      <div
        className={`shrink-0 w-9 h-9 rounded-full bg-amber-50 dark:bg-amber-950/40 flex items-center justify-center text-base${
          dragHandle ? " cursor-grab active:cursor-grabbing" : ""
        }`}
        title={dragHandle ? `拖拉調整${label}的位置` : undefined}
        data-print-hidden={dragHandle ? true : undefined}
        {...dragHandle}
      >
        <span aria-hidden>{icon}</span>
      </div>

      {meal ? (
        <>
          <PlacePhotoThumb
            placeId={meal.placeId}
            photoName={meal.photoName}
            size={64}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  {label}
                  {editable &&
                    !isPicking &&
                    meal.autoPicked &&
                    !meal.fixedEvent && (
                      <Button
                        variant="link"
                        size="sm"
                        className="ml-1.5"
                        onClick={onPick}
                      >
                        自動挑選，可以換
                      </Button>
                    )}
                  {repeatNote && (
                    <span className="ml-1.5 rounded bg-zinc-100 px-1.5 py-0.5 font-normal text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                      {repeatNote}
                    </span>
                  )}
                </p>
                <p className="font-semibold text-zinc-800 dark:text-zinc-200 leading-snug">
                  {meal.fixedEvent && <span aria-label="固定行程">📌 </span>}
                  <PlaceTitleLink place={meal}>{meal.name}</PlaceTitleLink>
                </p>
              </div>
              {/* A reservation the traveler made isn't swapped for another place. */}
              <div className="shrink-0 flex items-center gap-3">
                {editable && !isPicking && !meal.fixedEvent && (
                  <button
                    onClick={onPick}
                    className="-my-2 py-2 sm:my-0 sm:py-0 text-xs text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                  >
                    換一家
                  </button>
                )}
                {deleteButton}
              </div>
            </div>
            {description && (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 leading-snug">
                {description}
              </p>
            )}
            {meal.address && (
              <div className="flex items-center gap-1 mt-1">
                <span className="text-xs text-zinc-400 dark:text-zinc-500 leading-tight line-clamp-1">
                  {meal.address}
                </span>
                {meal.placeId && (
                  <a
                    href={buildItemMapsUrl({ ...meal, placeId: meal.placeId })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-xs text-blue-400 hover:text-blue-600 dark:text-blue-500 dark:hover:text-blue-300 transition-colors"
                    title="在 Google Maps 上導航"
                  >
                    ↗
                  </a>
                )}
              </div>
            )}
            <PlaceDetailsButton placeId={meal.placeId} className="mt-1" />
            {editable && (
              <p className="mt-1">
                <InlinePriceEditor
                  value={meal.estimated_cost}
                  currency={currency}
                  suffix={meal.estimated_cost_from ? " 起" : ""}
                  onSave={onSaveCost}
                />
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 min-w-0 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-700 px-3 py-2 flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-zinc-400 dark:text-zinc-500">
            {label}
          </p>
          <div className="flex items-center gap-3">
            {editable && !isPicking && (
              <button
                onClick={onPick}
                className="-my-2 py-2 sm:my-0 sm:py-0 text-xs text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
              >
                選擇{label}
              </button>
            )}
            {deleteButton}
          </div>
        </div>
      )}
    </div>
  );
}
