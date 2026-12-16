"use client";

import { useEffect } from "react";

import { setPalette } from "../lib/palette";
import { ColorOverridesBar } from "./ColorOverridesBar";

/**
 * The design system and component pages always show the tickets palette under
 * review. Only these pages set data-palette, so production and the comparison
 * pages keep the current look.
 */
function useReviewPalette() {
  useEffect(() => {
    setPalette("tickets");
    // Leaving these pages hands the palette back to production's default.
    return () => setPalette(null);
  }, []);
}

/** Project behaviour the shared DesignShell mounts next to the page. */
export function DesignExtras() {
  useReviewPalette();
  return <ColorOverridesBar />;
}
