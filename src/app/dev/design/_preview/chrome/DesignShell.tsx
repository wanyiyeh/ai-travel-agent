"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Moon, Sun } from "@/components/ui/icons";

import {
  formatOverrides,
  resetOverrides,
  useApplyOverridesOnThemeChange,
  useOverrides,
} from "../lib/colorOverrides";
import { setPalette } from "../lib/palette";
import { useTheme as useThemeSetting } from "next-themes";

import { useTheme } from "../lib/theme";

/**
 * The design pages always show the tickets palette under review. Only these
 * pages set data-palette, so production keeps the current look.
 */
function useReviewPalette() {
  useEffect(() => {
    setPalette("tickets");
    // Leaving the design pages hands the palette back to production's default.
    return () => setPalette(null);
  }, []);
}

/** Light/dark switch for the design pages only; the rest of the app follows the OS. */
function ThemeToggle() {
  const theme = useTheme();
  const { setTheme } = useThemeSetting();
  const dark = theme === "dark";

  // Leaving the design pages hands the theme back to the OS.
  useEffect(() => () => setTheme("system"), [setTheme]);

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "切換為淺色" : "切換為深色"}
      aria-pressed={dark}
    >
      {dark ? <Sun /> : <Moon />}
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

/**
 * Top bar and floating tools shared by every /dev/design page, except the
 * uiflow comparison pages under /dev/design/rounds: their boards and frames
 * render full-page so each variant sees the real viewport width.
 */
export function DesignShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/dev/design/rounds")) return children;
  return <CatalogShell>{children}</CatalogShell>;
}

function CatalogShell({ children }: { children: ReactNode }) {
  useReviewPalette();
  return (
    // The shell fills the window and never scrolls itself: each page lays out
    // its own scroll areas, so one column never drags another along.
    // scrollbar-color is inherited, so every scroll area on the design pages gets border-colored thumbs.
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground [scrollbar-color:var(--color-border)_transparent]">
      <header className="z-30 shrink-0 border-b border-border bg-background">
        <div className="mx-auto flex h-12 w-full max-w-screen-2xl items-center justify-between px-6 md:px-10">
          <Link
            href="/dev/design"
            className="flex items-baseline gap-2 rounded-sm text-sm font-semibold"
          >
            Design System
            <span className="text-xs font-normal text-muted-foreground">
              AI Travel Agent
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/dev/design/mockups"
              className="hidden rounded-sm text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:inline"
            >
              行程頁 mockup
            </Link>
            <Link
              href="/dev/design/rounds"
              className="hidden rounded-sm text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:inline"
            >
              比較頁
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      <ColorOverridesBar />
    </div>
  );
}
