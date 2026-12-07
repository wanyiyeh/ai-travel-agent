"use client";

import type { VariantProps } from "class-variance-authority";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { createContext, useContext, type ComponentProps } from "react";

import { toggleVariants } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";

// shadcn/ui ToggleGroup (Radix): one tab stop, arrow keys move between
// items. type="single" for one choice, type="multiple" for several. With
// shape="segment" it draws the bordered mode switch.

const ToggleGroupContext = createContext<VariantProps<typeof toggleVariants>>({
  shape: "option",
  size: "default",
});

function ToggleGroup({
  className,
  shape = "option",
  size = "default",
  children,
  ...props
}: ComponentProps<typeof ToggleGroupPrimitive.Root> & VariantProps<typeof toggleVariants>) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-shape={shape}
      data-size={size}
      className={cn(
        "group/toggle-group flex items-center gap-1.5 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
        shape === "chip" && "flex-wrap",
        shape === "segment" && "inline-flex w-fit gap-0 rounded-lg border border-border p-0.5",
        className,
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ shape, size }}>{children}</ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  );
}

function ToggleGroupItem({ className, children, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  const { shape, size } = useContext(ToggleGroupContext);

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(toggleVariants({ shape, size }), "focus-visible:z-10", className)}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive.Item>
  );
}

export { ToggleGroup, ToggleGroupItem };
