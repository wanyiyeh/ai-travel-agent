// PLAN-014 (#546, #552): what an embedder reads for one OpenStreetMap place:
// its names, what it is, its cuisine and diets, and its description when it
// has one. Only our own place file and description files, never Google
// content (ADR-0008). Pure, so the eval and the place index read the same text.

import type { PackagedPlace } from "@/lib/osm/placeFile";

/** Tags that say something a traveller would search by. */
const DIET_TAGS = ["diet:vegan", "diet:vegetarian", "diet:halal"] as const;

const words = (value: string) => value.replace(/[_;]/g, " ").trim();

export function placeDocument(
  place: PackagedPlace,
  description?: string,
): string {
  const names = [place.zh, place.en, place.name].filter(
    (n, i, all): n is string => !!n && all.indexOf(n) === i,
  );
  const lines = [
    names.join(" / "),
    [...place.categories, ...Object.values(place.kind).map(words)].join(", "),
  ];
  const cuisine = place.tags?.cuisine;
  if (cuisine) lines.push(`cuisine: ${words(cuisine)}`);
  const diets = DIET_TAGS.filter((t) => {
    const v = place.tags?.[t];
    return v === "yes" || v === "only";
  }).map((t) => t.slice("diet:".length));
  if (diets.length) lines.push(`diet: ${diets.join(", ")}`);
  if (description) lines.push(description);
  return lines.join("\n");
}
