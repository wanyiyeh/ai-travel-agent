"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import {
  formatOverrides,
  resetOverrides,
  useApplyOverridesOnThemeChange,
  useOverrides,
} from "../lib/colorOverrides";

/**
 * Appears once a swatch has been edited: how many colors changed, a copy
 * button for the values to hand back, and a reset.
 */
export function ColorOverridesBar() {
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
