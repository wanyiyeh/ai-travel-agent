import { expect, test } from "@playwright/test";

import { widthsOf } from "../../src/app/dev/design/rounds/_kit/types";
import { rounds } from "../../src/app/dev/design/rounds/registry";

// One screenshot per variant × width of every finalized round, compared with
// the committed baseline in tests/visual/__screenshots__/.
// Update baselines on purpose only: npm run design:baseline

for (const round of rounds.filter((r) => r.baseline)) {
  for (const variant of round.variants) {
    for (const w of widthsOf(round)) {
      test(`${round.topic}/${round.round}/${variant.id} @${w.width}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: w.width, height: w.height });
        await page.goto(
          `/dev/design/rounds/frame/${round.topic}/${round.round}/${variant.id}`,
          {
            waitUntil: "networkidle",
          },
        );
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(
          [round.topic, round.round, `${variant.id}-${w.width}.png`],
          {
            fullPage: true,
          },
        );
      });
    }
  }
}
