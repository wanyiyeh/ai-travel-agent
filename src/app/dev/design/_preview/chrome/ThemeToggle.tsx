"use client";

import { useTheme as useThemeSetting } from "next-themes";
import { useEffect, useEffectEvent } from "react";

import { Button } from "@/components/ui/button";
import { Moon, Sun } from "@/components/ui/icons";

import { useTheme } from "../lib/theme";

/** Light/dark switch for the design pages only; the rest of the app follows the OS. */
export function ThemeToggle() {
  const theme = useTheme();
  const { setTheme } = useThemeSetting();
  const dark = theme === "dark";

  // Leaving the design pages hands the theme back to the OS. An effect event,
  // because next-themes returns a new setTheme after every change: with it as a
  // dependency the cleanup would undo each click.
  const restoreTheme = useEffectEvent(() => setTheme("system"));
  useEffect(() => () => restoreTheme(), []);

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
