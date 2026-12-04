import { cva, type VariantProps } from "class-variance-authority";
import type { FormEvent, KeyboardEvent, RefObject } from "react";

import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/cn";

const composerVariants = cva(
  "flex flex-col gap-2 rounded-xl border border-input bg-card px-3 pt-2.5 pb-2 transition-colors focus-within:border-ring",
  {
    variants: {
      placement: {
        /** At the bottom of the chat column. */
        docked: "",
        /** Floating over the itinerary, next to the item it is about. */
        floating: "shadow-lg",
      },
    },
    defaultVariants: { placement: "docked" },
  },
);

export type ChatComposerProps = VariantProps<typeof composerVariants> & {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: (value: string) => void;
  placeholder?: string;
  /** While a reply is being written. */
  disabled?: boolean;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
};

/** Where the traveller types to the assistant. Enter sends, Shift+Enter starts a new line. */
export function ChatComposer({
  value,
  onValueChange,
  onSubmit,
  placeholder = "問問 AI 助手...",
  disabled = false,
  placement,
  textareaRef,
  className,
}: ChatComposerProps) {
  const canSend = value.trim().length > 0 && !disabled;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (canSend) onSubmit(value.trim());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  };

  return (
    <form data-slot="chat-composer" onSubmit={submit} className={cn(composerVariants({ placement }), className)}>
      <Textarea
        ref={textareaRef}
        variant="bare"
        rows={2}
        aria-label="給 AI 助手的訊息"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={onKeyDown}
        disabled={disabled}
      />
      <div className="flex justify-end">
        <Button type="submit" size="icon-sm" shape="round" aria-label="送出" disabled={!canSend}>
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19V5m0 0l-6 6m6-6l6 6" />
          </svg>
        </Button>
      </div>
    </form>
  );
}
