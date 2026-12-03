import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

import { FIELD_BASE } from "./styles";

export const selectVariants = cva([FIELD_BASE, "appearance-none pr-9"], {
  variants: {
    size: {
      sm: "h-8 pl-2.5 text-xs",
      md: "h-10 pl-3 text-sm",
    },
  },
  defaultVariants: { size: "md" },
});

export type SelectProps = Omit<ComponentProps<"select">, "size"> & VariantProps<typeof selectVariants>;

/**
 * Native single-choice dropdown. For two to four always-visible options use
 * `SegmentedControl` or `Toggle` instead.
 */
export function Select({ className, size, children, ...props }: SelectProps) {
  return (
    <div className="relative w-full">
      <select data-slot="select" className={cn(selectVariants({ size }), className)} {...props}>
        {children}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        fill="currentColor"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      >
        <path
          fillRule="evenodd"
          d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
          clipRule="evenodd"
        />
      </svg>
    </div>
  );
}
