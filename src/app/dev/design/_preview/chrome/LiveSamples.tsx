"use client";

import { cn } from "@/lib/utils";

import { setOverride, useIsOverridden } from "../lib/colorOverrides";
import { contrastLevel, contrastRatio, toHex } from "../lib/contrast";
import { cssColorToRgb, useComputedStyle } from "../lib/useComputedStyle";

const SWATCH_PROPERTIES = [
  "background-color",
  "--foreground",
  "--background",
] as const;
const PAIR_PROPERTIES = ["color", "background-color"] as const;
const TYPE_PROPERTIES = ["font-size", "line-height", "font-weight"] as const;
const RADIUS_PROPERTIES = ["border-top-left-radius"] as const;

function hexOf(value: string | undefined) {
  const rgb = value ? cssColorToRgb(value) : null;
  return rgb ? toHex(rgb) : "…";
}

/** Whichever page text color (foreground or background) reads better on `fill`. */
function labelColor(values: Record<string, string>) {
  const fill = cssColorToRgb(values["background-color"] ?? "");
  const foreground = cssColorToRgb(values["--foreground"] ?? "");
  const background = cssColorToRgb(values["--background"] ?? "");
  if (!fill || !foreground || !background) return "var(--foreground)";
  return contrastRatio(fill, foreground) >= contrastRatio(fill, background)
    ? "var(--foreground)"
    : "var(--background)";
}

/**
 * A color chip that fills its box, labelled with the token, hex and role.
 * Clicking it opens the browser's color picker; edits apply to the whole page
 * until reload (see colorOverrides.ts).
 */
export function Swatch({
  name,
  role,
  size = "main",
  className,
}: {
  name: string;
  role?: string;
  size?: "main" | "sub";
  className?: string;
}) {
  const [ref, values] = useComputedStyle<HTMLLabelElement>(SWATCH_PROPERTIES);
  const edited = useIsOverridden(name);
  const hex = hexOf(values["background-color"]);
  return (
    <label
      ref={ref}
      data-design-sample
      title="點一下調整顏色"
      className={cn(
        "relative flex min-w-0 cursor-pointer flex-col gap-0.5 p-3 ring-1 ring-border transition-shadow ring-inset hover:ring-2 hover:ring-ring has-focus-visible:ring-2 has-focus-visible:ring-ring",
        className,
      )}
      style={{ backgroundColor: `var(--${name})`, color: labelColor(values) }}
    >
      <input
        type="color"
        value={hex.startsWith("#") ? hex : "#000000"}
        onChange={(event) => setOverride(name, event.target.value)}
        className="sr-only"
      />
      <span
        className={cn(
          "truncate tracking-widest uppercase",
          size === "main" ? "text-sm font-medium" : "text-xs",
        )}
      >
        {name}
      </span>
      <span className="truncate font-mono text-xs opacity-60">
        {hex}
        {edited && " · 已調整"}
      </span>
      {role && <span className="truncate text-xs opacity-60">{role}</span>}
    </label>
  );
}

/** Ratio plus AA / AAA. Pairs below AA get a warning frame; unused pairs show N/A, faded. */
export function ContrastCell({
  text,
  surface,
  unused = false,
}: {
  text: string;
  surface: string;
  unused?: boolean;
}) {
  const [ref, values] = useComputedStyle<HTMLDivElement>(PAIR_PROPERTIES);
  const foreground = cssColorToRgb(values.color ?? "");
  const background = cssColorToRgb(values["background-color"] ?? "");
  const ratio =
    foreground && background ? contrastRatio(foreground, background) : null;
  const level = ratio === null ? null : contrastLevel(ratio);
  const passes = level === "AAA" || level === "AA";
  const warn = !unused && level !== null && !passes;

  return (
    <div
      ref={ref}
      data-design-sample
      className={cn(
        "flex h-16 flex-col justify-between p-3 font-mono text-xs ring-1 ring-border ring-inset",
        unused && "opacity-40",
        warn && "ring-2 ring-destructive",
      )}
      style={{ color: `var(--${text})`, backgroundColor: `var(--${surface})` }}
    >
      <span>{ratio === null ? "…" : ratio.toFixed(2)}</span>
      <span className="tracking-widest">
        {unused ? "N/A" : passes ? level : warn ? "▲ 未達 AA" : null}
      </span>
    </div>
  );
}

export function TypeSample({
  className,
  label,
  role,
  text,
}: {
  className: string;
  label: string;
  role: string;
  text: string;
}) {
  const [ref, values] = useComputedStyle<HTMLParagraphElement>(TYPE_PROPERTIES);
  const size = Number.parseFloat(values["font-size"] ?? "");
  const lineHeight = Number.parseFloat(values["line-height"] ?? "");
  const metrics = Number.isFinite(size)
    ? `${size}px / ${Number.isFinite(lineHeight) ? (lineHeight / size).toFixed(2) : "—"} / ${values["font-weight"]}`
    : "…";

  return (
    <div className="grid items-baseline gap-4 border-t border-border py-6 first:border-t-0 first:pt-0 md:grid-cols-12 md:gap-8">
      <div className="flex flex-col gap-1 md:col-span-3">
        <span className="font-mono text-xs text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{role}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {metrics}
        </span>
      </div>
      <p ref={ref} className={cn(className, "text-foreground md:col-span-9")}>
        {text}
      </p>
    </div>
  );
}

export function RadiusSample({
  className,
  label,
  role,
}: {
  className: string;
  label: string;
  role: string;
}) {
  const [ref, values] = useComputedStyle<HTMLDivElement>(RADIUS_PROPERTIES);
  const radius = Number.parseFloat(values["border-top-left-radius"] ?? "");
  return (
    <figure className="flex w-28 flex-col items-center gap-2 text-center">
      <div
        ref={ref}
        className={cn("size-20 border border-border bg-card", className)}
      />
      <figcaption className="flex flex-col items-center font-mono text-xs">
        <span className="text-foreground">{label}</span>
        <span className="text-muted-foreground">
          {Number.isFinite(radius)
            ? radius > 9999
              ? "pill"
              : `${radius}px`
            : "…"}
        </span>
        <span className="mt-1 font-sans text-muted-foreground">{role}</span>
      </figcaption>
    </figure>
  );
}
