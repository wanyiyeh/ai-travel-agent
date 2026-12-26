"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Toggle as TogglePrimitive } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// shadcn/ui Toggle (Radix). The shapes are this project's: equal-width
// options, wrapping chips, and the segments of a ToggleGroup mode switch.
const toggleVariants = cva(
  [
    "inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors outline-none select-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      shape: {
        /** Equal-width options in a row (pace, budget). */
        option:
          "rounded-lg border border-input bg-card px-2 py-2.5 text-xs text-foreground hover:border-muted-foreground data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground sm:py-1.5",
        /** Wrapping multi-select chips (interests). */
        chip: "rounded-full border border-input bg-card px-3 py-2 text-xs text-foreground hover:border-muted-foreground data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground sm:py-1",
        /** One segment of a mode switch; only inside ToggleGroup. */
        segment:
          "rounded-md font-medium text-muted-foreground hover:text-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground",
      },
      size: {
        default: "",
        lg: "",
      },
    },
    compoundVariants: [
      { shape: "segment", size: "default", class: "px-3 py-1 text-xs" },
      { shape: "segment", size: "lg", class: "px-4 py-2 text-sm" },
      // 44px tall on phones, for chips tapped on their own (the map's days).
      { shape: "chip", size: "lg", class: "min-h-11 px-4 sm:min-h-9" },
    ],
    defaultVariants: { shape: "option", size: "default" },
  },
);

/** A button that stays on or off. For a set of them, use ToggleGroup. */
function Toggle({
  className,
  shape = "option",
  size = "default",
  ...props
}: ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ shape, size, className }))}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
