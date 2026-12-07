import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

import { DISABLED, FOCUS_RING } from "./styles";

export const toggleVariants = cva(
  [
    "inline-flex items-center justify-center border text-xs transition-colors select-none",
    "border-input bg-card text-foreground hover:border-muted-foreground",
    "aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground",
    FOCUS_RING,
    DISABLED,
  ],
  {
    variants: {
      shape: {
        /** Equal-width options in a row (pace, budget). */
        option: "rounded-lg px-2 py-2.5 sm:py-1.5",
        /** Wrapping multi-select chips (interests). */
        chip: "rounded-full px-3 py-2 sm:py-1",
      },
    },
    defaultVariants: { shape: "option" },
  },
);

export type ToggleProps = Omit<ComponentProps<"button">, "onChange"> &
  VariantProps<typeof toggleVariants> & {
    pressed: boolean;
    onPressedChange?: (pressed: boolean) => void;
  };

/**
 * A button that stays on or off. Group several in a `role="group"` with an
 * `aria-label`; for exactly one required choice use `SegmentedControl`.
 */
export function Toggle({ className, shape, pressed, onPressedChange, onClick, ...props }: ToggleProps) {
  return (
    <button
      type="button"
      data-slot="toggle"
      aria-pressed={pressed}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onPressedChange?.(!pressed);
      }}
      className={cn(toggleVariants({ shape }), className)}
      {...props}
    />
  );
}
