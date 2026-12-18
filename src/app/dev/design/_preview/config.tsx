import { DesignExtras } from "./chrome/DesignExtras";
import { ThemeToggle } from "./chrome/ThemeToggle";
import type { DesignConfig } from "./lib/config";

// What differs between projects on the /dev/design pages. Never touched by
// /uiflow sync.
export const config: DesignConfig = {
  name: "AI Travel Agent",
  home: "/",
  catalog: true,
  ThemeToggle,
  extraLinks: [{ href: "/dev/design/mockups", label: "行程頁 mockup" }],
  Extras: DesignExtras,
};
