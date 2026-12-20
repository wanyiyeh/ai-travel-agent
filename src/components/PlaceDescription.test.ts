import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  OSM_DESCRIPTION_PLACEHOLDER,
  ShownDescription,
} from "./PlaceDescription";
import { PlaceSourceProvider } from "./PlaceSourceContext";

// Story: until the packaged descriptions exist (ADR-0026, #485), an
// OpenStreetMap trip shows a fixed line under each place so the layout can
// be judged; a Google trip is left as it is.
describe("ShownDescription", () => {
  const osm = (item: { placeId?: string; description?: string }) =>
    renderToStaticMarkup(
      createElement(
        PlaceSourceProvider,
        { source: "osm" },
        createElement(ShownDescription, { item }),
      ),
    );

  it("shows the placeholder for an OpenStreetMap place without a description", () => {
    expect(osm({ placeId: "osm:n1" })).toContain(OSM_DESCRIPTION_PLACEHOLDER);
  });

  it("keeps a description the place already has", () => {
    expect(osm({ placeId: "osm:n1", description: "今天的最後一站。" })).toBe(
      "<p>今天的最後一站。</p>",
    );
  });

  it("adds nothing to an item without a place, or on a Google trip", () => {
    expect(osm({})).toBe("");
    expect(
      renderToStaticMarkup(
        createElement(ShownDescription, { item: { placeId: "ChIJ-x" } }),
      ),
    ).toBe("");
  });
});
