import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

import { Spinner } from "./spinner";
import { DISABLED, FOCUS_RING } from "./styles";

export const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors select-none",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    FOCUS_RING,
    DISABLED,
  ],
  {
    variants: {
      variant: {
        /** The one main action of a screen or form. */
        primary: "bg-primary text-primary-foreground hover:bg-primary/85 active:bg-primary/75",
        /** Supporting actions next to a primary one. */
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_8%)] active:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_14%)]",
        /** Standalone actions on a card or panel. */
        outline: "border border-input bg-card text-foreground hover:bg-accent active:bg-muted",
        /** Quiet filled action on a card, e.g. a stop's edit and delete circles. */
        soft: "bg-item-action text-foreground hover:bg-[color-mix(in_oklch,var(--item-action),var(--foreground)_8%)] active:bg-[color-mix(in_oklch,var(--item-action),var(--foreground)_14%)]",
        /** Low-emphasis actions in toolbars, menus and rows. */
        ghost:
          "text-muted-foreground hover:bg-accent hover:text-accent-foreground active:bg-muted",
        /** Deleting or anything that can't be undone. */
        destructive:
          "border border-destructive-border bg-destructive-subtle text-destructive hover:border-destructive active:bg-[color-mix(in_oklch,var(--destructive-subtle),var(--destructive)_12%)]",
        /** Inline text action; sits in a sentence. */
        link: "rounded-sm text-info underline-offset-4 hover:underline",
        /** Quiet inline removal next to other text actions (刪除 on a meal). */
        "link-danger": "rounded-sm text-muted-foreground hover:text-destructive",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-5 text-sm font-semibold",
        "icon-sm": "size-8",
        icon: "size-10",
      },
      shape: {
        default: "",
        /** Circular icon buttons: send, and the actions on a stop. */
        round: "rounded-full",
      },
    },
    // A link keeps the size's text size but not its height or padding.
    compoundVariants: [{ variant: ["link", "link-danger"], class: "h-auto px-0" }],
    defaultVariants: {
      variant: "primary",
      size: "md",
      shape: "default",
    },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Shows a spinner and blocks clicks while an action runs. */
    loading?: boolean;
  };

/**
 * Every clickable action. Icon-only buttons (`size="icon"` / `"icon-sm"`)
 * must have an `aria-label`.
 */
export function Button({
  className,
  variant,
  size,
  shape,
  loading = false,
  disabled,
  type = "button",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size, shape }), className)}
      {...props}
    >
      {loading && <Spinner aria-hidden />}
      {children}
    </button>
  );
}
