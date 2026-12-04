import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

export type TrashDropZoneProps = ComponentProps<"div"> & {
  /** Something is being dragged over it: the folder darkens and the papers rise. */
  active?: boolean;
  /** Read out to screen readers and shown as a tooltip. */
  label?: string;
};

/**
 * A folder in the sidebar: drag a stop onto it to remove it from the day.
 * Presentation only: the page wires it up as a dnd-kit droppable (pass the
 * ref and props through) and decides what dropping does.
 */
export function TrashDropZone({ active = false, label = "拖到這裡刪除", className, ...props }: TrashDropZoneProps) {
  return (
    <div
      data-slot="trash-drop-zone"
      role="region"
      aria-label={label}
      title={label}
      data-active={active || undefined}
      className={cn("group relative h-52 w-full", className)}
      {...props}
    >
      {/* Papers peeking out of the folder */}
      <div className="absolute inset-x-6 top-4 flex justify-between" aria-hidden>
        {[-14, -4, 8, 16].map((rotate, index) => (
          <div
            key={rotate}
            style={{ rotate: `${rotate}deg` }}
            className={cn(
              "h-24 w-14 rounded-lg bg-card shadow-sm transition-transform duration-200",
              index % 2 === 1 && "mt-3",
              active && "-translate-y-3",
            )}
          />
        ))}
      </div>
      {/* Folder front: a tab on the right, rounded body */}
      <svg
        className={cn(
          "absolute inset-x-0 bottom-0 h-40 w-full drop-shadow-sm transition-colors",
          active ? "text-trash-active" : "text-trash",
        )}
        viewBox="0 0 256 160"
        preserveAspectRatio="none"
        fill="currentColor"
        aria-hidden
      >
        <path d="M14 0h130c8 0 12 4 15 10l4 8c2 4 5 6 10 6h69c8 0 14 6 14 14v108c0 8-6 14-14 14H14c-8 0-14-6-14-14V14C0 6 6 0 14 0Z" />
      </svg>
      <svg
        className="absolute bottom-14 left-1/2 size-8 -translate-x-1/2 text-trash-foreground"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M4 7h16M10 11v6m4-6v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3"
        />
      </svg>
    </div>
  );
}
