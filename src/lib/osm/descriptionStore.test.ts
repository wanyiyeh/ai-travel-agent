import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearLoadedDescriptions,
  placeDescriptionLookup,
  type DescriptionTileReader,
} from "./descriptionStore";
import type { PackagedPlace } from "./placeFile";
import {
  DESCRIPTION_FILE_FORMAT,
  descriptionTileOf,
  encodeDescriptionFile,
} from "./placeDescriptions";

const at = (id: string, lat: number, lng: number): PackagedPlace => ({
  id,
  name: id,
  lat,
  lng,
  categories: ["sights"],
  kind: { tourism: "attraction" },
});
const tokyo = at("n1", 35.68, 139.76);
const osaka = at("n2", 34.69, 135.5);
const file = { country: "jp", version: "2026-12-17" };

function tile(lat: number, lng: number, entries: Record<string, string>) {
  return encodeDescriptionFile({
    format: DESCRIPTION_FILE_FORMAT,
    country: "jp",
    tile: descriptionTileOf(lat, lng),
    entries: Object.fromEntries(
      Object.entries(entries).map(([id, text]) => [id, { text, hash: "h" }]),
    ),
  });
}

afterEach(() => clearLoadedDescriptions());

// Story: a trip reads only the tiles its places fall in, from the folder of
// the place file it was made from (ADR-0026).
describe("placeDescriptionLookup", () => {
  it("finds each place's description in its tile, reading a tile once", async () => {
    const read = vi.fn<DescriptionTileReader>(async (dir, t) => {
      expect(dir).toBe("jp-2026-12-17");
      return t === descriptionTileOf(tokyo.lat, tokyo.lng)
        ? tile(tokyo.lat, tokyo.lng, { n1: "東京的景點。" })
        : undefined;
    });
    const lookup = placeDescriptionLookup([file], read);
    expect([...(await lookup([tokyo, osaka]))]).toEqual([
      ["n1", "東京的景點。"],
    ]);
    await lookup([tokyo]);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("goes on without descriptions when a tile can't be read, and tries again next time", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let fail = true;
    const read: DescriptionTileReader = async () => {
      if (fail) throw new Error("R2 down");
      return tile(tokyo.lat, tokyo.lng, { n1: "東京的景點。" });
    };
    const lookup = placeDescriptionLookup([file], read);
    expect((await lookup([tokyo])).size).toBe(0);
    fail = false;
    expect((await lookup([tokyo])).get("n1")).toBe("東京的景點。");
  });
});
