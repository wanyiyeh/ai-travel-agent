// The base map of an OpenStreetMap trip's map (ADR-0049): where the tiles
// come from and which language its labels use. Moving to our own Protomaps
// file means changing only this module and the CSP host.

import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";

export const MAP_TILE_ORIGIN = "https://tiles.openfreemap.org";
export const MAP_STYLE_URL = `${MAP_TILE_ORIGIN}/styles/liberty`;

/** A font the style's own labels use, so the tile host is sure to serve it. */
export const MAP_FONT = "Noto Sans Regular";

/**
 * The style with place labels in Chinese where the tiles have it: mostly
 * towns, seldom streets or shops. Other labels keep the style's own text,
 * the Latin name over the local one. Road numbers aren't names and stay.
 */
export function withChineseLabels(
  style: StyleSpecification,
): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      if (layer.type !== "symbol") return layer;
      const text = layer.layout?.["text-field"];
      if (!text || !JSON.stringify(text).includes('"name')) return layer;
      return {
        ...layer,
        layout: {
          ...layer.layout,
          "text-field": [
            "coalesce",
            ["get", "name:zh-Hant"],
            ["get", "name:zh"],
            text as ExpressionSpecification,
          ],
        },
      };
    }),
  };
}
