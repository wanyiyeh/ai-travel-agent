// Class fragments shared by several primitives, so focus and disabled states
// look the same on every control.

/** Keyboard focus ring; also pinned on /dev/design with data-force-state. */
export const FOCUS_RING =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export const DISABLED = "disabled:cursor-not-allowed disabled:opacity-50";

/** Text fields: Input, Textarea, Select. */
export const FIELD_BASE =
  "w-full rounded-lg border border-input bg-field text-foreground transition-colors placeholder:text-muted-foreground aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive " +
  "outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  DISABLED;
