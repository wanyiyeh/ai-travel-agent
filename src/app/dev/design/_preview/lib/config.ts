import type { ComponentType } from "react";

export interface DesignConfig {
  /** Shown next to "Design System" in the header. */
  name: string;
  /** Where 正式頁面 links to. */
  home: string;
  /** True once the design system and component pages exist (after finalizing). */
  catalog: boolean;
  /**
   * The project's own light/dark button, or null when it has a single theme.
   * It must put the `dark` class on <html>; the header and the comparison
   * frames follow that class.
   */
  ThemeToggle: ComponentType<{ className?: string }> | null;
  /** Project links shown before the shared ones. */
  extraLinks?: readonly { href: string; label: string }[];
  /**
   * Project behaviour for the design system and component pages only: the color
   * editing bar, a palette under review. Not mounted on comparison pages.
   */
  Extras?: ComponentType;
}
