// #687, ADR-0064: Singapore's hawker centres, where trips there eat. OSM tags
// them amenity=food_court, as it does mall food halls, coffee shops and
// canteens, and only the name tells them apart.

/** Countries whose hawker centres are imported as places to eat. */
export const HAWKER_CENTRE_COUNTRIES: readonly string[] = ["sg"];
/** OSM's tag for them, which most places carrying it only share. */
export const FOOD_COURT_AMENITY = "food_court";
/**
 * The kind an imported one carries. Our own value: places other countries
 * import for another tag can be a food_court too, and stay what they were.
 */
export const HAWKER_CENTRE_KIND = { amenity: "hawker_centre" } as const;

const HAWKER_NAME = /\b(hawker|food) (centre|center)\b|\bmarket\b/i;
/** Coffee shop chains and mall food halls with such a name. */
const NOT_HAWKER_NAME =
  /^(kim san leng|yi jia|kai xiang|meng soon huat|tangs|market hall)\b/i;
/** Ones travelers go to whose name doesn't say it. */
const KNOWN_HAWKER_NAMES: ReadonlySet<string> = new Set([
  "satay by the bay",
  "makansutra gluttons bay",
  "chinatown complex foodcourt",
]);

/** Whether a food court of `country` is a hawker centre: by name, or known enough for a Wikidata entry. */
export function isHawkerCentre(
  country: string,
  amenity: string | undefined,
  name: string,
  wikidata: string | undefined,
): boolean {
  if (!HAWKER_CENTRE_COUNTRIES.includes(country)) return false;
  if (amenity !== FOOD_COURT_AMENITY) return false;
  if (wikidata || KNOWN_HAWKER_NAMES.has(name.trim().toLowerCase()))
    return true;
  return HAWKER_NAME.test(name) && !NOT_HAWKER_NAME.test(name);
}

export const isHawkerCentreKind = (kind: Readonly<Record<string, string>>) =>
  kind.amenity === HAWKER_CENTRE_KIND.amenity;
