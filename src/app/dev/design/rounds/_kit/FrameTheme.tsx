"use client";

import { useLayoutEffect } from "react";

import { config } from "../../_preview/config";

/**
 * Keeps one variant's frame in the right theme: its own when the registry sets
 * one, otherwise whatever the comparison board around it shows. Writes only the
 * `dark` class on the frame's <html>, so the saved theme never changes. Opened
 * on its own without a fixed theme, the frame follows the project as usual.
 */
export function FrameTheme({ theme }: { theme?: "light" | "dark" }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const board =
      window.parent !== window && config.ThemeToggle
        ? window.parent.document.documentElement
        : null;
    if (!theme && !board) return;

    const apply = () => {
      const dark = theme
        ? theme === "dark"
        : Boolean(board?.classList.contains("dark"));
      // Only on a difference: the observer below also fires on this write.
      if (root.classList.contains("dark") !== dark)
        root.classList.toggle("dark", dark);
    };

    apply();
    // Theme libraries in the frame may write the saved theme back later.
    const observer = new MutationObserver(apply);
    const options = { attributes: true, attributeFilter: ["class"] };
    observer.observe(root, options);
    if (board && !theme) observer.observe(board, options);
    return () => observer.disconnect();
  }, [theme]);

  return null;
}
