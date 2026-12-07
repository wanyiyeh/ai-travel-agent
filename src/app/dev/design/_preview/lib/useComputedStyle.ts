"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Reads computed CSS properties of the referenced element after mount, after
 * web fonts load, and whenever the theme or an edited color changes, so the
 * page shows what the browser actually renders rather than numbers copied
 * from globals.css.
 *
 * Pass a module-level constant for `properties` to keep the effect stable.
 */
export function useComputedStyle<T extends HTMLElement>(properties: readonly string[]) {
  const ref = useRef<T>(null);
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    let cancelled = false;
    const read = () => {
      if (cancelled) return;
      const style = getComputedStyle(element);
      setValues(
        Object.fromEntries(properties.map((property) => [property, style.getPropertyValue(property).trim()])),
      );
    };

    const frame = requestAnimationFrame(read);
    void document.fonts?.ready.then(read);
    // The theme toggle and the design pages set data-theme / data-palette on <html>,
    // color edits set inline custom properties on it, and the OS can switch
    // light/dark.
    const observer = new MutationObserver(() => requestAnimationFrame(read));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette", "style"],
    });
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", read);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      media.removeEventListener("change", read);
    };
  }, [properties]);

  return [ref, values] as const;
}

let canvasContext: CanvasRenderingContext2D | null | undefined;

/**
 * Any CSS color the browser understands (oklch, color-mix, ...) as sRGB.
 * Computed styles keep oklch as written, which the contrast math can't read,
 * so the color is painted on a 1×1 canvas and read back.
 */
export function cssColorToRgb(value: string): readonly [number, number, number] | null {
  if (!value) return null;
  if (canvasContext === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    canvasContext = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!canvasContext) return null;
  canvasContext.clearRect(0, 0, 1, 1);
  canvasContext.fillStyle = "#000";
  canvasContext.fillStyle = value;
  canvasContext.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = canvasContext.getImageData(0, 0, 1, 1).data;
  return alpha === 0 ? null : [red, green, blue];
}
