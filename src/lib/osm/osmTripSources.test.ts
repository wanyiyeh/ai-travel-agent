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
import { osmCountriesFor, osmTripSources } from "./osmTripSources";

beforeEach(() => {
  clearLoadedPlaceFiles();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("osmCountriesFor", () => {
  it("is off without the setting, so every trip stays Google's", () => {
    vi.stubEnv("OSM_PLACE_COUNTRIES", "");
    expect(osmCountriesFor(["NRT", "NRT"], true)).toBeUndefined();
  });

  it("is for admins only", () => {
    vi.stubEnv("OSM_PLACE_COUNTRIES", "JP,KR");
    expect(osmCountriesFor(["NRT", "NRT"], false)).toBeUndefined();
    expect(osmCountriesFor(["NRT", "NRT"], true)).toEqual(["jp"]);
  });

  it("covers a trip from Japan to Korea, and not one that also leaves from elsewhere", () => {
    vi.stubEnv("OSM_PLACE_COUNTRIES", "jp, kr");
    expect(osmCountriesFor(["NRT", "ICN"], true)).toEqual(["jp", "kr"]);
    expect(osmCountriesFor(["NRT", "BKK"], true)).toBeUndefined();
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
