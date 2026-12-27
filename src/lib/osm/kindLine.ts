// #485, ADR-0028: the line under an OpenStreetMap meal or lodging that has no
// written description: what kind of place it is and its cuisine, from the
// place file alone. Most restaurants and hotels aren't known enough for
// Claude to describe (ADR-0027), and a list where some meals have a line and
// others none reads as broken.

import { HAWKER_CENTRE_KIND } from "./hawkerCentres";
import type { PlaceCategory } from "./importFeatures";
import { knownCuisineLabels } from "./placeDetails";
import type { PackagedPlace } from "./placeFile";

/** Categories whose places are picked as meals or lodging, and so get a kind line. */
export const KIND_LINE_CATEGORIES: readonly PlaceCategory[] = [
  "restaurants",
  "fastFood",
  "cafes",
  "bars",
  "lodging",
];
/** Most cuisines named; OSM sometimes lists many. */
export const KIND_LINE_MAX_CUISINES = 2;

/** OSM kind values, by key, in Chinese. */
const KIND_LABELS: Record<string, Record<string, string>> = {
  amenity: {
    restaurant: "餐廳",
    fast_food: "速食店",
    cafe: "咖啡廳",
    ice_cream: "冰淇淋店",
    bar: "酒吧",
    pub: "酒館",
    [HAWKER_CENTRE_KIND.amenity]: "熟食中心",
  },
  shop: { bakery: "麵包店" },
  tourism: { hotel: "飯店", guest_house: "民宿", hostel: "青年旅館" },
};

/**
 * `{ amenity: "restaurant" }` with `cuisine=ramen;japanese` → 「餐廳・拉麵、日本料理」.
 * Undefined for a place that isn't a meal or lodging, or whose kind we
 * don't name. A cuisine the kind already says (咖啡 for a 咖啡廳) is left out.
 */
export function kindLineOf(
  p: Pick<PackagedPlace, "categories" | "kind" | "tags">,
): string | undefined {
  if (!p.categories.some((c) => KIND_LINE_CATEGORIES.includes(c)))
    return undefined;
  const kind = Object.entries(p.kind)
    .map(([key, value]) => KIND_LABELS[key]?.[value])
    .find(Boolean);
  if (!kind) return undefined;
  const cuisines = p.tags?.cuisine
    ? knownCuisineLabels(p.tags.cuisine)
        .filter((c) => !kind.includes(c))
        .slice(0, KIND_LINE_MAX_CUISINES)
    : [];
  return cuisines.length ? `${kind}・${cuisines.join("、")}` : kind;
}
