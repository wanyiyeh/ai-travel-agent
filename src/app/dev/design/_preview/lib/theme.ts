"use client";

import { useSyncExternalStore } from "react";

// next-themes (src/components/ThemeProvider.tsx) puts the `dark` class on
// <html> from the OS preference, or from the design pages' toggle. These
// helpers read that class so plain modules can follow it too.

export type Theme = "light" | "dark";

export function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/** Calls `listener` whenever the light/dark class on <html> changes. */
export function subscribeToTheme(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribeToTheme, currentTheme, (): Theme => "light");
}
