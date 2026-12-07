import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Indeterminate progress (shadcn/ui Spinner). Inherits the text color; size
 * it with `size-*`. Announced as a status; pass `aria-hidden` when text next
 * to it already says what is loading.
 */
function Spinner({ className, ...props }: ComponentProps<"svg">) {
  return (
    <svg
      data-slot="spinner"
      role="status"
      aria-label="載入中"
      fill="none"
      viewBox="0 0 24 24"
      className={cn("size-4 shrink-0 animate-spin", className)}
      {...props}
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  );
}

export { Spinner };
