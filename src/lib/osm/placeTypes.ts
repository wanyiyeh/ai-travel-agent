// PLAN-010 (#477, ADR-0023): the place types an OpenStreetMap place carries,
// in the app's own vocabulary (placeSource.ts). Moved from the quality gate's
// osmGoogleFetch.ts (src/lib/experimental), which the gate passed with (#454).

import {
  isExtraCategory,
  isExtraOnly,
  type ExtraPlaceCategory,
} from "./extraPlaceTypes";
import { HAWKER_CENTRE_KIND, isHawkerCentreKind } from "./hawkerCentres";
import { BOUNDARY_DISTRICT_KIND } from "./importFeatures";
import type { PackagedPlace } from "./placeFile";

/**
 * A named area (仁寺洞, 三清洞) is a sight only when Claude scored it at least
 * this (ADR-0034): "popular, most itineraries include it" on the scoring
 * scale (sightScores.ts). Most quarters with a Wikidata entry are ordinary
 * residential ones, which Claude scores 1 to 3.
 */
export const DISTRICT_MIN_SCORE = 6;
/**
 * A monument tagged as nothing else is a sight from the same score (#615):
 * 靈應寺's 67 m Guanyin has no Wikidata entry, while most monuments are
 * roadside memorials, a Wikidata entry or not.
 */
const MONUMENT_MIN_SCORE = DISTRICT_MIN_SCORE;
/** An archaeological site tagged as nothing else, from the same score (#738). */
const ARCHAEOLOGICAL_SITE_MIN_SCORE = DISTRICT_MIN_SCORE;
/** A gallery with a Wikidata entry, from the same score (#744). */
const GALLERY_MIN_SCORE = DISTRICT_MIN_SCORE;
/**
 * A station also tagged as an attraction is a sight, not a station, from this
 * score: a mountain railway's upper end stands for its summit (徐尼格觀景台,
 * 皮拉圖斯山), which was dropped as a station (#779).
 */
const STATION_SIGHT_MIN_SCORE = 8;
const DISTRICT_PLACES = new Set(["neighbourhood", "quarter"]);
/** The place type a district carries, in our own vocabulary (not Google's). */
export const DISTRICT_TYPE = "district";

/**
 * The type a night candidate also carries when Claude marked it as mainly an
 * evening out (新宿ゴールデン街, ADR-0035): it is planned after dinner, never
 * among the day's stops.
 */
export const NIGHT_DISTRICT_TYPE = "night_district";

/**
 * A named area imported as a district (ADR-0034), or a boundary imported as
 * one (ADR-0041), whatever its score.
 */
export const isDistrict = (p: Pick<PackagedPlace, "kind">) =>
  DISTRICT_PLACES.has(p.kind.place ?? "") || isBoundaryDistrict(p);

/**
 * A known building imported as a landmark (ADR-0043), whatever its score:
 * only landmarks carry a building in their kind.
 */
export const isLandmark = (p: Pick<PackagedPlace, "kind">) => !!p.kind.building;

/**
 * A gallery worth scoring (#744): OSM tags the National Gallery and Tate
 * Modern tourism=gallery, as it does every small art dealer, so only those
 * with a Wikidata entry are listed and only a score makes one a sight.
 */
export const isKnownGallery = (p: Pick<PackagedPlace, "kind" | "tags">) =>
  p.kind.tourism === "gallery" && !!p.tags?.wikidata;

/** A district imported from an administrative boundary (ADR-0041). */
export const isBoundaryDistrict = (p: Pick<PackagedPlace, "kind">) =>
  p.kind.boundary === BOUNDARY_DISTRICT_KIND.boundary;

/**
 * An area tagged only as an attraction, with no museum, temple, park or shop
 * tag that would say what it is: 新宿ゴールデン街 (tourism=attraction) and
 * 思い出横丁 (place=locality too) are bar alleys mapped this way, not as
 * districts (ADR-0035).
 */
const isPlainAttraction = (p: Pick<PackagedPlace, "kind">) =>
  p.kind.tourism === "attraction" &&
  Object.keys(p.kind).every((k) => k === "tourism" || k === "place");

/**
 * What Claude is asked about for night (ADR-0035): a district sight, or a
 * plain attraction scored as high. An evening out is a highlight of the
 * day, so a little-known one is not worth it; and the low-scored ones Claude
 * marked night in the first run were red-light districts (飛田新地, 吉原).
 */
export const isNightCandidate = (
  p: Pick<PackagedPlace, "kind" | "tags" | "score">,
) =>
  (p.score ?? 0) >= DISTRICT_MIN_SCORE &&
  (isDistrict(p) ? !!p.tags?.wikidata : isPlainAttraction(p));

/**
 * Names of convenience store chains, at the start of the local name. Mappers
 * tag many of these stores as restaurants, and one was planned for lunch
 * (#614). The name tells them apart better than the tags: `shop=convenience`
 * is also on real noodle shops, and a `brand` of 7-Eleven on 吉野家.
 */
const CONVENIENCE_STORE_NAMES = [
  /^(7|seven)[\s-]?eleven/,
  /^7-11(?!\d)/,
  /^セブン[\s・-]?イレブン/,
  /^เซเว่น\s?อีเลฟเว่น/,
  /^세븐일레븐/,
  /^(ファミリーマート|family\s?mart)/,
  /^(ローソン|lawson($|\s))/,
  /^(ミニストップ|미니스톱|mini\s?stop)/,
  /^(デイリーヤマザキ|セイコーマート)/,
  /^(이마트|emart\s?)24/,
  /^gs\s?25/,
  // Two letters start many other names: alone, or with a branch's name.
  /^cu($|\s.*점$)/,
];

function isConvenienceStore(name: string | undefined): boolean {
  const plain = name?.normalize("NFKC").trim().toLowerCase() ?? "";
  return CONVENIENCE_STORE_NAMES.some((pattern) => pattern.test(plain));
}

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

/**
 * The type of each extra category (PLAN-020): Google's name where the app
 * already reads one (climate.ts asks a ski_resort for snow), else our own.
 */
const EXTRA_CATEGORY_TYPES: Readonly<Record<ExtraPlaceCategory, string>> = {
  skiAreas: "ski_resort",
  beaches: "beach",
  onsen: "public_bath",
  waterParks: "water_park",
  towers: "tower",
  historicSites: "historical_landmark",
  theatres: "performing_arts_theater",
  shoppingStreets: "shopping_street",
  waterfalls: "waterfall",
  lakes: "lake",
  gorges: "gorge",
  caves: "cave",
  capes: "cape",
  nationalParks: "national_park",
  natureReserves: "nature_reserve",
  breweries: "brewery",
  peaks: "mountain_peak",
  cableCarStations: "cable_car_station",
  visitorCentres: "visitor_center",
  ferryTerminals: "ferry_terminal",
};

/** The type of one extra category, by its tags where they say more. */
function extraTypeOf(
  category: ExtraPlaceCategory,
  kind: PackagedPlace["kind"],
): string {
  if (category === "breweries" && kind.craft === "winery") return "winery";
  if (category === "theatres" && kind.amenity === "planetarium")
    return "planetarium";
  return EXTRA_CATEGORY_TYPES[category];
}

const listOf = (value: string | undefined) =>
  (value ?? "")
    .split(";")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

/** The types of a place to eat or drink; none for anything else. */
function foodTypesOf(
  kind: PackagedPlace["kind"],
  tags: NonNullable<PackagedPlace["tags"]>,
): string[] {
  const out: string[] = [];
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
  // Main type first, so lunch and dinner aren't both at one (pickMeals).
  if (isHawkerCentreKind(kind)) out.push("food_court", "restaurant");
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
  return out;
}

/**
 * The types a place carries, main type first: the rule engine reads types[0]
 * as the primary type. Temples, parks, markets and malls have no
 * "attraction" tag in OSM, so they count as a tourist_attraction only with a
 * Wikidata entry; every neighbourhood shrine would otherwise be a sight.
 * A district, a monument or a gallery is one only with Claude's score
 * (DISTRICT_MIN_SCORE, MONUMENT_MIN_SCORE, GALLERY_MIN_SCORE). A district's type
 * is our own "district", not Google's "neighborhood", so the stay a district
 * gets never changes what a Google place's types map to.
 * A place here only for an extra category (PLAN-020) has that type alone and
 * is never a tourist_attraction: only a search for the type finds it.
 */
export function placeTypesOf(
  place: Pick<PackagedPlace, "kind" | "tags" | "score" | "night"> &
    Partial<Pick<PackagedPlace, "name" | "categories">>,
): string[] {
  const { kind } = place;
  if (isExtraOnly(place))
    return (place.categories as ExtraPlaceCategory[]).map((c) =>
      extraTypeOf(c, kind),
    );
  const tags = place.tags ?? {};
  const out: string[] = [];
  const notable = !!tags.wikidata;

  if (isConvenienceStore(place.name)) out.push("convenience_store");
  else out.push(...foodTypesOf(kind, tags));

  if (kind.historic === "castle") out.push("castle", "tourist_attraction");
  if (kind.amenity === "place_of_worship") {
    const specific = RELIGION_TYPES[tags.religion ?? ""];
    if (specific) out.push(specific);
    out.push("place_of_worship");
    if (notable) out.push("tourist_attraction");
  }
  out.push(...(TOURISM_TYPES[kind.tourism ?? ""] ?? []));
  if (isKnownGallery(place) && (place.score ?? 0) >= GALLERY_MIN_SCORE)
    out.push("tourist_attraction");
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
  if (kind.historic === "monument") {
    out.push("monument", "historical_landmark");
    if ((place.score ?? 0) >= MONUMENT_MIN_SCORE)
      out.push("tourist_attraction");
  } else if (kind.historic === "castle") out.push("historical_landmark");
  const stationIsSight =
    kind.tourism === "attraction" &&
    (place.score ?? 0) >= STATION_SIGHT_MIN_SCORE;
  if (kind.railway === "station" && !stationIsSight)
    out.push("train_station", "subway_station");
  if (isDistrict(place)) {
    out.push(DISTRICT_TYPE);
    if (notable && (place.score ?? 0) >= DISTRICT_MIN_SCORE) {
      out.push("tourist_attraction");
    }
  }
  // A landmark is a sight only with Claude's score, as a district is: most
  // buildings with a Wikidata entry are offices, halls and stadiums.
  if (isLandmark(place) && notable && (place.score ?? 0) >= DISTRICT_MIN_SCORE)
    out.push("tourist_attraction");
  // Only one no other tag describes: the rest keep the types they had.
  if (out.length === 0 && notable && kind.historic === "archaeological_site") {
    out.push("historical_landmark");
    if ((place.score ?? 0) >= ARCHAEOLOGICAL_SITE_MIN_SCORE)
      out.push("tourist_attraction");
  }
  if (place.night && isNightCandidate(place)) out.push(NIGHT_DISTRICT_TYPE);
  return [...new Set(out)];
}

/**
 * The types a place that was a sight before PLAN-020 also is by its extra
 * categories, which placeTypesOf leaves out (ADR-0066); none for any other.
 */
export const categoryTypesOf = (
  p: Pick<PackagedPlace, "kind" | "categories">,
): string[] =>
  isExtraOnly(p)
    ? []
    : p.categories.filter(isExtraCategory).map((c) => extraTypeOf(c, p.kind));

const FOOD_AMENITIES = new Set<string>([
  "restaurant",
  "fast_food",
  "cafe",
  "ice_cream",
  "bar",
  "pub",
  HAWKER_CENTRE_KIND.amenity,
]);

export const isFood = (p: Pick<PackagedPlace, "kind">) =>
  FOOD_AMENITIES.has(p.kind.amenity ?? "") || p.kind.shop === "bakery";

export const isSight = (
  p: Pick<PackagedPlace, "kind" | "tags" | "score" | "night"> &
    Partial<Pick<PackagedPlace, "categories">>,
) =>
  !isExtraOnly(p) &&
  (placeTypesOf(p).includes("tourist_attraction") ||
    !!p.kind.leisure ||
    !!p.kind.historic);
