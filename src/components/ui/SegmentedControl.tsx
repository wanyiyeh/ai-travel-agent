import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

import { DISABLED, FOCUS_RING } from "./styles";

const segmentVariants = cva(
  [
    "rounded-md font-medium transition-colors",
    "text-muted-foreground hover:text-foreground",
    "aria-pressed:bg-primary aria-pressed:text-primary-foreground",
    FOCUS_RING,
    DISABLED,
  ],
  {
    variants: {
      size: {
        sm: "px-3 py-1 text-xs",
        md: "px-4 py-2 text-sm",
      },
    },
    defaultVariants: { size: "sm" },
  },
);

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export type SegmentedControlProps<T extends string> = VariantProps<typeof segmentVariants> & {
  /** Names the group for screen readers, e.g. "國外或國內". */
  "aria-label": string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
  /** Applied to one segment only; for pinning a state on /dev/design. */
  segmentProps?: Partial<Record<T, Record<`data-${string}`, string>>>;
};

/** Exactly one of two to four short options is always selected (a mode switch). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  size,
  className,
  segmentProps,
  "aria-label": ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-slot="segmented-control"
      className={cn("inline-flex rounded-lg border border-border p-0.5", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={option.disabled}
          onClick={() => onValueChange(option.value)}
          className={segmentVariants({ size })}
          {...segmentProps?.[option.value]}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
