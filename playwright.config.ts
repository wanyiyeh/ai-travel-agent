import { defineConfig, devices } from "@playwright/test";

// Visual regression for finalized design rounds (registry.ts `baseline: true`).
// Exploration rounds are checked by scripts/design-check.mjs instead.
const base = process.env.DESIGN_BASE ?? "http://localhost:3110";

export default defineConfig({
  testDir: "tests/visual",
  snapshotPathTemplate: "tests/visual/__screenshots__/{arg}{ext}",
  fullyParallel: true,
  reporter: [["list"], ["html", { open: "never" }]],
  expect: {
    toHaveScreenshot: {
      maxDiffPixels: 20,
      animations: "disabled",
      caret: "hide",
      stylePath: "tests/visual/screenshot.css",
    },
  },
  use: { baseURL: base, deviceScaleFactor: 1 },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], deviceScaleFactor: 1 },
    },
  ],
  webServer: {
    command: "npm run dev:design",
    url: `${base}/dev/design/rounds/manifest`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
