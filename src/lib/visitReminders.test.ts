import { describe, expect, it } from "vitest";

import type { PlaceAccess, PlaceSource } from "@/lib/placeSource";
import {
  ACCESS_REMINDER,
  VOLCANO_REMINDER,
  withVisitReminders,
} from "@/lib/visitReminders";

const access: Record<string, PlaceAccess> = {
  falls: { highRisk: true },
  crater: { highRisk: true, nearVolcano: true },
  museum: {},
};
const osm = {
  name: "osm",
  accessOf: (id: string) => access[id],
} as unknown as PlaceSource;
const google = { name: "google" } as unknown as PlaceSource;

const describeStop = (
  placeId: string,
  asked: string[],
  trip: string[],
  source = osm,
  description = "很美。",
) =>
  withVisitReminders(
    [{ placeId, description }],
    source,
    new Set(asked),
    new Set(trip),
  )[0].description;

describe("withVisitReminders", () => {
  it("says to check access at a high-risk place the traveler asked for", () => {
    expect(describeStop("falls", ["falls"], [])).toBe(
      `很美。${ACCESS_REMINDER}`,
    );
  });

  it("doesn't at one the product picked, which has evidence", () => {
    expect(describeStop("falls", [], ["falls"])).toBe("很美。");
  });

  it("says to check the volcano either way", () => {
    expect(describeStop("crater", [], ["crater"])).toBe(
      `很美。${VOLCANO_REMINDER}`,
    );
    expect(describeStop("crater", ["crater"], [])).toBe(
      `很美。${ACCESS_REMINDER}${VOLCANO_REMINDER}`,
    );
  });

  it("starts a new sentence after a description without a full stop", () => {
    expect(describeStop("falls", ["falls"], [], osm, "搭巴士")).toBe(
      `搭巴士。${ACCESS_REMINDER}`,
    );
    expect(describeStop("falls", ["falls"], [], osm, "")).toBe(ACCESS_REMINDER);
  });

  it("leaves the rest alone: ordinary stops, ordinary places, Google trips", () => {
    expect(describeStop("crater", [], [])).toBe("很美。");
    expect(describeStop("museum", ["museum"], ["museum"])).toBe("很美。");
    expect(describeStop("crater", ["crater"], ["crater"], google)).toBe(
      "很美。",
    );
  });
});
