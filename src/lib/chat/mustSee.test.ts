import { describe, expect, it, vi } from "vitest";
import { KYOTO, syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { createOsmPlaceSource } from "@/lib/osm/osmPlaceSource";
import type { PackagedPlace } from "@/lib/osm/placeFile";
import type { PlaceSource } from "@/lib/placeSource";
import { runWithTripSources } from "@/lib/requestSourceContext";
import { estimateTravelTimeSource } from "@/lib/estimateTravelTimeSource";

// The city center comes from the file's city in an OSM trip; it's the
// matching that's tested here, not getCityCenter's cache.
vi.mock("@/lib/placesTextSearch", () => ({
  getCityCenter: async (name: string) => (name === "京都" ? KYOTO : null),
}));

const { withMustSeePlaces, MUST_SEE_GOOGLE_TRIP } =
  await import("@/lib/chat/mustSee");

const near = (dLat: number) => ({
  lat: Number((KYOTO.lat + dLat).toFixed(5)),
  lng: KYOTO.lng,
});
const extra: PackagedPlace[] = [
  {
    id: "w8900",
    name: "清水寺",
    zh: "清水寺",
    ...near(-0.017),
    categories: ["sights"],
    kind: { amenity: "place_of_worship" },
    tags: { opening_hours: "06:00-18:00" },
    sitelinks: 60,
  },
  {
    id: "n8901",
    name: "清水ラーメン",
    zh: "清水拉麵",
    ...near(0.002),
    categories: ["restaurants"],
    kind: { amenity: "restaurant" },
  },
];
const file = syntheticJapanFile();
const osm = createOsmPlaceSource([
  { ...file, places: [...file.places, ...extra] },
]);
const inOsmTrip = <T>(fn: () => Promise<T>) =>
  runWithTripSources({ place: osm, travel: estimateTravelTimeSource }, fn);

const kyoto = (mustSee: string[] | null) => ({
  name: "京都",
  days: 3,
  isNew: true,
  firstDay: null,
  keepDays: null,
  mustSee,
});
const tokyo = {
  name: "東京",
  days: 2,
  isNew: false,
  firstDay: 1,
  keepDays: null,
  mustSee: null,
};

describe("withMustSeePlaces", () => {
  it("finds each name in the new city's place file", async () => {
    const result = await inOsmTrip(() =>
      withMustSeePlaces([tokyo, kyoto(["清水寺", " 清水寺 "])]),
    );
    if (!result.ok) throw new Error(result.problem);
    expect(result.cities[0]).not.toHaveProperty("mustSee");
    expect(result.cities[1].mustSee).toEqual([
      expect.objectContaining({
        placeId: "osm:w8900",
        name: "清水寺",
        openingHours: "06:00-18:00",
      }),
    ]);
  });

  it("says which names it couldn't find, and never takes a restaurant", async () => {
    const result = await inOsmTrip(() =>
      withMustSeePlaces([kyoto(["清水拉麵", "存在しない寺"])]),
    );
    expect(result).toEqual({
      ok: false,
      problem: "在「京都」附近找不到「清水拉麵」、「存在しない寺」",
    });
  });

  it("refuses them for a city already on the trip", async () => {
    const result = await inOsmTrip(() =>
      withMustSeePlaces([{ ...tokyo, mustSee: ["テスト名所1"] }]),
    );
    expect(result).toMatchObject({
      ok: false,
      problem: expect.stringContaining("只有新加入的城市"),
    });
  });

  it("refuses them on a Google trip, and says how to add the place there", async () => {
    const google = { name: "google" } as PlaceSource;
    const result = await runWithTripSources(
      { place: google, travel: estimateTravelTimeSource },
      () => withMustSeePlaces([kyoto(["清水寺"])]),
    );
    expect(result).toEqual({ ok: false, problem: MUST_SEE_GOOGLE_TRIP });
  });

  it("leaves a route without them as it is, without a search", async () => {
    const result = await withMustSeePlaces([tokyo, kyoto(null)]);
    expect(result).toEqual({
      ok: true,
      cities: [
        { name: "東京", days: 2, isNew: false, firstDay: 1, keepDays: null },
        { name: "京都", days: 3, isNew: true, firstDay: null, keepDays: null },
      ],
    });
  });
});
