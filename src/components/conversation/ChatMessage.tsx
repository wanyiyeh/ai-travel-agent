import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface ChatMessageProps {
  role: "user" | "assistant";
  /**
   * User messages only: what the message refers to, shown above it, e.g.
   * 「已將對『第 1 天：由法國前往義大利』行程的調整建議傳送給 AI 助理。」.
   */
  context?: string;
  /** The message text; for the assistant, anything that follows it (QuickReplies). */
  children: ReactNode;
  className?: string;
}

/** The assistant's mark, drawn before its replies. */
function AssistantMark() {
  return (
    <svg className="size-5 text-foreground" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2c.9 0 1.4 1.2 1.1 2.6l-.6 3.3 2.4-2.4c1-1 2.3-1.4 2.9-.8.6.6.2 1.9-.8 2.9l-2.4 2.4 3.3-.6c1.4-.3 2.6.2 2.6 1.1 0 .9-1.2 1.4-2.6 1.1l-3.3-.6 2.4 2.4c1 1 1.4 2.3.8 2.9-.6.6-1.9.2-2.9-.8l-2.4-2.4.6 3.3c.3 1.4-.2 2.6-1.1 2.6-.9 0-1.4-1.2-1.1-2.6l.6-3.3-2.4 2.4c-1 1-2.3 1.4-2.9.8-.6-.6-.2-1.9.8-2.9l2.4-2.4-3.3.6C3.2 13.4 2 12.9 2 12c0-.9 1.2-1.4 2.6-1.1l3.3.6-2.4-2.4c-1-1-1.4-2.3-.8-2.9.6-.6 1.9-.2 2.9.8l2.4 2.4-.6-3.3C9.6 3.2 10.1 2 11 2h1Z" />
    </svg>
  );
}

/** One message in the itinerary chat: the traveller's in a tan bubble on the right, the assistant's as plain text. */
export function ChatMessage({ role, context, children, className }: ChatMessageProps) {
  if (role === "user") {
    return (
      <div data-slot="chat-message" data-role="user" className={cn("flex justify-end", className)}>
        <div className="max-w-[85%] rounded-2xl bg-bubble px-4 py-3 text-bubble-foreground">
          {context && <p className="mb-1.5 text-xs leading-relaxed text-bubble-muted">{context}</p>}
          <div className="text-sm leading-relaxed">{children}</div>
        </div>
      </div>
    );
  }
  return (
    <div data-slot="chat-message" data-role="assistant" className={cn("flex flex-col gap-2", className)}>
      <AssistantMark />
      <div className="flex flex-col gap-3 text-sm leading-relaxed text-foreground">{children}</div>
    </div>
  );
}
