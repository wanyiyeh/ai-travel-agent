import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

import { Spinner } from "./spinner";

// shadcn/ui Button. Sizes, colors and the extra variants (soft, link-danger,
// shape, loading) are this project's; see /dev/design/components/button.
const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors outline-none select-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        /** The one main action of a screen or form. */
        default:
          "bg-primary text-primary-foreground hover:bg-primary/85 active:bg-primary/75",
        /** Supporting actions next to a primary one. */
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_8%)] active:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_14%)]",
        /** Standalone actions on a card or panel. */
        outline:
          "border border-input bg-card text-foreground hover:bg-accent active:bg-muted",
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
        "link-danger":
          "rounded-sm text-muted-foreground hover:text-destructive",
      },
      size: {
        default: "h-10 px-4 text-sm",
        sm: "h-8 px-3 text-xs",
        lg: "h-12 px-5 text-sm font-semibold",
        icon: "size-10",
        "icon-sm": "size-8",
      },
      shape: {
        default: "",
        /** Circular icon buttons: send, and the actions on a stop. */
        round: "rounded-full",
      },
    },
    // A link keeps the size's text size but not its height or padding.
    compoundVariants: [
      { variant: ["link", "link-danger"], class: "h-auto px-0" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
      shape: "default",
    },
  },
);

/**
 * Every clickable action. Icon-only buttons (`size="icon"` / `"icon-sm"`)
 * need an `aria-label`. To navigate, wrap a link: `<Button asChild><Link …/></Button>`.
 */
function Button({
  className,
  variant = "default",
  size = "default",
  shape = "default",
  asChild = false,
  loading = false,
  disabled,
  type,
  children,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Shows a spinner and blocks clicks while an action runs. */
    loading?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      // A bare <button> inside a form submits it; make that opt-in.
      type={asChild ? type : (type ?? "button")}
      disabled={asChild ? disabled : disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size, shape, className }))}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Spinner aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
