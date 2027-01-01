import { describe, expect, it } from "vitest";

import { KYOTO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { fetchLodgingCandidates } from "@/lib/fetchCityRestaurants";

import { createOsmPlaceSource } from "./osmPlaceSource";
import type { PackagedPlace } from "./placeFile";

const stay = (
  id: string,
  name: string,
  tourism: string,
  sitelinks?: number,
): PackagedPlace => ({
  id,
  name,
  ...KYOTO,
  categories: ["lodging"],
  kind: { tourism },
  ...(sitelinks ? { sitelinks } : {}),
});

// Names, tags and Wikipedia coverage as the packaged Japan file has them. The
// hotels are in 熱海 and 京都; here all stand at one point.
const source = createOsmPlaceSource([
  {
    ...syntheticJapanFile(),
    places: [
      stay("w580521956", "京都迎賓館", "guest_house", 6),
      stay("w176301507", "大阪迎賓館", "guest_house", 3),
      stay("w256443652", "俵屋旅館", "hotel", 3),
      stay("w564171881", "熱海倶楽部迎賓館", "hotel"),
      stay("n1", "民宿", "guest_house"),
    ],
  },
]);

describe("guest houses nobody can book (#670)", () => {
  it.each([undefined, "budget"] as const)(
    "are never offered as lodging on a %s budget, while real stays still are",
    async (budget) => {
      const found = await fetchLodgingCandidates(
        KYOTO,
        source,
        budget,
        3000,
        10,
      );
      expect(found.map((p) => p.placeId).sort()).toEqual([
        "osm:n1",
        "osm:w256443652",
        "osm:w564171881",
      ]);
    },
  );

  it("are still found by name, not described as a stay", async () => {
    const [found] = (await source.searchText({
      query: "京都迎賓館",
      coords: KYOTO,
      radiusM: 5000,
      detail: "basic",
      asked: true,
    }))!;
    expect(found).toMatchObject({ placeId: "osm:w580521956" });
    expect(found.types).not.toContain("lodging");
    expect(found.placeDescription).toBeUndefined();
  });
});
