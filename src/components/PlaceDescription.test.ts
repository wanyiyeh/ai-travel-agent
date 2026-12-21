import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShownDescription } from "./PlaceDescription";

// Story: a lodging shows its packaged description under the name
// (ADR-0026, ADR-0027); without one, nothing is added.
describe("ShownDescription", () => {
  const render = (item: { description?: string }) =>
    renderToStaticMarkup(createElement(ShownDescription, { item }));

  it("shows the description the place has", () => {
    expect(render({ description: "位於東京的老字號旅館。" })).toBe(
      "<p>位於東京的老字號旅館。</p>",
    );
  });

  it("adds nothing without a description", () => {
    expect(render({})).toBe("");
  });
});
