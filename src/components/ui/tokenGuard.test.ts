import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Directories already on design tokens (docs/design-system.md). Add a
// directory here once a screen has moved over, so it can't slip back to raw
// Tailwind colors.
const GUARDED_DIRS = ["src/components/ui", "src/components/itinerary", "src/components/conversation", "src/app/dev/design"];

const ROOT = path.resolve(import.meta.dirname, "../../..");

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black";

const RULES = [
  {
    name: "Tailwind palette color (use a semantic token: bg-card, text-muted-foreground, ...)",
    pattern: new RegExp(
      String.raw`\b(?:bg|text|border|ring|ring-offset|outline|divide|fill|stroke|from|via|to|placeholder|decoration|shadow|accent|caret)-(?:${PALETTE})(?:-\d{2,3})?\b`,
      "g",
    ),
  },
  { name: "dark: variant (tokens switch themselves in :root and .dark)", pattern: /\bdark:[a-z[]/g },
  { name: "hex color in a class (add a token to globals.css)", pattern: /\[#[0-9a-fA-F]{3,8}\]/g },
  { name: "pixel font size (use the type scale, e.g. text-2xs)", pattern: /\btext-\[\d+px\]/g },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) && !name.endsWith(".test.ts") ? [full] : [];
  });
}

describe("design token guard", () => {
  for (const dir of GUARDED_DIRS) {
    it(`${dir} uses only design tokens`, () => {
      const problems = sourceFiles(path.join(ROOT, dir)).flatMap((file) => {
        const source = readFileSync(file, "utf8");
        return RULES.flatMap((rule) =>
          [...source.matchAll(rule.pattern)].map(
            (match) => `${path.relative(ROOT, file)}: "${match[0]}" — ${rule.name}`,
          ),
        );
      });
      expect(problems).toEqual([]);
    });
  }
});
