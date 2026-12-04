import { FOCUS_RING } from "@/components/ui/styles";
import { cn } from "@/lib/cn";

export interface DayNavProps {
  /** Number of days in the trip. */
  days: number;
  /** 1-based day currently in view. */
  active: number;
  onSelect: (day: number) => void;
  className?: string;
}

/** A column of dots beside the itinerary, one per day; the dark one is the day in view. */
export function DayNav({ days, active, onSelect, className }: DayNavProps) {
  return (
    <nav aria-label="跳到某一天" data-slot="day-nav" className={cn("flex flex-col items-center gap-1", className)}>
      {Array.from({ length: days }, (_, index) => {
        const day = index + 1;
        const current = day === active;
        return (
          <button
            key={day}
            type="button"
            onClick={() => onSelect(day)}
            aria-label={`第 ${day} 天`}
            aria-current={current ? "true" : undefined}
            title={`第 ${day} 天`}
            className={cn("group flex size-4 items-center justify-center rounded-full", FOCUS_RING)}
          >
            <span
              className={cn(
                "size-1 rounded-full transition-colors",
                current ? "bg-foreground" : "bg-muted-foreground/50 group-hover:bg-muted-foreground",
              )}
            />
          </button>
        );
      })}
    </nav>
  );
}
