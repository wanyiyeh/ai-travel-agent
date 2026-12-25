import { describe, expect, it } from "vitest";

import { wikitextSections, wikitextToPlain } from "./wikitext";

describe("wikitextToPlain", () => {
  it("leaves no comment or tag behind when removing one forms another", () => {
    const text = wikitextToPlain(
      "Cash <!<!-- a -->-- b --> works. <scr<script>ipt>alert(1)</script> here.",
    );
    expect(text).not.toMatch(/<|>/);
    expect(text).toContain("Cash");
    expect(text).toContain("here.");
  });

  it("keeps link text and drops markup", () => {
    expect(
      wikitextToPlain(
        "'''Tipping''' is not done in [[Japan]]; see [[Kyoto|the old capital]] or [https://example.org this page].",
      ),
    ).toBe("Tipping is not done in Japan; see the old capital or this page.");
  });

  it("drops files, references, comments and tables", () => {
    const src = [
      "[[File:Shrine.jpg|thumb|A [[shrine]] gate]]Bow at the gate.<ref>Some source</ref><!-- note -->",
      '{| class="wikitable"',
      "| a || b",
      "|}",
      "After the table.",
    ].join("\n");
    expect(wikitextToPlain(src)).toBe("Bow at the gate.\n\nAfter the table.");
  });

  it("keeps the visible text of text templates and drops the others", () => {
    expect(
      wikitextToPlain(
        "Say {{lang|ja|ありがとう}} when leaving.{{pagebanner|x.jpg}}{{see|name=Senso-ji|content=Old temple}}",
      ),
    ).toBe("Say ありがとう when leaving.");
  });

  it("resolves nested templates", () => {
    expect(wikitextToPlain("A {{nowrap|{{lang|ko|감사합니다}}}} B")).toBe(
      "A 감사합니다 B",
    );
  });

  it("makes each list item its own paragraph", () => {
    expect(wikitextToPlain("Before:\n* one\n* two")).toBe(
      "Before:\n\none\n\ntwo",
    );
  });
});

describe("wikitextSections", () => {
  it("gives each heading its path and text", () => {
    const src = [
      "Lead text.",
      "==Buy==",
      "Money talk.",
      "===Tipping===",
      "No tips.",
      "==Respect==",
      "Bow.",
    ].join("\n");
    expect(wikitextSections(src)).toEqual([
      { path: [], text: "Lead text." },
      { path: ["Buy"], text: "Money talk." },
      { path: ["Buy", "Tipping"], text: "No tips." },
      { path: ["Respect"], text: "Bow." },
    ]);
  });

  it("leaves out empty sections", () => {
    expect(
      wikitextSections("==See==\n{{see|name=X}}\n==Eat==\nRamen."),
    ).toEqual([{ path: ["Eat"], text: "Ramen." }]);
  });
});
