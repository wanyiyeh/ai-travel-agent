"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

/**
 * shadcn/ui's dark-mode setup: next-themes writes the `dark` class (and
 * color-scheme) on <html> before first paint, following the OS unless a page
 * sets a theme, so `dark:` utilities and the `.dark` tokens in globals.css
 * switch together.
 */
export function ThemeProvider(props: ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props} />;
}
