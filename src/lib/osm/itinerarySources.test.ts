import { afterEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

import { syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";
import { estimateTravelTimeSource } from "@/lib/estimateTravelTimeSource";
import { runWithTripSources } from "@/lib/requestSourceContext";

import { citiesOutsideOsmTrip, loadItinerarySources } from "./itinerarySources";
import { createOsmPlaceSource } from "./osmPlaceSource";

afterEach(() => vi.restoreAllMocks());

describe("loadItinerarySources", () => {
  it("leaves a Google trip as it was", async () => {
    expect(
      await loadItinerarySources({ placeSource: "google", config: {} }),
    ).toBeUndefined();
  });

  it("answers 503 for an OSM trip whose countries can't be told", async () => {
    const res = await loadItinerarySources({
      placeSource: "osm",
      config: { flightInfo: {} },
    });
    expect(res).toBeInstanceOf(NextResponse);
    expect((res as NextResponse).status).toBe(503);
  });
});

describe("citiesOutsideOsmTrip", () => {
  const sources = {
    place: createOsmPlaceSource([syntheticJapanFile()]),
    travel: estimateTravelTimeSource,
  };

  it("names the new cities the trip's files don't have", async () => {
    expect(
      await runWithTripSources(sources, () =>
        citiesOutsideOsmTrip(["東京", "Bangkok"]),
      ),
    ).toEqual(["Bangkok"]);
  });

  it("limits nothing on a Google trip", async () => {
    expect(await citiesOutsideOsmTrip(["Bangkok"])).toEqual([]);
  });
});
