import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// shadcn/ui Input with this project's field fill, focus ring and two sizes.
const inputVariants = cva(
  [
    "w-full min-w-0 rounded-lg border border-input bg-field text-foreground transition-colors outline-none",
    "file:inline-flex file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground",
    "focus-visible:ring-2 focus-visible:ring-ring",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive",
  ],
  {
    variants: {
      size: {
        default: "h-10 px-3 text-sm",
        sm: "h-8 px-2.5 text-xs",
      },
    },
    defaultVariants: { size: "default" },
  },
);

/** Single-line text, number and date fields. Put it in a `Field` for a label. */
function Input({
  className,
  type,
  size = "default",
  ...props
}: Omit<ComponentProps<"input">, "size"> & VariantProps<typeof inputVariants>) {
  return <input type={type} data-slot="input" className={cn(inputVariants({ size }), className)} {...props} />;
}

export { Input, inputVariants };
