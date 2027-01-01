// PLAN-020 (#680): the place types beyond a city trip's basics (ski areas,
// hot springs, waterfalls, lakes...), and which of OSM's places count as each.
// The rules were set with the user from Japan's counts and samples (#680).
// Pure: importFeatures.ts reads a feature's categories from here.

/** Countries these types are imported for; every other keeps what it had. */
export const EXTRA_TYPE_COUNTRIES: readonly string[] = ["jp"];

/** Access values that mean a visitor can't go in. */
const NO_ENTRY: ReadonlySet<string> = new Set(["private", "no"]);

type Properties = Readonly<Record<string, string | number>>;

interface ExtraTypeRule {
  /** Any one of these tags puts a place in the category. */
  tags: Readonly<Record<string, readonly string[]>>;
  /** Only places with a Wikidata entry: the rest are too many to be known. */
  wikidata?: true;
  /** What the tags alone can't tell apart. */
  accepts?: (properties: Properties) => boolean;
}

const nameOf = (p: Properties) => String(p.name ?? "");
const valuesOf = (p: Properties, key: string) =>
  String(p[key] ?? "")
    .split(";")
    .map((v) => v.trim());

/** Foot and hand baths, and baths of a hotel or only for its guests. */
const NOT_A_BATH_VISIT = /足湯|手湯|指湯|専用|旅館|ホテル|民宿|hotel/i;
const LIMB_BATHS = ["foot_bath", "hand_bath", "finger_bath"];
const LODGING = ["hotel", "guest_house", "hostel", "alpine_hut"];

/**
 * A hot spring bath to visit for the day. Most public baths don't say what
 * they are, and mix sento, saunas and care homes, so without `bath:type` it
 * takes both 温泉 in the name and a Wikidata entry.
 */
function isOnsen(p: Properties): boolean {
  if (NOT_A_BATH_VISIT.test(nameOf(p))) return false;
  if (LODGING.includes(String(p.tourism ?? ""))) return false;
  const types = valuesOf(p, "bath:type");
  if (types.some((t) => LIMB_BATHS.includes(t))) return false;
  if (p.natural === "hot_spring" && p.wikidata) return true;
  if (p.amenity !== "public_bath") return false;
  if (p["bath:type"] !== undefined) return types.includes("onsen");
  return nameOf(p).includes("温泉") && !!p.wikidata;
}

/**
 * Town pools, children's splash pools, beaches, ones whose name says closed,
 * and names that only say what is there (プール, 更衣室), often one part of a
 * bigger place.
 */
const NOT_A_WATER_PARK =
  /[市町村区公]民|[市町村区]営|児童|ちびっ子|幼稚園|じゃぶ|ジャブ|わんぱく|水遊び|親水|スイミング|閉園|休場|練習|更衣室|海水浴場|水泳場|温水プール|^(ファミリー|ジャンボ|レジャー|河川)?プール$|^(ループ|ジャイアント)?スライダー$/;

/**
 * One category per type, so later steps can tell which need a check that
 * visitors can get there (ADR-0065) and which are never a stop.
 */
export const EXTRA_TYPE_RULES = {
  skiAreas: { tags: { landuse: ["winter_sports"] } },
  beaches: { tags: { natural: ["beach"] } },
  onsen: {
    tags: { amenity: ["public_bath"], natural: ["hot_spring"] },
    accepts: isOnsen,
  },
  waterParks: {
    tags: { leisure: ["water_park"] },
    accepts: (p) => !NOT_A_WATER_PARK.test(nameOf(p)),
  },
  /** Not broadcast masts; Tokyo Tower is one, but also an attraction. */
  towers: {
    tags: { man_made: ["tower", "lighthouse"] },
    wikidata: true,
    accepts: (p) => !isBroadcastTower(p),
  },
  /** Not memorials, roadside shrines or vehicles. */
  historicSites: {
    tags: {
      historic: [
        "archaeological_site",
        "building",
        "yes",
        "ruins",
        "tomb",
        "manor",
        "heritage",
        "fort",
        "house",
        "city_gate",
      ],
    },
    wikidata: true,
  },
  theatres: { tags: { amenity: ["theatre", "planetarium"] }, wikidata: true },
  /** 竹下通り and 錦小路通; a pedestrian bridge is not a street to visit. */
  shoppingStreets: {
    tags: { highway: ["pedestrian"] },
    wikidata: true,
    accepts: (p) => p.bridge === undefined || p.bridge === "no",
  },
  waterfalls: { tags: { waterway: ["waterfall"] }, wikidata: true },
  /** `water` tells a lake from the reservoirs and ponds (#584). */
  lakes: { tags: { water: ["lake", "lagoon"] }, wikidata: true },
  gorges: { tags: { natural: ["gorge", "valley"] }, wikidata: true },
  caves: { tags: { natural: ["cave_entrance"] }, wikidata: true },
  capes: { tags: { natural: ["cape"] }, wikidata: true },
  nationalParks: { tags: { boundary: ["national_park"] }, wikidata: true },
  natureReserves: { tags: { leisure: ["nature_reserve"] }, wikidata: true },
  breweries: {
    tags: {
      craft: ["winery", "brewery", "distillery", "sake", "sake_brewery"],
    },
    wikidata: true,
  },
  /** For reference only, never a stop. */
  peaks: { tags: { natural: ["peak", "volcano"] }, wikidata: true },
  /** Where visitors arrive at a sight nearby, not sights themselves. */
  cableCarStations: { tags: { aerialway: ["station"] } },
  visitorCentres: { tags: { information: ["visitor_centre"] } },
  ferryTerminals: { tags: { amenity: ["ferry_terminal"] } },
} as const satisfies Record<string, ExtraTypeRule>;

export type ExtraPlaceCategory = keyof typeof EXTRA_TYPE_RULES;

/**
 * How sure a trip must be before it uses a place nobody asked for (ADR-0065):
 * - general: the import rules are enough, or a Wikidata entry on top
 *   (PLANNED_WITH_WIKIDATA)
 * - high: visitors may not get there, so it needs evidence that they can
 * - reference: never a stop
 * - arrival: only where visitors arrive at a sight nearby
 */
export type PlaceRisk = "general" | "high" | "reference" | "arrival";

export const RISK_OF_CATEGORY: Readonly<Record<ExtraPlaceCategory, PlaceRisk>> =
  {
    skiAreas: "general",
    beaches: "general",
    onsen: "general",
    waterParks: "general",
    towers: "general",
    historicSites: "general",
    theatres: "general",
    shoppingStreets: "general",
    waterfalls: "high",
    lakes: "high",
    gorges: "high",
    caves: "high",
    capes: "high",
    nationalParks: "high",
    natureReserves: "high",
    breweries: "high",
    peaks: "reference",
    cableCarStations: "arrival",
    visitorCentres: "arrival",
    ferryTerminals: "arrival",
  };

/**
 * General-risk categories a trip only uses unasked with a Wikidata entry
 * (ADR-0073): the rest are mostly town pools, single slides and beaches
 * nobody goes out of their way for. Still in the file, to be found by name.
 */
const PLANNED_WITH_WIKIDATA: readonly ExtraPlaceCategory[] = [
  "beaches",
  "waterParks",
];

/** Whether a place's categories ask for a Wikidata entry it may not have. */
export const needsWikidataToPlan = (categories: readonly string[]) =>
  PLANNED_WITH_WIKIDATA.some((c) => categories.includes(c));

/** Of a place in several categories, the first of these it has counts. */
const RISK_ORDER: readonly PlaceRisk[] = [
  "reference",
  "high",
  "general",
  "arrival",
];

export const isExtraCategory = (c: string): c is ExtraPlaceCategory =>
  Object.hasOwn(EXTRA_TYPE_RULES, c);

/** The risk of a place's extra categories; undefined when it has none. */
export function riskOf(categories: readonly string[]): PlaceRisk | undefined {
  const risks = categories
    .filter(isExtraCategory)
    .map((c) => RISK_OF_CATEGORY[c]);
  return RISK_ORDER.find((risk) => risks.includes(risk));
}

/**
 * Whether a place is in the file only for its extra categories. One that was
 * there before (a waterfall tagged as an attraction) stays the sight it was.
 */
export const isExtraOnly = (p: { categories?: readonly string[] }) =>
  !!p.categories?.length && p.categories.every(isExtraCategory);

const RULES = Object.entries(EXTRA_TYPE_RULES) as [
  ExtraPlaceCategory,
  ExtraTypeRule,
][];

function isBroadcastTower(p: Properties): boolean {
  return (
    p.man_made === "tower" &&
    valuesOf(p, "tower:type").includes("communication")
  );
}

/** Whether these types are imported for `country`. */
export const hasExtraTypes = (country: string) =>
  EXTRA_TYPE_COUNTRIES.includes(country);

/** A place of `country` marked as closed to visitors. */
export const isClosedToVisitors = (country: string, p: Properties) =>
  hasExtraTypes(country) && NO_ENTRY.has(String(p.access ?? ""));

/**
 * A building left out above on purpose, which its Wikidata entry must not
 * bring back as a landmark (ADR-0043): a mast, or a bath not to visit.
 */
export const isRejectedExtraType = (country: string, p: Properties) =>
  hasExtraTypes(country) &&
  (isBroadcastTower(p) || p.amenity === "public_bath");

/**
 * The extra categories of a feature's tags, and the tags that say so. Empty
 * for other countries and for places closed to visitors.
 */
export function extraTypesOf(
  country: string,
  p: Properties,
): { categories: ExtraPlaceCategory[]; kind: Record<string, string> } {
  const categories: ExtraPlaceCategory[] = [];
  const kind: Record<string, string> = {};
  if (!hasExtraTypes(country) || isClosedToVisitors(country, p))
    return { categories, kind };
  for (const [category, rule] of RULES) {
    const matched = Object.entries(rule.tags).filter(([key, values]) =>
      values.includes(String(p[key] ?? "")),
    );
    if (matched.length === 0) continue;
    if (rule.wikidata && !p.wikidata) continue;
    if (rule.accepts && !rule.accepts(p)) continue;
    categories.push(category);
    for (const [key] of matched) kind[key] = String(p[key]);
  }
  return { categories, kind };
}

/** The osmium tags-filter expressions for these types, one per key. */
export function extraFilterExpressions(country: string): string[] {
  if (!hasExtraTypes(country)) return [];
  const byKey = new Map<string, Set<string>>();
  for (const [, { tags }] of RULES)
    for (const [key, values] of Object.entries(tags)) {
      const set = byKey.get(key) ?? new Set<string>();
      for (const v of values) set.add(v);
      byKey.set(key, set);
    }
  return [...byKey].map(
    ([key, values]) => `nwr/${key}=${[...values].join(",")}`,
  );
}
