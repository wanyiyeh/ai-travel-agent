import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

import { DISABLED, FIELD_BASE } from "./styles";

export const textareaVariants = cva("", {
  variants: {
    variant: {
      /** A form field with its own border and fill. */
      default: cn(FIELD_BASE, "min-h-20 resize-y px-3 py-2.5 text-sm"),
      /**
       * No border, fill or focus ring: for a text area inside a container that
       * draws those itself, e.g. the chat composer.
       */
      bare: cn(
        "w-full resize-none bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground",
        DISABLED,
      ),
    },
  },
  defaultVariants: { variant: "default" },
});

export type TextareaProps = ComponentProps<"textarea"> & VariantProps<typeof textareaVariants>;

/** Multi-line free text. Wrap in `Field` for a label. */
export function Textarea({ className, variant, rows = 3, ...props }: TextareaProps) {
  return <textarea data-slot="textarea" rows={rows} className={cn(textareaVariants({ variant }), className)} {...props} />;
}
