import { describe, expect, it } from "vitest";

import { toPackagedPlace } from "./placeFile";
import { PLACE_NAME_OVERRIDES } from "./placeNameOverrides";

describe("the Chinese names corrected by hand (#676)", () => {
  it("win over OSM's own Traditional name and a translation", () => {
    for (const [id, { name, zh }] of Object.entries(PLACE_NAME_OVERRIDES)) {
      expect(id).toMatch(/^[nwr]\d+$/);
      const out = toPackagedPlace(
        {
          id,
          lat: 3.29,
          lng: 101.73,
          names: { name, "name:zh-Hant": "舊名" },
          kind: { tourism: "museum" },
          tags: {},
          categories: ["sights"],
          sitelinks: 1,
        },
        new Map([[id, "譯名"]]),
        "my",
      );
      expect(out.zh).toBe(zh);
    }
  });
});
