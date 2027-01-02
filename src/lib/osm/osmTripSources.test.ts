import { mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { syntheticJapanFile } from "@tests/fixtures/osmPlaceFile";

import { encodePlaceFile } from "./placeFile";
import {
  clearLoadedPlaceFiles,
  loadPlaceFiles,
  localPlaceFileReader,
} from "./placeFileStore";
import {
  countryNotOpenMessage,
  osmCountriesFor,
  osmTripSources,
} from "./osmTripSources";

beforeEach(() => {
  clearLoadedPlaceFiles();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("countryNotOpenMessage", () => {
  function settings(publicCountries: string, adminCountries: string) {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", publicCountries);
    vi.stubEnv("OSM_PLACE_COUNTRIES", adminCountries);
  }

  it("refuses nothing while no country is public", () => {
    settings("", "JP");
    expect(countryNotOpenMessage(["CDG", "CDG"], false)).toBeUndefined();
  });

  it("names the closed country and the open ones", () => {
    settings("JP,TH", "");
    expect(countryNotOpenMessage(["NRT", "BKK"], false)).toBeUndefined();
    expect(countryNotOpenMessage(["NRT", "CDG"], false)).toBe(
      "法國還沒開放產生行程。目前可以選：日本、泰國",
    );
  });

  it("opens the admin-only countries to admins alone", () => {
    settings("JP", "FR");
    expect(countryNotOpenMessage(["CDG", "CDG"], false)).toContain("法國");
    expect(countryNotOpenMessage(["CDG", "CDG"], true)).toBeUndefined();
  });

  it("never refuses a domestic trip, even while Taiwan is off", () => {
    settings("JP", "");
    expect(countryNotOpenMessage(["TW-TNN", "TW-KHH"], false)).toBeUndefined();
    // Flying to Taiwan is a trip abroad like any other.
    expect(countryNotOpenMessage(["TPE", "TPE"], false)).toContain(
      "台灣還沒開放",
    );
  });
});

describe("osmCountriesFor", () => {
  // Guests and signed-in users who aren't admins both come in as false.
  const ADMIN = true;
  const EVERYONE_ELSE = false;
  const NO_PETS = { pets: false };
  const PETS = { pets: true };

  function settings(publicCountries: string, adminCountries: string) {
    vi.stubEnv("OSM_PUBLIC_COUNTRIES", publicCountries);
    vi.stubEnv("OSM_PLACE_COUNTRIES", adminCountries);
  }

  it("is off without either setting, so every trip stays Google's", () => {
    settings("", "");
    expect(osmCountriesFor(["NRT", "NRT"], ADMIN, NO_PETS)).toBeUndefined();
    expect(
      osmCountriesFor(["NRT", "NRT"], EVERYONE_ELSE, NO_PETS),
    ).toBeUndefined();
  });

  it("keeps the admin-only countries for admins", () => {
    settings("", "JP,KR");
    expect(
      osmCountriesFor(["NRT", "NRT"], EVERYONE_ELSE, NO_PETS),
    ).toBeUndefined();
    expect(osmCountriesFor(["NRT", "NRT"], ADMIN, NO_PETS)).toEqual(["jp"]);
  });

  it("turns the public countries on for everyone", () => {
    settings("JP,KR", "");
    expect(osmCountriesFor(["NRT", "ICN"], EVERYONE_ELSE, NO_PETS)).toEqual([
      "jp",
      "kr",
    ]);
    expect(osmCountriesFor(["NRT", "ICN"], ADMIN, NO_PETS)).toEqual([
      "jp",
      "kr",
    ]);
  });

  it("lets admins try a country before it is public", () => {
    settings("JP", "KR");
    expect(
      osmCountriesFor(["NRT", "ICN"], EVERYONE_ELSE, NO_PETS),
    ).toBeUndefined();
    expect(osmCountriesFor(["NRT", "NRT"], EVERYONE_ELSE, NO_PETS)).toEqual([
      "jp",
    ]);
    expect(osmCountriesFor(["NRT", "ICN"], ADMIN, NO_PETS)).toEqual([
      "jp",
      "kr",
    ]);
  });

  it("covers a trip from Japan to Korea, and not one that also leaves from elsewhere", () => {
    settings("jp, kr", "");
    expect(osmCountriesFor(["NRT", "ICN"], EVERYONE_ELSE, NO_PETS)).toEqual([
      "jp",
      "kr",
    ]);
    expect(
      osmCountriesFor(["NRT", "BKK"], EVERYONE_ELSE, NO_PETS),
    ).toBeUndefined();
    expect(osmCountriesFor(["NRT", "BKK"], ADMIN, NO_PETS)).toBeUndefined();
  });

  // PLAN-021: a place in Taiwan has no country of its own (airportIndex.ts).
  it("makes a domestic trip from Taiwan's file once TW is on", () => {
    settings("JP", "");
    expect(
      osmCountriesFor(["TW-TNN", "TW-KHH"], EVERYONE_ELSE, NO_PETS),
    ).toBeUndefined();
    settings("JP", "TW");
    expect(
      osmCountriesFor(["TW-TNN", "TW-KHH"], EVERYONE_ELSE, NO_PETS),
    ).toBeUndefined();
    expect(osmCountriesFor(["TW-TNN", "TW-KHH"], ADMIN, NO_PETS)).toEqual([
      "tw",
    ]);
  });

  it("keeps a domestic trip with a pet on Google, and one abroad as it was", () => {
    settings("JP,TW", "");
    expect(osmCountriesFor(["TW-TNN", "TW-TNN"], ADMIN, PETS)).toBeUndefined();
    expect(osmCountriesFor(["NRT", "NRT"], EVERYONE_ELSE, PETS)).toEqual([
      "jp",
    ]);
  });
});

describe("loading place files", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "osm-files-"));

  it("reads the newest finished file, and a draft only when drafts are allowed", async () => {
    const d = dir();
    const file = syntheticJapanFile();
    writeFileSync(
      join(d, "jp-2026-11-01.json.br"),
      encodePlaceFile({ ...file, version: "2026-11-01" }),
    );
    writeFileSync(join(d, "jp-2026-12-17.json.br"), encodePlaceFile(file));
    writeFileSync(
      join(d, "jp-2027-01-05-draft.json.br"),
      encodePlaceFile({ ...file, version: "2027-01-05" }),
    );

    expect(
      (await loadPlaceFiles(["jp"], localPlaceFileReader(d)))?.[0].version,
    ).toBe("2026-12-17");
    clearLoadedPlaceFiles();
    vi.stubEnv("OSM_PLACE_FILE_DRAFTS", "1");
    expect(
      (await loadPlaceFiles(["jp"], localPlaceFileReader(d)))?.[0].version,
    ).toBe("2027-01-05");
  });

  it("keeps a loaded file for the next trip", async () => {
    const read = vi.fn(async () => encodePlaceFile(syntheticJapanFile()));
    await loadPlaceFiles(["jp"], read);
    await loadPlaceFiles(["jp"], read);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("gives no sources when a file is missing or damaged, and tries again next time", async () => {
    const read = vi.fn(async (country: string) =>
      country === "jp"
        ? Buffer.from("not a place file")
        : encodePlaceFile(syntheticJapanFile()),
    );
    expect(await osmTripSources(["jp"], read)).toBeUndefined();
    expect(await osmTripSources(["jp"], read)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(2);
    expect(
      await osmTripSources(["kr"], localPlaceFileReader(dir())),
    ).toBeUndefined();
  });

  it("refuses a file that holds another country", async () => {
    expect(
      await loadPlaceFiles(["kr"], async () =>
        encodePlaceFile(syntheticJapanFile()),
      ),
    ).toBeUndefined();
  });

  it("builds OSM place and estimated travel sources", async () => {
    const sources = await osmTripSources(["jp"], async () =>
      encodePlaceFile(syntheticJapanFile()),
    );
    expect(sources?.place.name).toBe("osm");
    expect(sources?.travel.name).toBe("estimate");
  });
});
