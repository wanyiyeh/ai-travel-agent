import { Pencil } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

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
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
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
              <Pencil className="size-3" />
            </span>
            {otherLabel}
          </button>
        </li>
      )}
    </ul>
  );
}
