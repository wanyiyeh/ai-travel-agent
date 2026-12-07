import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { ChevronDown } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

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
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
