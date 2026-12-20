import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlaceDetailsButton } from "./PlaceDetailsButton";
import PlaceAttribution from "./PlaceAttribution";
import { PlaceSourceProvider } from "./PlaceSourceContext";
import { PlaceTitleLink } from "./PlaceTitleLink";
import { buildItemMapsUrl } from "@/lib/googleMapsUrl";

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

  it("shows nothing on an OpenStreetMap trip, whose name links to Google Maps instead (#479)", () => {
    const html = renderToStaticMarkup(
      createElement(
        PlaceSourceProvider,
        { source: "osm" },
        createElement(PlaceDetailsButton, { placeId: "osm:w1" }),
      ),
    );
    expect(html).toBe("");
  });
});

// Story: on an OpenStreetMap trip there is no Google details view, so the
// place's name itself opens Google Maps, searched by the original name
// around its coordinates (#479).
describe("PlaceTitleLink", () => {
  const sensoji = {
    placeId: "osm:w1",
    name: "淺草寺",
    originalName: "浅草寺",
    lat: 35.7148,
    lng: 139.7967,
  };

  it("links the name to Google Maps on an OpenStreetMap trip", () => {
    const html = renderToStaticMarkup(
      createElement(
        PlaceSourceProvider,
        { source: "osm" },
        createElement(PlaceTitleLink, { place: sensoji }, "淺草寺"),
      ),
    );
    expect(html).toContain(
      `href="${buildItemMapsUrl(sensoji).replace(/&/g, "&amp;")}"`,
    );
    expect(html).toContain(encodeURIComponent("浅草寺"));
    expect(html).toContain('target="_blank"');
    expect(html).toContain(">淺草寺</a>");
  });

  it("leaves the name as plain text on a Google trip", () => {
    expect(
      renderToStaticMarkup(
        createElement(
          PlaceTitleLink,
          { place: { ...sensoji, placeId: "ChIJ-sensoji" } },
          "淺草寺",
        ),
      ),
    ).toBe("淺草寺");
  });

  it("leaves the name as plain text when the item has no place (a typed-in event)", () => {
    expect(
      renderToStaticMarkup(
        createElement(
          PlaceSourceProvider,
          { source: "osm" },
          createElement(
            PlaceTitleLink,
            { place: { name: "演唱會" } },
            "演唱會",
          ),
        ),
      ),
    ).toBe("演唱會");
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
