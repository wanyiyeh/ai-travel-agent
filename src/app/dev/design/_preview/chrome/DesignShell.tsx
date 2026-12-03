"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";

import {
  formatOverrides,
  resetOverrides,
  useApplyOverridesOnThemeChange,
  useOverrides,
} from "../lib/colorOverrides";
import { setTheme, useTheme } from "../lib/theme";

/** Light/dark switch for the design pages only; the rest of the app follows the OS. */
function ThemeToggle() {
  const theme = useTheme();
  const dark = theme === "dark";

  // Leaving the design pages hands the theme back to the OS.
  useEffect(() => () => setTheme(null), []);

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "切換為淺色" : "切換為深色"}
      aria-pressed={dark}
    >
      {dark ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
        </svg>
      )}
    </Button>
  );
}

/**
 * Appears once a swatch has been edited: how many colors changed, a copy
 * button for the values to hand back, and a reset.
 */
function ColorOverridesBar() {
  useApplyOverridesOnThemeChange();
  const overrides = useOverrides();
  const [copied, setCopied] = useState(false);
  const light = Object.keys(overrides.light).length;
  const dark = Object.keys(overrides.dark).length;
  if (light + dark === 0) return null;

  const copy = async () => {
    await navigator.clipboard.writeText(formatOverrides(overrides));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-full border border-border bg-popover py-1.5 pr-1.5 pl-5 text-sm text-popover-foreground shadow-lg">
      <span>
        已調整 {light + dark} 個顏色
        <span className="text-muted-foreground">
          （淺色 {light}・深色 {dark}）
        </span>
      </span>
      <div className="flex gap-1.5">
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? "已複製" : "複製數值"}
        </Button>
        <Button size="sm" variant="ghost" onClick={resetOverrides}>
          重設
        </Button>
      </div>
    </div>
  );
}

/** Top bar and floating tools shared by every /dev/design page. */
export function DesignShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-12 w-full max-w-screen-2xl items-center justify-between px-6 md:px-10">
          <Link href="/dev/design" className="flex items-baseline gap-2 rounded-sm text-sm font-semibold">
            Design System
            <span className="text-xs font-normal text-muted-foreground">AI Travel Agent</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>
      {children}
      <ColorOverridesBar />
    </div>
  );
}
