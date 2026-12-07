import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export const cardVariants = cva("rounded-xl border text-card-foreground", {
  variants: {
    tone: {
      /** Default raised surface: forms, itinerary days, panels. */
      default: "border-border bg-card",
      /** Recessed area inside a card or page, e.g. a summary strip. */
      muted: "border-transparent bg-muted",
    },
    padding: {
      none: "",
      sm: "p-3",
      md: "p-5",
    },
  },
  defaultVariants: { tone: "default", padding: "md" },
});

export type CardProps = ComponentProps<"div"> & VariantProps<typeof cardVariants>;

/** A grouped block of content. Use `padding="none"` when children run edge to edge. */
export function Card({ className, tone, padding, ...props }: CardProps) {
  return <div data-slot="card" className={cn(cardVariants({ tone, padding }), className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("mb-4 flex flex-col gap-1", className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"h3">) {
  return <h3 data-slot="card-title" className={cn("text-base font-semibold text-foreground", className)} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
