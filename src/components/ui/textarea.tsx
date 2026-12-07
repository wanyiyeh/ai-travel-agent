import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// shadcn/ui Textarea with this project's field look and a borderless variant.
const textareaVariants = cva("w-full text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50", {
  variants: {
    variant: {
      /** A form field with its own border and fill. */
      default:
        "min-h-20 resize-y rounded-lg border border-input bg-field px-3 py-2.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive",
      /**
       * No border, fill or focus ring: for a text area inside a container that
       * draws those itself, e.g. the chat composer.
       */
      bare: "resize-none bg-transparent",
    },
  },
  defaultVariants: { variant: "default" },
});

/** Multi-line free text. Put it in a `Field` for a label. */
function Textarea({
  className,
  variant = "default",
  rows = 3,
  ...props
}: ComponentProps<"textarea"> & VariantProps<typeof textareaVariants>) {
  return <textarea data-slot="textarea" rows={rows} className={cn(textareaVariants({ variant }), className)} {...props} />;
}

export { Textarea, textareaVariants };
