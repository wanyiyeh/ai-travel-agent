// PLAN-010 (#477, ADR-0023): the place types an OpenStreetMap place carries,
// in the app's own vocabulary (placeSource.ts). Moved from the quality gate's
// osmGoogleFetch.ts (src/lib/experimental), which the gate passed with (#454).

import type { PackagedPlace } from "./placeFile";

const CUISINE_TYPES: Record<string, string> = {
  ramen: "ramen_restaurant",
  sushi: "sushi_restaurant",
  tonkatsu: "tonkatsu_restaurant",
  yakitori: "yakitori_restaurant",
  yakiniku: "yakiniku_restaurant",
  curry: "japanese_curry_restaurant",
  japanese_curry: "japanese_curry_restaurant",
  izakaya: "japanese_izakaya_restaurant",
  japanese: "japanese_restaurant",
  korean: "korean_restaurant",
  korean_bbq: "korean_barbecue_restaurant",
  hot_pot: "hot_pot_restaurant",
  hotpot: "hot_pot_restaurant",
  chinese: "chinese_restaurant",
  italian: "italian_restaurant",
  pizza: "pizza_restaurant",
  french: "french_restaurant",
  indian: "indian_restaurant",
  thai: "thai_restaurant",
  vietnamese: "vietnamese_restaurant",
  seafood: "seafood_restaurant",
  steak_house: "steak_house",
  barbecue: "barbecue_restaurant",
  burger: "hamburger_restaurant",
  noodle: "noodle_shop",
};

const RELIGION_TYPES: Record<string, string> = {
  shinto: "shinto_shrine",
  buddhist: "buddhist_temple",
  christian: "church",
  muslim: "mosque",
  hindu: "hindu_temple",
  jewish: "synagogue",
};

const TOURISM_TYPES: Record<string, readonly string[]> = {
  attraction: ["tourist_attraction"],
  viewpoint: ["observation_deck", "tourist_attraction"],
  museum: ["museum", "tourist_attraction"],
  gallery: ["art_gallery"],
  theme_park: ["amusement_park", "tourist_attraction"],
  zoo: ["zoo", "tourist_attraction"],
  aquarium: ["aquarium", "tourist_attraction"],
  hotel: ["hotel", "lodging"],
  guest_house: ["guest_house", "lodging"],
  hostel: ["hostel", "lodging"],
};

const listOf = (value: string | undefined) =>
  (value ?? "")
    .split(";")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

/**
 * The types a place carries, main type first: the rule engine reads types[0]
 * as the primary type. Temples, parks, markets and malls have no
 * "attraction" tag in OSM, so they count as a tourist_attraction only with a
 * Wikidata entry; every neighbourhood shrine would otherwise be a sight.
 */
export function placeTypesOf(
  place: Pick<PackagedPlace, "kind" | "tags">,
): string[] {
  const { kind } = place;
  const tags = place.tags ?? {};
  const out: string[] = [];
  const notable = !!tags.wikidata;

  if (kind.amenity === "restaurant" || kind.amenity === "fast_food") {
    for (const c of listOf(tags.cuisine)) {
      if (CUISINE_TYPES[c]) out.push(CUISINE_TYPES[c]);
    }
    if (tags["diet:vegan"] === "only") out.push("vegan_restaurant");
    if (["only", "yes"].includes(tags["diet:vegetarian"] ?? ""))
      out.push("vegetarian_restaurant");
    if (tags["diet:halal"] === "only") out.push("halal_restaurant");
    out.push(
      kind.amenity === "fast_food" ? "fast_food_restaurant" : "restaurant",
    );
  }
  if (kind.amenity === "cafe") {
    if (listOf(tags.cuisine).includes("coffee_shop")) out.push("coffee_shop");
    out.push("cafe");
  }
  if (kind.shop === "bakery") out.push("bakery");
  if (kind.amenity === "ice_cream") out.push("ice_cream_shop");
  if (kind.amenity === "bar") out.push("bar");
  if (kind.amenity === "pub") {
    out.push(
      listOf(tags.cuisine).includes("izakaya")
        ? "japanese_izakaya_restaurant"
        : "pub",
    );
  }

  if (kind.historic === "castle") out.push("castle", "tourist_attraction");
  if (kind.amenity === "place_of_worship") {
    const specific = RELIGION_TYPES[tags.religion ?? ""];
    if (specific) out.push(specific);
    out.push("place_of_worship");
    if (notable) out.push("tourist_attraction");
  }
  out.push(...(TOURISM_TYPES[kind.tourism ?? ""] ?? []));
  if (kind.leisure === "park" || kind.leisure === "garden") {
    out.push(kind.leisure);
    if (notable) out.push("tourist_attraction");
  }
  if (kind.amenity === "marketplace") {
    out.push("market");
    if (notable) out.push("tourist_attraction");
  }
  if (kind.shop === "mall" || kind.shop === "department_store") {
    out.push(kind.shop === "mall" ? "shopping_mall" : "department_store");
  }
  if (kind.historic === "monument") out.push("monument", "historical_landmark");
  else if (kind.historic === "castle") out.push("historical_landmark");
  if (kind.railway === "station") out.push("train_station", "subway_station");
  return [...new Set(out)];
}

const FOOD_AMENITIES = new Set([
  "restaurant",
  "fast_food",
  "cafe",
  "ice_cream",
  "bar",
  "pub",
]);

export const isFood = (p: Pick<PackagedPlace, "kind">) =>
  FOOD_AMENITIES.has(p.kind.amenity ?? "") || p.kind.shop === "bakery";

export const isSight = (p: Pick<PackagedPlace, "kind" | "tags">) =>
  placeTypesOf(p).includes("tourist_attraction") ||
  !!p.kind.leisure ||
  !!p.kind.historic;
