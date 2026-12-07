"use client";

import { DropdownMenu as Menu } from "radix-ui";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import { cn } from "@/lib/utils";

// Behaviour the mock-ups share, with no look of their own: each design
// passes its own classes.

/**
 * A message box: Enter sends, Shift+Enter starts a new line, and Enter while
 * an input method is composing (注音) doesn't send.
 */
export function ComposerField({
  placeholder = "問問 AI 助手…",
  onSubmit,
  autoFocus = false,
  className,
  fieldClassName,
  buttonClassName,
  button,
  rows = 2,
  label = "給 AI 助手的訊息",
}: {
  placeholder?: string;
  onSubmit: (text: string) => void;
  autoFocus?: boolean;
  className?: string;
  fieldClassName?: string;
  buttonClassName?: string;
  /** The send button's content, usually an icon. */
  button: ReactNode;
  rows?: number;
  label?: string;
}) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  const submit = () => {
    const text = value.trim();
    if (!text) return;
    onSubmit(text);
    setValue("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={ref}
        rows={rows}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
        className={cn("w-full resize-none bg-transparent outline-none", fieldClassName)}
      />
      <button type="submit" aria-label="送出" disabled={!value.trim()} className={buttonClassName}>
        {button}
      </button>
    </form>
  );
}

/** Eats the click that follows the current press; a later press (say, one that turned into a drag) cancels it. */
function swallowNextClick() {
  const onClick = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    done();
  };
  const done = () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("pointerdown", done, true);
  };
  document.addEventListener("click", onClick, true);
  // Added while the current press is being dispatched, so it only sees the next one.
  document.addEventListener("pointerdown", done, true);
}

/**
 * Close on Esc or a pointer press outside `box`. The outside press only
 * closes: it never reaches what was under it (no details, no drag, no other
 * popover), so a second press is needed for that. This includes the trigger,
 * which therefore toggles.
 */
export function useDismiss(box: RefObject<HTMLElement | null>, onClose: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const onPointer = (event: PointerEvent) => {
      if (box.current?.contains(event.target as Node)) return;
      event.stopPropagation();
      swallowNextClick();
      onClose();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [box, onClose, active]);
}

/** How long the undo offer stays. */
const UNDO_MS = 6000;

/**
 * Calls `onDismiss` after a while; the countdown pauses while hovered or
 * focused, and starts over whenever `resetKey` changes (a new message).
 */
export function useAutoDismiss(onDismiss: () => void, resetKey?: unknown) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(onDismiss);
  useEffect(() => {
    latest.current = onDismiss;
  });
  const pause = useCallback(() => clearTimeout(timer.current), []);
  const start = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => latest.current(), UNDO_MS);
  }, []);
  useEffect(() => {
    if (resetKey === null) return;
    start();
    return pause;
  }, [start, pause, resetKey]);
  return { onPointerEnter: pause, onPointerLeave: start, onFocus: pause, onBlur: start };
}

/** Radix dropdown with the mock-up's own classes; items are [label, icon, onSelect, danger?]. */
export function MoreMenu({
  trigger,
  items,
  contentClassName,
  itemClassName,
  dangerClassName,
  align = "end",
  alignOffset,
  sideOffset = 6,
}: {
  trigger: ReactNode;
  items: { label: string; icon?: ReactNode; onSelect?: () => void; danger?: boolean }[];
  contentClassName: string;
  itemClassName: string;
  dangerClassName?: string;
  align?: "start" | "end";
  /** Pixel offsets from the trigger, for menus that line up with something else. */
  alignOffset?: number;
  sideOffset?: number;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      {/* No portal: the content must stay inside the mock-up's root, which defines its colors and fonts. */}
      <Menu.Content align={align} alignOffset={alignOffset} sideOffset={sideOffset} avoidCollisions={alignOffset === undefined} className={cn("z-50", contentClassName)}>
        {items.map((item) => (
          <Menu.Item key={item.label} onSelect={item.onSelect} className={cn(itemClassName, item.danger && dangerClassName)}>
            {item.icon}
            {item.label}
          </Menu.Item>
        ))}
      </Menu.Content>
    </Menu.Root>
  );
}

export interface MenuStyle {
  content: string;
  item: string;
  danger: string;
  separator: string;
  label: string;
}

/**
 * The 「⋯」 menu on an item: 移到另一天 (a submenu, so changing the day never
 * needs a drag), then delete. The trigger is passed in so each design draws its own.
 */
export function ItemMenu({
  trigger,
  style,
  days,
  currentDay,
  onMove,
  onDelete,
  extra,
}: {
  trigger: ReactNode;
  style: MenuStyle;
  days: { day: number; label: string }[];
  currentDay: number;
  onMove: (day: number) => void;
  onDelete: () => void;
  extra?: { label: string; icon?: ReactNode; onSelect: () => void }[];
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      {/* No portal, for the same reason as MoreMenu. */}
      <Menu.Content align="end" sideOffset={6} className={cn("z-50", style.content)}>
        {extra?.map((entry) => (
          <Menu.Item key={entry.label} onSelect={entry.onSelect} className={style.item}>
            {entry.icon}
            {entry.label}
          </Menu.Item>
        ))}
        <Menu.Sub>
          <Menu.SubTrigger className={style.item}>移到另一天</Menu.SubTrigger>
          <Menu.SubContent sideOffset={4} className={cn("z-50", style.content)}>
            <Menu.Label className={style.label}>移到這一天的最後</Menu.Label>
            {days.map((day) => (
              <Menu.Item key={day.day} disabled={day.day === currentDay} onSelect={() => onMove(day.day)} className={style.item}>
                {day.label}
              </Menu.Item>
            ))}
          </Menu.SubContent>
        </Menu.Sub>
        <Menu.Separator className={style.separator} />
        <Menu.Item onSelect={onDelete} className={cn(style.item, style.danger)}>
          刪除
        </Menu.Item>
      </Menu.Content>
    </Menu.Root>
  );
}

/** ← / → while nothing is being typed: for stepping through days in the single-day view. */
export function useArrowKeys(enabled: boolean, onStep: (step: -1 | 1) => void) {
  const latest = useRef(onStep);
  useEffect(() => {
    latest.current = onStep;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, [role=menu], [contenteditable=true]")) return;
      if (event.key === "ArrowLeft") latest.current(-1);
      if (event.key === "ArrowRight") latest.current(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
