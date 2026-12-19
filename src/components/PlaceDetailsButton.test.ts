import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlaceDetailsButton } from "./PlaceDetailsButton";
import PlaceAttribution from "./PlaceAttribution";
import { PlaceSourceProvider } from "./PlaceSourceContext";

// Story: a saved trip has no photos (names aren't stored, ADR-0004), so each
// Google place in the list gets its own way into the details view (#258).
describe("PlaceDetailsButton", () => {
  it("shows for a Google place, kept in the read-only view and left off the PDF", () => {
    const html = renderToStaticMarkup(
      createElement(PlaceDetailsButton, { placeId: "ChIJ-sensoji" }),
    );
    expect(html).toContain("照片與詳情");
    expect(html).toContain("data-readonly-keep");
    expect(html).toContain("data-print-hidden");
  });

  it("shows nothing for an item without a place ID (a train ride, a typed-in event)", () => {
    expect(
      renderToStaticMarkup(
        createElement(PlaceDetailsButton, { placeId: undefined }),
      ),
    ).toBe("");
  });

  it("on an OpenStreetMap trip, offers our own 詳情 instead of Google's photos (#479)", () => {
    const html = renderToStaticMarkup(
      createElement(
        PlaceSourceProvider,
        { source: "osm" },
        createElement(PlaceDetailsButton, {
          placeId: "osm:w1",
          place: { name: "淺草寺" },
        }),
      ),
    );
    expect(html).toContain("詳情");
    expect(html).not.toContain("照片與詳情");
  });
});

describe("PlaceAttribution", () => {
  it("shows Google's logo by default and OSM's notice on an OpenStreetMap trip (#479)", () => {
    expect(renderToStaticMarkup(createElement(PlaceAttribution))).toContain(
      'alt="Google Maps"',
    );
    const osm = renderToStaticMarkup(
      createElement(
        PlaceSourceProvider,
        { source: "osm" },
        createElement(PlaceAttribution),
      ),
    );
    expect(osm).toContain("© OpenStreetMap contributors");
    expect(osm).toContain("https://www.openstreetmap.org/copyright");
    expect(osm).not.toContain("Google Maps");
  });
});
