import { describe, expect, it } from "vitest";

import { contrastLevel, contrastRatio, parseColor, relativeLuminance, toHex } from "./contrast";

describe("parseColor", () => {
  it("parses hex and rgb forms", () => {
    expect(parseColor("#fff")).toEqual([255, 255, 255]);
    expect(parseColor("#18181B")).toEqual([24, 24, 27]);
    expect(parseColor("rgb(201, 199, 195)")).toEqual([201, 199, 195]);
    expect(parseColor("rgb(201 199 195 / 50%)")).toEqual([201, 199, 195]);
  });

  it("returns null for unsupported values", () => {
    expect(parseColor("oklch(0.5 0.1 20)")).toBeNull();
    expect(parseColor("transparent")).toBeNull();
  });
});

describe("contrast", () => {
  it("matches the WCAG reference values", () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBe(1);
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBe(21);
    expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBe(21);
  });

  it("rates zinc-500 on white just above AA", () => {
    expect(contrastRatio(parseColor("#71717a")!, [255, 255, 255])).toBeCloseTo(4.83, 1);
  });

  it("maps ratios to levels", () => {
    expect(contrastLevel(7)).toBe("AAA");
    expect(contrastLevel(4.5)).toBe("AA");
    expect(contrastLevel(3)).toBe("AA Large");
    expect(contrastLevel(2.99)).toBe("Fail");
  });

  it("formats hex", () => {
    expect(toHex([24, 24, 27])).toBe("#18181b");
  });
});
