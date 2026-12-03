import { describe, expect, it } from "vitest";

import { formatCost } from "./format";

describe("formatCost", () => {
  it("shows 0 as free", () => {
    expect(formatCost(0, "JPY")).toBe("免費");
  });

  it("joins currency and a grouped amount", () => {
    expect(formatCost(12800, "JPY")).toBe("JPY 12,800");
  });

  it("works without a currency", () => {
    expect(formatCost(500)).toBe("500");
  });

  it("marks a floor price", () => {
    expect(formatCost(2000, "NT$", { from: true })).toBe("NT$ 2,000 起");
  });
});
