import { readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { DOCS } from "./docs";
import { COMPONENTS, DOCUMENTED_DIRS } from "./registry";

const COMPONENTS_DIR = path.resolve(import.meta.dirname, "../../../../components");

describe("design page registry", () => {
  it("lists every component file in the documented folders", () => {
    const files = DOCUMENTED_DIRS.flatMap((dir) =>
      readdirSync(path.join(COMPONENTS_DIR, dir))
        .filter((file) => file.endsWith(".tsx"))
        .map((file) => `${dir}/${file}`),
    );
    expect(COMPONENTS.map((entry) => entry.file).sort()).toEqual(files.sort());
  });

  it("has a doc for every entry, and no doc without one", () => {
    expect(Object.keys(DOCS).sort()).toEqual(COMPONENTS.map((entry) => entry.slug).sort());
  });

  it("uses unique slugs", () => {
    const slugs = COMPONENTS.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
