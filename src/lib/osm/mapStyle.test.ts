import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { withChineseLabels } from "./mapStyle";

const symbol = (id: string, textField: unknown) => ({
  id,
  type: "symbol",
  source: "tiles",
  layout: { "text-field": textField, "text-size": 12 },
});

const style = {
  version: 8,
  sources: {},
  layers: [
    { id: "water", type: "fill", source: "tiles" },
    symbol("city", ["get", "name"]),
    symbol("road-number", ["to-string", ["get", "ref"]]),
    {
      id: "icon-only",
      type: "symbol",
      source: "tiles",
      layout: { "icon-image": "dot" },
    },
  ],
} as unknown as StyleSpecification;

describe("withChineseLabels", () => {
  it("prefers Traditional Chinese and falls back to the style's own label", () => {
    const city = withChineseLabels(style).layers[1];
    expect(city.layout).toEqual({
      "text-field": [
        "coalesce",
        ["get", "name:zh-Hant"],
        ["get", "name:zh"],
        ["get", "name"],
      ],
      "text-size": 12,
    });
  });

  it("leaves road numbers and layers without text alone", () => {
    const { layers } = withChineseLabels(style);
    expect([layers[0], layers[2], layers[3]]).toEqual([
      style.layers[0],
      style.layers[2],
      style.layers[3],
    ]);
  });
});
