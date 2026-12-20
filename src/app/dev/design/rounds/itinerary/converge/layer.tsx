"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Sheets and dialogs open from deep inside a ticket, where rows, folds and
// drag transforms each start a stacking context: a z-50 sheet there still
// sits under the phone's chat pill (z-40). The page mounts one layer at the
// end of its root (inside the element that sets the palette variables) and
// every overlay is portalled into it, so it stacks against the page itself.

export const LayerContext = createContext<HTMLElement | null>(null);

/** Renders its children in the page's overlay layer; in place when there is none (older mock-ups). */
export function InLayer({ children }: { children: ReactNode }) {
  const layer = useContext(LayerContext);
  return layer ? createPortal(children, layer) : children;
}
