"use client";

import { useCallback, useEffect, useRef } from "react";

import { Button } from "@/components/ui/Button";
import { Undo2 } from "@/components/ui/icons";

/** How long the undo offer stays before it goes away on its own. */
const UNDO_TIMEOUT_MS = 6000;

/**
 * 「已刪除…・復原」 at the bottom of the window after something is deleted.
 * role="status" so screen readers hear it without losing their place; the
 * countdown pauses while it is hovered or focused, and Esc closes it.
 */
export function UndoToast({ message, onUndo, onDismiss }: { message: string; onUndo: () => void; onDismiss: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });

  const pause = useCallback(() => clearTimeout(timer.current), []);
  const start = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => dismiss.current(), UNDO_TIMEOUT_MS);
  }, []);

  useEffect(() => {
    start();
    return pause;
  }, [start, pause]);

  return (
    <div
      role="status"
      onPointerEnter={pause}
      onPointerLeave={start}
      onFocus={pause}
      onBlur={start}
      onKeyDown={(event) => {
        if (event.key === "Escape") onDismiss();
      }}
      className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-full border border-border bg-popover py-1.5 pr-1.5 pl-5 text-sm text-popover-foreground shadow-lg"
    >
      <span>{message}</span>
      <Button size="sm" variant="secondary" onClick={onUndo}>
        <Undo2 />
        復原
      </Button>
    </div>
  );
}
