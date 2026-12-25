// PLAN-014 (#546): the hand-labelled question sets in scripts/rag-eval/ and
// what counts as a right answer. Knowledge questions name the article,
// section and words that answer them, not piece ids, and place queries name
// what kind of place answers them, not OSM ids, so neither set goes
// stale when the files are rebuilt.

import { z } from "zod";

import type { PackagedPlace } from "@/lib/osm/placeFile";

import type { KnowledgeChunk } from "./knowledgeFile";

const sectionLabelSchema = z.object({
  article: z.string().min(1),
  /** A heading path prefix: ["Buy"] also matches ["Buy", "Tipping"]. */
  section: z.array(z.string().min(1)),
  /**
   * A pattern (any case) in the pieces that hold the answer. A section alone
   * counted 「Buy > Tax」 as answering a question about tips (ADR-0046).
   */
  text: z.string().min(1),
});
export type SectionLabel = z.infer<typeof sectionLabelSchema>;

export const knowledgeQuestionSchema = z.object({
  id: z.string().min(1),
  country: z.string().regex(/^[a-z]{2}$/),
  q: z.string().min(1),
  /**
   * The English query the chat's classifier wrote for q (rag-eval-queries),
   * kept so a re-run is free. Empty: it isn't travel knowledge to the
   * classifier, so nothing is searched.
   */
  search: z.string().optional(),
  /** City articles the trip has, as retrieval would be told. */
  cities: z.array(z.string().min(1)).default([]),
  /**
   * Any one of these answers the question. Empty: the knowledge file can't
   * answer it, and retrieval should find nothing; these set the threshold.
   */
  relevant: z.array(sectionLabelSchema),
});
export type KnowledgeQuestion = z.infer<typeof knowledgeQuestionSchema>;

const placeMatchSchema = z
  .object({
    categories: z.array(z.string().min(1)).optional(),
    /** OSM key → values, e.g. { tourism: ["museum"] }. */
    kind: z.record(z.string(), z.array(z.string().min(1))).optional(),
    /** Any of these in the cuisine tag. */
    cuisine: z.array(z.string().min(1)).optional(),
    diet: z.array(z.enum(["vegan", "vegetarian", "halal"])).optional(),
    /**
     * Any of these in one of the names: for kinds OSM rarely tags, like a
     * barbecue restaurant without a cuisine tag.
     */
    nameIncludes: z.array(z.string().min(1)).optional(),
  })
  .refine((m) => Object.values(m).some((v) => v !== undefined), {
    message: "A match needs at least one condition",
  });
export type PlaceMatch = z.infer<typeof placeMatchSchema>;

export const placeQuerySchema = z.object({
  id: z.string().min(1),
  country: z.string().regex(/^[a-z]{2}$/),
  /** The place file city's English name; places near it are searched. */
  city: z.string().min(1),
  q: z.string().min(1),
  /** Any one of these makes a place relevant. */
  relevant: z.array(placeMatchSchema).min(1),
});
export type PlaceQuery = z.infer<typeof placeQuerySchema>;

export function chunkMatches(
  chunk: KnowledgeChunk,
  label: SectionLabel,
): boolean {
  return (
    chunk.article === label.article &&
    label.section.every((s, i) => chunk.section[i] === s) &&
    new RegExp(label.text, "i").test(chunk.text)
  );
}

/** Every condition of the match holds for the place. */
export function placeMatches(place: PackagedPlace, match: PlaceMatch): boolean {
  if (
    match.categories &&
    !match.categories.some((c) => (place.categories as string[]).includes(c))
  )
    return false;
  if (match.kind) {
    const ok = Object.entries(match.kind).some(([key, values]) => {
      const v = place.kind[key];
      return v !== undefined && values.includes(v);
    });
    if (!ok) return false;
  }
  if (match.cuisine) {
    const cuisines = (place.tags?.cuisine ?? "")
      .split(";")
      .map((c) => c.trim());
    if (!match.cuisine.some((c) => cuisines.includes(c))) return false;
  }
  if (match.diet) {
    const ok = match.diet.some((d) => {
      const v = place.tags?.[`diet:${d}`];
      return v === "yes" || v === "only";
    });
    if (!ok) return false;
  }
  if (match.nameIncludes) {
    const names = [place.name, place.zh, place.en]
      .filter((n): n is string => !!n)
      .map((n) => n.toLowerCase());
    const ok = match.nameIncludes.some((part) =>
      names.some((n) => n.includes(part.toLowerCase())),
    );
    if (!ok) return false;
  }
  return true;
}
