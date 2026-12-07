import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

import { FIELD_BASE } from "./styles";

export const inputVariants = cva(FIELD_BASE, {
  variants: {
    size: {
      sm: "h-8 px-2.5 text-xs",
      md: "h-10 px-3 text-sm",
    },
  },
  defaultVariants: { size: "md" },
});

export type InputProps = Omit<ComponentProps<"input">, "size"> & VariantProps<typeof inputVariants>;

/** Single-line text, number and date fields. Wrap in `Field` for a label. */
export function Input({ className, size, ...props }: InputProps) {
  return <input data-slot="input" className={cn(inputVariants({ size }), className)} {...props} />;
}
