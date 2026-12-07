import { describe, expect, it } from "vitest";

import { cn } from "./utils";

describe("cn", () => {
  it("keeps the custom text-2xs size next to a text color", () => {
    expect(cn("text-2xs", "text-muted-foreground")).toBe("text-2xs text-muted-foreground");
  });

  it("lets a later size replace text-2xs", () => {
    expect(cn("text-2xs", "text-sm")).toBe("text-sm");
  });

  it("lets a later semantic color replace an earlier one", () => {
    expect(cn("bg-card", "bg-muted")).toBe("bg-muted");
  });
});
