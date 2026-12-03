import { readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { DOCS } from "./docs";
import { COMPONENTS, NON_COMPONENT_FILES } from "./registry";

const UI_DIR = path.resolve(import.meta.dirname, "../../../../components/ui");

describe("design page registry", () => {
  it("lists every primitive in src/components/ui", () => {
    const files = readdirSync(UI_DIR).filter(
      (file) => /\.tsx?$/.test(file) && !file.includes(".test.") && !NON_COMPONENT_FILES.includes(file),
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
