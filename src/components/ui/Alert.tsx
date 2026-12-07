import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ComponentType, ReactNode } from "react";

import { CircleAlert, CircleCheck, Info, TriangleAlert } from "@/components/ui/icons";

import { cn } from "@/lib/utils";

export const alertVariants = cva("flex gap-3 rounded-lg border px-4 py-3 text-sm", {
  variants: {
    variant: {
      info: "border-info-border bg-info-subtle text-info",
      success: "border-success-border bg-success-subtle text-success",
      warning: "border-warning-border bg-warning-subtle text-warning",
      destructive: "border-destructive-border bg-destructive-subtle text-destructive",
    },
  },
  defaultVariants: { variant: "info" },
});

const ICONS: Record<NonNullable<VariantProps<typeof alertVariants>["variant"]>, ComponentType<{ className?: string }>> = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  destructive: CircleAlert,
};

export type AlertProps = Omit<ComponentProps<"div">, "title"> &
  VariantProps<typeof alertVariants> & {
    title?: ReactNode;
  };

/**
 * A message about the page or a form: errors, warnings, notices. Errors get
 * role="alert" so screen readers announce them.
 */
export function Alert({ className, variant, title, children, ...props }: AlertProps) {
  const tone = variant ?? "info";
  const Icon = ICONS[tone];
  return (
    <div
      data-slot="alert"
      role={tone === "destructive" ? "alert" : "status"}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-col gap-0.5">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className="text-foreground/80">{children}</div>}
      </div>
    </div>
  );
}
