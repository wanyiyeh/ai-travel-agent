import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

import { FIELD_BASE } from "./styles";

/** Multi-line free text. Wrap in `Field` for a label. */
export function Textarea({ className, rows = 3, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      rows={rows}
      className={cn(FIELD_BASE, "min-h-20 resize-y px-3 py-2.5 text-sm", className)}
      {...props}
    />
  );
}
