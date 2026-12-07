import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** The default mark in the icon tile: a soft eight-petal flower. */
function FlowerMark() {
  return (
    <svg className="size-7" viewBox="0 0 32 32" fill="currentColor" aria-hidden>
      <path d="M16 2.5c2.3 0 3.6 2.6 2.8 5.3 2-2 4.9-2.3 6.4-.5 1.5 1.7.6 4.5-1.8 5.6 2.8.2 4.8 2 4.6 4.3-.3 2.3-3 3.3-5.6 2.5 1.7 2.2 1.7 5.1-.3 6.3-2 1.3-4.6-.1-5.4-2.8-.6 2.8-2.9 4.6-5.1 3.9-2.2-.7-2.8-3.6-1.5-6-2.6.8-5.2-.3-5.5-2.6-.2-2.3 1.9-4 4.6-4.1-2.4-1.2-3.2-4-1.6-5.6 1.6-1.7 4.5-1.3 6.4.8-.8-2.7.6-5.1 2.9-5.1Z" />
    </svg>
  );
}

export interface TripHeaderProps {
  /** e.g. 「法國義大利之旅」. */
  title: string;
  /** e.g. 「2 人・5 天 4 夜」. */
  meta?: string;
  /** Replaces the default mark in the icon tile. */
  icon?: ReactNode;
  /** Text buttons on the right: 輸出成 PDF、刪除行程、編輯偏好. */
  actions?: ReactNode;
  className?: string;
}

/** Title block at the top of an itinerary: icon tile, name, party size and length, and page actions. */
export function TripHeader({ title, meta, icon, actions, className }: TripHeaderProps) {
  return (
    <header data-slot="trip-header" className={cn("flex flex-wrap items-center justify-between gap-4", className)}>
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
          {icon ?? <FlowerMark />}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-xl leading-tight font-bold text-foreground">{title}</h1>
          {meta && <p className="text-sm text-foreground">{meta}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1">{actions}</div>}
    </header>
  );
}
