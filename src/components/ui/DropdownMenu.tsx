"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// A menu of secondary actions behind a trigger (usually a 「⋯」 icon button),
// built on Radix like shadcn/ui's DropdownMenu: it handles focus, arrow keys,
// typeahead, Esc, outside clicks and staying inside the window.

export const DropdownMenu = Menu.Root;

/** Wrap a Button with `asChild` so the menu opens from it. */
export const DropdownMenuTrigger = Menu.Trigger;

export function DropdownMenuContent({ className, sideOffset = 6, align = "end", ...props }: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        align={align}
        className={cn(
          "z-50 min-w-44 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg",
          "origin-(--radix-dropdown-menu-content-transform-origin) transition-[opacity,scale] duration-150 starting:scale-95 starting:opacity-0",
          className,
        )}
        {...props}
      />
    </Menu.Portal>
  );
}

export const dropdownMenuItemVariants = cva(
  "flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "text-foreground data-highlighted:bg-accent",
        destructive: "text-destructive data-highlighted:bg-destructive-subtle",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function DropdownMenuItem({
  className,
  variant,
  ...props
}: ComponentProps<typeof Menu.Item> & VariantProps<typeof dropdownMenuItemVariants>) {
  return <Menu.Item data-slot="dropdown-menu-item" className={cn(dropdownMenuItemVariants({ variant }), className)} {...props} />;
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof Menu.Separator>) {
  return <Menu.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />;
}
