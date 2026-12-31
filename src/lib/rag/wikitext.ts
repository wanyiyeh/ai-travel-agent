// PLAN-014 (#548): Wikivoyage wikitext to plain text sections. Pure, so the
// fetch script and the tests share it. Only what a reader of the rendered
// page would see as prose is kept: templates are dropped unless they wrap
// visible text, and listings (one business each) are dropped, since places
// come from OpenStreetMap and shop details are out of scope (#364).

export interface WikiSection {
  /** Heading path from the top level down, [] for the text before any heading. */
  path: string[];
  /** Paragraphs separated by a blank line. */
  text: string;
}

/** Templates whose last positional value is the text the page shows. */
const TEXT_TEMPLATES = new Set([
  "lang",
  "nowrap",
  "smallcaps",
  "kanji",
  "hangul",
  "ja",
  "ko",
  "zh",
  "transl",
]);

const HEADING = /^(={2,6})\s*(.*?)\s*\1\s*$/;

/** Every heading and its text, in page order. Empty sections are left out. */
export function wikitextSections(wikitext: string): WikiSection[] {
  const sections: WikiSection[] = [];
  const path: string[] = [];
  let body: string[] = [];
  let current: string[] = [];

  const flush = () => {
    const text = wikitextToPlain(body.join("\n"));
    if (text) sections.push({ path: [...current], text });
    body = [];
  };

  for (const line of stripBlocks(wikitext).split("\n")) {
    const heading = HEADING.exec(line);
    if (!heading) {
      body.push(line);
      continue;
    }
    flush();
    const level = heading[1].length - 2;
    path.length = Math.min(path.length, level);
    path[level] = wikitextToPlain(heading[2]);
    current = path.filter(Boolean);
  }
  flush();
  return sections;
}

/** Applies the replacement until nothing changes, so a removal can't join a new match. */
function replaceUntilStable(text: string, pattern: RegExp, by: string): string {
  let previous: string;
  do {
    previous = text;
    text = text.replace(pattern, by);
  } while (text !== previous);
  return text;
}

export const withoutComments = (src: string) =>
  replaceUntilStable(src, /<!--[\s\S]*?-->/g, "");

/** Comments, references and tables: never prose, and they span lines. */
function stripBlocks(src: string): string {
  return withoutComments(src)
    .replace(/<ref[^>/]*\/>/gi, "")
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<gallery[^>]*>[\s\S]*?<\/gallery>/gi, "")
    .replace(/^\{\|[\s\S]*?^\|\}/gm, "");
}

/** One block of wikitext as plain paragraphs. */
export function wikitextToPlain(src: string): string {
  let text = replaceTemplates(stripBlocks(src));
  text = text
    // [[File:...]] may hold links in its caption, so drop it before links.
    .replace(/\[\[(?:File|Image):(?:[^[\]]|\[\[[^\]]*\]\])*\]\]/gi, "")
    .replace(/\[\[Category:[^\]]*\]\]/gi, "")
    .replace(/\[\[[a-z-]{2,}:[^\]]*\]\]/g, "")
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/\[\[([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/[^\s\]]+\s+([^\]]+)\]/g, "$1")
    .replace(/\[https?:\/\/[^\]]*\]/g, "")
    .replace(/'{2,}/g, "")
    .replace(/<br\s*\/?>/gi, " ");
  // Pieces are plain text: whatever markup is left, an angle bracket goes.
  text = replaceUntilStable(text, /<[^<>]*>/g, "")
    .replace(/[<>]/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&amp;/g, "&");

  const paragraphs: string[] = [];
  let lines: string[] = [];
  const end = () => {
    if (lines.length) paragraphs.push(lines.join(" "));
    lines = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw
      .replace(/^[*#:;]+\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!line || /^_{2}[A-Z]+_{2}$/.test(line)) {
      end();
      continue;
    }
    // A list item is its own paragraph, so a long list can be cut between items.
    if (/^[*#]/.test(raw)) {
      end();
      paragraphs.push(line);
      continue;
    }
    lines.push(line);
  }
  end();
  return paragraphs.join("\n\n").trim();
}

/** Innermost templates first, so nested ones resolve before their parents. */
function replaceTemplates(src: string): string {
  let text = src;
  for (;;) {
    const next = text.replace(/\{\{([^{}]*)\}\}/g, (_, inner: string) =>
      renderTemplate(inner),
    );
    if (next === text) return text.replace(/\{\{|\}\}/g, "");
    text = next;
  }
}

function renderTemplate(inner: string): string {
  const parts = inner.split("|");
  const name = parts[0].trim().toLowerCase();
  const positional = parts.slice(1).filter((p) => !/^\s*[\w-]+\s*=/.test(p));
  if (TEXT_TEMPLATES.has(name)) return (positional.at(-1) ?? "").trim();
  return "";
}
