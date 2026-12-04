import { FOCUS_RING } from "@/components/ui/styles";
import { cn } from "@/lib/cn";

export interface QuickReply {
  value: string;
  label: string;
}

export interface QuickRepliesProps {
  /** Numbered suggestions, e.g. 找更便宜的、縮短行程. */
  options: readonly QuickReply[];
  onSelect: (option: QuickReply) => void;
  /** Adds a last row that hands the traveller back to the composer. */
  otherLabel?: string;
  onOther?: () => void;
  className?: string;
}

const ROW = cn(
  "flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-accent active:bg-muted",
  FOCUS_RING,
  "focus-visible:ring-inset focus-visible:ring-offset-0",
);

/** Suggested answers under an assistant message, one per row; clicking sends that answer. */
export function QuickReplies({ options, onSelect, otherLabel = "其他...", onOther, className }: QuickRepliesProps) {
  return (
    <ul
      data-slot="quick-replies"
      className={cn("overflow-hidden rounded-xl border border-border bg-card divide-y divide-border", className)}
    >
      {options.map((option, index) => (
        <li key={option.value}>
          <button type="button" className={ROW} onClick={() => onSelect(option)}>
            <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-2xs font-semibold text-muted-foreground">
              {index + 1}
            </span>
            {option.label}
          </button>
        </li>
      ))}
      {onOther && (
        <li>
          <button type="button" className={cn(ROW, "text-muted-foreground")} onClick={onOther}>
            <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-muted" aria-hidden>
              <svg className="size-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.2 5.2l3.6 3.6M9 13l6.2-6.2a2.5 2.5 0 113.6 3.6L12.5 16.5 8 18l1-5z" />
              </svg>
            </span>
            {otherLabel}
          </button>
        </li>
      )}
    </ul>
  );
}
