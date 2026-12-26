"use client";

import type { Day } from "@/types/itinerary";

const DAY_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#f97316",
  "#ec4899",
];

/** A day's color on the map: its button, stop markers and route. */
export function dayColor(dayIndex: number): string {
  return DAY_COLORS[dayIndex % DAY_COLORS.length];
}

/** The buttons above an itinerary map: every day, or a single one. */
export default function MapDayPicker({
  days,
  selectedDayIndex,
  onSelect,
}: {
  days: Day[];
  /** null shows every day. */
  selectedDayIndex: number | null;
  onSelect: (dayIndex: number | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button
        onClick={() => onSelect(null)}
        className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
          selectedDayIndex === null
            ? "bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900"
            : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
        }`}
      >
        全部天數
      </button>
      {days.map((day, idx) => {
        const color = dayColor(idx);
        const active = selectedDayIndex === idx;
        return (
          <button
            key={idx}
            onClick={() => onSelect(idx)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors"
            style={
              active
                ? { background: color, color: "white" }
                : {
                    background: "transparent",
                    border: `1.5px solid ${color}`,
                    color: color,
                  }
            }
          >
            <span
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{
                background: active ? "rgba(255,255,255,0.65)" : color,
              }}
            />
            第 {day.day} 天{day.theme ? ` · ${day.theme}` : ""}
          </button>
        );
      })}
    </div>
  );
}
