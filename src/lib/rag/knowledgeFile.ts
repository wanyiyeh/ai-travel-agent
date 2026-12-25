// PLAN-014 (#548): the per-country knowledge file the chat's travel-knowledge
// answers are retrieved from. Built offline from Wikivoyage articles
// (scripts/rag-fetch-wikivoyage.ts), cut into sections small enough to quote,
// and kept with each piece's source so an answer can link back to it.
// Pure, so the build script, the eval and the server share the format.

import { brotliCompressSync, brotliDecompressSync, constants } from "zlib";

import { z } from "zod";

import type { WikiSection } from "./wikitext";

/** Bumped when a field changes meaning, so an old reader refuses a new file. */
export const KNOWLEDGE_FILE_FORMAT = 1;
export const WIKIVOYAGE_LICENSE = "CC BY-SA 4.0";
export const WIKIVOYAGE_LICENSE_URL =
  "https://creativecommons.org/licenses/by-sa/4.0/";
/** English Wikivoyage: the Chinese edition covers few Japanese or Korean cities. */
export const WIKIVOYAGE_BASE_URL = "https://en.wikivoyage.org/wiki/";

/**
 * Top-level sections worth retrieving. Left out: lists of places (See, Do,
 * Sleep, Districts, Cities, Regions, Go next), which OpenStreetMap covers,
 * and Learn and Work, which no trip question needs.
 */
export const KNOWLEDGE_SECTIONS: ReadonlySet<string> = new Set([
  "",
  "Understand",
  "Get in",
  "Get around",
  "Talk",
  "Buy",
  "Eat",
  "Drink",
  "Stay safe",
  "Stay healthy",
  "Respect",
  "Connect",
  "Cope",
]);
/**
 * Kept only in a country article: there See and Do are prose about kinds
 * of sights and customs (onsen etiquette, shrine visits), while a city's
 * are lists of places, which OpenStreetMap covers.
 */
export const COUNTRY_ONLY_SECTIONS: ReadonlySet<string> = new Set([
  "See",
  "Do",
]);
/** Longest piece: a few paragraphs, short enough to quote in a reply. */
export const CHUNK_MAX_CHARS = 1200;
/** Shorter pieces are headings with a line under them: nothing to answer from. */
export const CHUNK_MIN_CHARS = 80;

const articleSchema = z.object({
  title: z.string().min(1),
  /** A country article answers for every city in it; a city one only for that city. */
  scope: z.enum(["country", "city"]),
  revision: z.number().int().positive(),
  /** When the revision was saved, as Wikivoyage gives it. */
  timestamp: z.string().min(1),
});

const chunkSchema = z.object({
  /** "Japan#12": the article and the piece's place in the file. */
  id: z.string().min(1),
  article: z.string().min(1),
  /** Heading path, e.g. ["Buy", "Tipping"]; [] for the article's lead. */
  section: z.array(z.string().min(1)),
  text: z.string().min(1),
});

const knowledgeFileSchema = z.object({
  format: z.literal(KNOWLEDGE_FILE_FORMAT),
  country: z.string().regex(/^[a-z]{2}$/),
  /** The day the articles were fetched: "2026-12-25". */
  version: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source: z.literal("wikivoyage"),
  license: z.literal(WIKIVOYAGE_LICENSE),
  articles: z.array(articleSchema),
  chunks: z.array(chunkSchema),
});

export type KnowledgeArticle = z.infer<typeof articleSchema>;
export type KnowledgeChunk = z.infer<typeof chunkSchema>;
export type KnowledgeFile = z.infer<typeof knowledgeFileSchema>;

export function knowledgeFileName(country: string, version: string): string {
  return `kb-${country}-${version}.json.br`;
}

export function articleUrl(title: string): string {
  return WIKIVOYAGE_BASE_URL + encodeURIComponent(title.replace(/ /g, "_"));
}

/** What an embedder reads for a piece: where it comes from, then the text. */
export function chunkDocument(chunk: KnowledgeChunk): string {
  const where = [chunk.article, ...chunk.section].join(" > ");
  return `${where}\n${chunk.text}`;
}

/**
 * An article's sections cut into pieces. A section longer than
 * CHUNK_MAX_CHARS is split between paragraphs; a single paragraph longer
 * than that is split between sentences.
 */
export function chunkArticle(
  article: string,
  sections: readonly WikiSection[],
  scope: KnowledgeArticle["scope"] = "city",
): Omit<KnowledgeChunk, "id">[] {
  const chunks: Omit<KnowledgeChunk, "id">[] = [];
  for (const { path, text } of sections) {
    const top = path[0] ?? "";
    const kept =
      KNOWLEDGE_SECTIONS.has(top) ||
      (scope === "country" && COUNTRY_ONLY_SECTIONS.has(top));
    if (!kept) continue;
    for (const piece of pack(text.split("\n\n").flatMap(splitLong)))
      if (piece.length >= CHUNK_MIN_CHARS)
        chunks.push({ article, section: [...path], text: piece });
  }
  return chunks;
}

function splitLong(paragraph: string): string[] {
  if (paragraph.length <= CHUNK_MAX_CHARS) return [paragraph];
  const sentences = paragraph.match(/[^.!?。！？]+[.!?。！？]*\s*/g) ?? [
    paragraph,
  ];
  return pack(
    sentences.flatMap((s) => {
      const out: string[] = [];
      for (let i = 0; i < s.length; i += CHUNK_MAX_CHARS)
        out.push(s.slice(i, i + CHUNK_MAX_CHARS));
      return out;
    }),
    " ",
  );
}

/** Joins neighbours while they fit, so pieces are as whole as possible. */
function pack(parts: readonly string[], joiner = "\n\n"): string[] {
  const out: string[] = [];
  let current = "";
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (!current) current = part;
    else if (current.length + joiner.length + part.length <= CHUNK_MAX_CHARS)
      current += joiner + part;
    else {
      out.push(current);
      current = part;
    }
  }
  if (current) out.push(current);
  return out;
}

/** Numbers the pieces per article, in file order. */
export function withChunkIds(
  chunks: readonly Omit<KnowledgeChunk, "id">[],
): KnowledgeChunk[] {
  const seen = new Map<string, number>();
  return chunks.map((chunk) => {
    const n = seen.get(chunk.article) ?? 0;
    seen.set(chunk.article, n + 1);
    return { id: `${chunk.article}#${n}`, ...chunk };
  });
}

export function encodeKnowledgeFile(file: KnowledgeFile): Buffer {
  const checked = checkReferences(knowledgeFileSchema.parse(file));
  return brotliCompressSync(Buffer.from(JSON.stringify(checked)), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  });
}

export function decodeKnowledgeFile(data: Buffer): KnowledgeFile {
  return checkReferences(
    knowledgeFileSchema.parse(
      JSON.parse(brotliDecompressSync(data).toString("utf8")),
    ),
  );
}

function checkReferences(file: KnowledgeFile): KnowledgeFile {
  const titles = new Set(file.articles.map((a) => a.title));
  const ids = new Set<string>();
  for (const chunk of file.chunks) {
    if (!titles.has(chunk.article))
      throw new Error(`Chunk ${chunk.id} names a missing article`);
    if (ids.has(chunk.id)) throw new Error(`Duplicate chunk id ${chunk.id}`);
    ids.add(chunk.id);
  }
  return file;
}
