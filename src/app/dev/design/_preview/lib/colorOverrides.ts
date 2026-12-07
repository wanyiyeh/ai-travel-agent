"use client";

import { useEffect, useSyncExternalStore } from "react";

import { currentTheme, subscribeToTheme, useTheme, type Theme } from "./theme";

// Temporary color edits made on the design page. Kept in memory only (a
// reload resets them) and applied as inline custom properties on <html>, so
// every swatch, contrast cell and component reading the token updates at
// once. Each theme has its own set; only the shown theme's set is applied.

type Overrides = Record<Theme, Record<string, string>>;

const EMPTY: Overrides = { light: {}, dark: {} };

let overrides: Overrides = EMPTY;
let applied: string[] = [];
const listeners = new Set<() => void>();

function apply() {
  const style = document.documentElement.style;
  for (const name of applied) style.removeProperty(`--${name}`);
  const set = overrides[currentTheme()];
  for (const [name, value] of Object.entries(set)) style.setProperty(`--${name}`, value);
  applied = Object.keys(set);
}

function update(next: Overrides) {
  overrides = next;
  apply();
  for (const listener of listeners) listener();
}

export function setOverride(name: string, value: string) {
  const theme = currentTheme();
  update({ ...overrides, [theme]: { ...overrides[theme], [name]: value } });
}

export function resetOverrides() {
  update(EMPTY);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOverrides() {
  return useSyncExternalStore(
    subscribe,
    () => overrides,
    () => EMPTY,
  );
}

/** True when `name` has an edit in the theme currently shown. */
export function useIsOverridden(name: string) {
  const value = useOverrides();
  return name in value[useTheme()];
}

/** Re-applies the matching set when the theme changes; clears all edits on leaving the page. */
export function useApplyOverridesOnThemeChange() {
  useEffect(() => {
    const unsubscribe = subscribeToTheme(apply);
    return () => {
      unsubscribe();
      resetOverrides();
    };
  }, []);
}

/**
 * Text to paste back to Claude: one line per changed token, per theme. Each
 * token has a light value in :root and a dark one in .dark, so each group
 * says which block it belongs in.
 */
export function formatOverrides(value: Overrides) {
  return (["light", "dark"] as const)
    .filter((theme) => Object.keys(value[theme]).length > 0)
    .map(
      (theme) =>
        `${theme === "light" ? "淺色（:root）" : "深色（.dark）"}\n${Object.entries(
          value[theme],
        )
          .map(([name, hex]) => `  --${name}: ${hex};`)
          .join("\n")}`,
    )
    .join("\n\n");
}
