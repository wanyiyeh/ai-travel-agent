// #646: restaurants that serve nothing but vegetarian food. One in fourteen
// in Vietnam is, and a traveler who didn't ask for one got them far more often.

import type { PackagedPlace } from "./placeFile";
import { namesOf } from "./placeSearch";

const RESTAURANT_AMENITIES = ["restaurant", "fast_food"];
/** Whole words in a name that say the kitchen is vegetarian. */
const VEGETARIAN_WORDS = ["vegetarian", "vegan", "veggie"];
/** The same in one country's language; in Thailand 「Chay」 is a name. */
const LOCAL_WORDS: Record<string, readonly string[]> = {
  vn: ["chay"],
  // 「Restoran Sayur-Sayuran」, and the short form signs use (#676).
  my: ["sayuran", "vege"],
  cz: ["veget", "vegetariánská"],
  it: ["vegetariano", "vegetariana", "vegano", "vegana", "veg", "veggy"],
  // German and French.
  ch: [
    "vegetarisch",
    "vegetarische",
    "vegetarisches",
    "végétarien",
    "végétarienne",
  ],
};
/**
 * The same where names are written without spaces (#729), found anywhere in
 * one: 「大自然素食」. Not 「素」 or 「齋」 alone, which are in other names.
 */
const LOCAL_PARTS: Record<string, readonly string[]> = {
  hk: ["素食", "素齋", "齋廚"],
  mo: ["素食", "素齋", "齋廚"],
  tw: ["素食", "素齋", "蔬食"],
};
/** 「with vegetarian options」, 「Non Vegetarian」: a kitchen for everyone. */
const NOT_ONLY = /\bnon[- ]?veg|\boptions?\b/i;

const wordsOf = (name: string) =>
  name
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u);

/**
 * Whether a restaurant is vegetarian or vegan only, by its tags or, as four
 * in ten of Vietnam's have no such tag, by its name. One that merely has
 * vegetarian dishes (diet:vegetarian=yes) is not, nor is a café.
 */
export function isVegetarianOnly(
  country: string | undefined,
  place: Pick<PackagedPlace, "name" | "zh" | "en" | "tags" | "kind">,
): boolean {
  if (!RESTAURANT_AMENITIES.includes(place.kind.amenity ?? "")) return false;
  const tags = place.tags ?? {};
  if (tags["diet:vegetarian"] === "only" || tags["diet:vegan"] === "only")
    return true;
  const says = [...VEGETARIAN_WORDS, ...(LOCAL_WORDS[country ?? ""] ?? [])];
  const parts = LOCAL_PARTS[country ?? ""] ?? [];
  return namesOf(place).some(
    (name) =>
      !NOT_ONLY.test(name) &&
      (wordsOf(name).some((w) => says.includes(w)) ||
        parts.some((part) => name.includes(part))),
  );
}
