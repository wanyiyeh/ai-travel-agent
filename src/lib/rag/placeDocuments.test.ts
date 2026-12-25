import { describe, expect, it } from "vitest";

import type { PackagedPlace } from "@/lib/osm/placeFile";

import { placeDocument } from "./placeDocuments";

const cafe: PackagedPlace = {
  id: "n1",
  name: "喫茶ソワレ",
  zh: "築地咖啡",
  lat: 35,
  lng: 135,
  categories: ["cafes"],
  kind: { amenity: "cafe" },
  tags: {
    cuisine: "coffee_shop;cake",
    "diet:vegan": "yes",
    website: "https://x",
  },
};

describe("placeDocument", () => {
  it("lists names, kind, cuisine, diets and the description", () => {
    expect(placeDocument(cafe, "老派的喫茶店")).toBe(
      [
        "築地咖啡 / 喫茶ソワレ",
        "cafes, cafe",
        "cuisine: coffee shop cake",
        "diet: vegan",
        "老派的喫茶店",
      ].join("\n"),
    );
  });

  it("leaves out what the place doesn't have", () => {
    expect(placeDocument({ ...cafe, zh: undefined, tags: undefined })).toBe(
      "喫茶ソワレ\ncafes, cafe",
    );
  });
});
