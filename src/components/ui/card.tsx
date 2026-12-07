import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// shadcn/ui Card. The card sets the vertical spacing and each section the
// horizontal one (--card-spacing), so content that runs edge to edge just
// skips CardContent. Border, tone and spacing values are this project's.
const cardVariants = cva(
  "group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl border py-(--card-spacing) text-card-foreground has-data-[slot=card-footer]:pb-0",
  {
    variants: {
      tone: {
        /** Default raised surface: forms, itinerary days, panels. */
        default: "border-border bg-card",
        /** Recessed area inside a card or page, e.g. a summary strip. */
        muted: "border-transparent bg-muted",
      },
      size: {
        default: "[--card-spacing:--spacing(5)]",
        sm: "[--card-spacing:--spacing(3)]",
      },
    },
    defaultVariants: { tone: "default", size: "default" },
  },
);

/** A grouped block of content. */
function Card({
  className,
  tone = "default",
  size = "default",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return <div data-slot="card" data-size={size} className={cn(cardVariants({ tone, size }), className)} {...props} />;
}

function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "grid auto-rows-min items-start gap-1 px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto]",
        className,
      )}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("text-base font-semibold text-foreground", className)} {...props} />;
}

function CardDescription({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** Top-right slot of the header, e.g. a badge or a menu button. */
function CardAction({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-(--card-spacing)", className)} {...props} />;
}

function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center gap-2 border-t border-border p-(--card-spacing)", className)}
      {...props}
    />
  );
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent, cardVariants };
