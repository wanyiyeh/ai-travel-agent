"use client";

import { useSyncExternalStore } from "react";

// Which set of semantic token values the page uses. globals.css keeps the
// current palette on :root and the earth palette under
// :root[data-palette="earth"]; only the design pages set the attribute, so
// production keeps the current look until the switch is flipped for real.

export type Palette = "current" | "earth";

/** The palette the design pages open with: the one under review. */
export const DEFAULT_DESIGN_PALETTE: Palette = "earth";

export function currentPalette(): Palette {
  return document.documentElement.dataset.palette === "earth" ? "earth" : "current";
}

export function setPalette(palette: Palette | null) {
  if (palette === "earth") document.documentElement.dataset.palette = "earth";
  else delete document.documentElement.dataset.palette;
}

function subscribe(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette"] });
  return () => observer.disconnect();
}

export function usePalette(): Palette {
  return useSyncExternalStore(subscribe, currentPalette, (): Palette => DEFAULT_DESIGN_PALETTE);
}
