// PLAN-010 (#472): turns the GeoJSON features osmium exports from a
// Geofabrik extract into the rows of the local OSM working database. Pure,
// so the import script only streams files and writes rows.

import {
  extraFilterExpressions,
  extraTypesOf,
  isClosedToVisitors,
  isRejectedExtraType,
  type ExtraPlaceCategory,
} from "./extraPlaceTypes";
import {
  FOOD_COURT_AMENITY,
  HAWKER_CENTRE_COUNTRIES,
  HAWKER_CENTRE_KIND,
  isHawkerCentre,
} from "./hawkerCentres";

/** The OSM keys whose value says what a place is. */
export const KIND_KEYS = [
  "tourism",
  "leisure",
  "amenity",
  "shop",
  "railway",
  "historic",
  "place",
] as const;

/**
 * Our own place categories, and the OSM tags that put a place in each. A
 * place can be in several. The same values feed the osmium filter, so a tag
 * missing here is never imported.
 */
export const CATEGORY_TAGS = {
  restaurants: { amenity: ["restaurant"] },
  fastFood: { amenity: ["fast_food"] },
  cafes: { amenity: ["cafe", "ice_cream"], shop: ["bakery"] },
  bars: { amenity: ["bar", "pub"] },
  sights: {
    tourism: [
      "attraction",
      "viewpoint",
      "museum",
      "gallery",
      "theme_park",
      "zoo",
      "aquarium",
    ],
    leisure: ["park", "garden"],
    historic: ["castle", "monument"],
  },
  worship: { amenity: ["place_of_worship"] },
  markets: { amenity: ["marketplace"] },
  shopping: { shop: ["mall", "department_store"] },
  lodging: { tourism: ["hotel", "guest_house", "hostel"] },
  stations: { railway: ["station"] },
  /**
   * Named areas such as 仁寺洞 and 三清洞 (#491, ADR-0034). Only those with a
   * Wikidata entry are imported, and only Claude's score makes one a sight
   * (placeTypes.ts): most are ordinary residential quarters.
   */
  districts: { place: ["neighbourhood", "quarter"] },
  /**
   * Buildings known enough for a Wikidata entry but with no tag above, such
   * as 東大門設計廣場 (building=public) and 崇禮門 (#513, ADR-0043). None comes
   * from these tags: featureToRow takes them from LANDMARK_COUNTRIES' extra
   * pass, and only Claude's score makes one a sight.
   */
  landmarks: {},
  /**
   * The types beyond a city trip's basics (PLAN-020). None comes from these
   * tags: extraPlaceTypes.ts has their rules, for EXTRA_TYPE_COUNTRIES only.
   */
  skiAreas: {},
  beaches: {},
  onsen: {},
  waterParks: {},
  towers: {},
  historicSites: {},
  theatres: {},
  shoppingStreets: {},
  waterfalls: {},
  lakes: {},
  gorges: {},
  caves: {},
  capes: {},
  nationalParks: {},
  natureReserves: {},
  breweries: {},
  peaks: {},
  cableCarStations: {},
  visitorCentres: {},
  ferryTerminals: {},
} as const satisfies Record<ExtraPlaceCategory, object> &
  Record<
    string,
    Partial<Record<(typeof KIND_KEYS)[number], readonly string[]>>
  >;

export type PlaceCategory = keyof typeof CATEGORY_TAGS;

/**
 * Administrative boundaries imported as districts too, by country (#515,
 * ADR-0041): in Korea a 洞 such as 명동 is often mapped only as its
 * boundary, with no named node. Japan's 町 and 丁目 mostly have a node the
 * district tags above already take, and the rest are residential.
 */
export const BOUNDARY_DISTRICT_LEVELS: Readonly<
  Record<string, readonly string[]>
> = { kr: ["8"] };
/** The kind a boundary district carries, so isDistrict knows it. */
export const BOUNDARY_DISTRICT_KIND = { boundary: "administrative" } as const;

/**
 * Countries where religious land with a Wikidata entry is a place of worship
 * too (ADR-0054): Hanoi's 文廟 is mapped only as landuse=religious, as are
 * 黑風洞 and 馬六甲's 青雲亭 in Malaysia (#676). Without the entry most of it
 * is a parish's or a village temple's plot.
 */
export const RELIGIOUS_LAND_COUNTRIES: readonly string[] = ["vn", "my"];
/** The kind such land carries, so it is read as any place of worship. */
export const RELIGIOUS_LAND_KIND = { amenity: "place_of_worship" } as const;

/**
 * Countries where a tourism tag with several values is read by the first one
 * CATEGORY_TAGS knows (#687): the Singapore Flyer is
 * 「attraction;theme_park」. Others would import places they never had.
 */
export const TOURISM_LIST_COUNTRIES: readonly string[] = ["sg", "my"];

/**
 * Malls that are a sight too, by country and OSM name (#675): 星耀樟宜 is
 * tagged only shop=mall, but its indoor waterfall is what travelers go for.
 * No other mall is read this way.
 */
export const SIGHT_MALLS: Readonly<Record<string, readonly string[]>> = {
  sg: ["Jewel Changi Airport"],
};

export interface NamedSight {
  /** What kind of sight it is, whatever its own tags say. */
  tourism: "attraction" | "theme_park";
  /** For a line visited from its last point, not its middle. */
  atLineEnd?: boolean;
}

/**
 * Well-known sights whose tags are not imported, by country and OSM id
 * (#729, ADR-0077): 海洋公園 is a resort, 大館 an arts centre, 議事亭前地 a pedestrian
 * street. Ids change when a mapper redraws the object; osm-import lists the
 * ones it no longer finds.
 */
export const NAMED_SIGHTS: Readonly<
  Record<string, Readonly<Record<string, NamedSight>>>
> = {
  hk: {
    r3676813: { tourism: "theme_park" }, // 香港海洋公園
    w591035975: { tourism: "attraction" }, // 大館
    w242554453: { tourism: "attraction" }, // PMQ 元創方
    // 昂坪纜車: drawn from 昂坪 to 東涌, where visitors board.
    w26351045: { tourism: "attraction", atLineEnd: true },
    w148228877: { tourism: "attraction" }, // 摩羅上街
    w155997180: { tourism: "attraction" }, // 淺水灣泳灘
    w97700177: { tourism: "attraction" }, // 石澳泳灘
    w1300658311: { tourism: "attraction" }, // 荷李活道的文武廟
  },
  mo: {
    w192573684: { tourism: "attraction" }, // 議事亭前地
    w183607324: { tourism: "attraction" }, // 官也街
    w404669396: { tourism: "attraction" }, // 東望洋炮台
    w306982652: { tourism: "attraction" }, // 戀愛巷
    w229205167: { tourism: "attraction" }, // 黑沙海灘
  },
  // #745: the summits, lakes and landmarks visitors go to. Peaks only seen
  // from afar and lakes too large for one point are left out.
  ch: {
    n11184000039: { tourism: "attraction" }, // 皮拉圖斯山, its summit station
    n26864447: { tourism: "attraction" }, // 瑞吉山
    n426925725: { tourism: "attraction" }, // 弗羅納爾普施托克山
    n31517556: { tourism: "attraction" }, // 古爾騰山
    n26862632: { tourism: "attraction" }, // 布里恩茲羅特洪峰
    n283740485: { tourism: "attraction" }, // 門利興山
    n2302330743: { tourism: "attraction" }, // 哈德庫爾姆
    n6037884622: { tourism: "attraction" }, // 徐尼格觀景台, its station
    n4313036325: { tourism: "attraction" }, // 少女峰車站
    n241018688: { tourism: "attraction" }, // 小馬特洪峰
    n26864467: { tourism: "attraction" }, // 羅什德內山
    w4806832: { tourism: "attraction" }, // 厄希嫩湖
    w131711222: { tourism: "attraction" }, // 藍湖
    r2192945: { tourism: "attraction" }, // 巴哈爾普湖
    w34291839: { tourism: "attraction" }, // 利菲爾湖
    w35329280: { tourism: "attraction" }, // 史特利湖
    r4076935: { tourism: "attraction" }, // 特呂布湖
    w254958900: { tourism: "attraction" }, // 聯邦宮
    r2989491: { tourism: "attraction" }, // 食童噴泉
    n846279674: { tourism: "attraction" }, // 跛腳椅
    n36174871: { tourism: "attraction" }, // 宗教改革紀念碑
    n1226470695: { tourism: "attraction" }, // 佛萊迪·墨裘瑞雕像
    n745919883: { tourism: "attraction" }, // 聖貝亞圖斯洞
    w1598563154: { tourism: "attraction" }, // 勞特布龍嫩山谷
    n2903487307: { tourism: "attraction" }, // 萊辛巴赫瀑布
  },
  // #773: mapped as villages, streets, land, lakes, lighthouses or shops.
  // 白楊步道 and 九曲洞 are left out: closed since the 2024 earthquake.
  tw: {
    n2774537348: { tourism: "attraction" }, // 西門町
    n3605015505: { tourism: "attraction" }, // 伊達邵
    n2347623249: { tourism: "attraction" }, // 華山1914
    w367812148: { tourism: "attraction" }, // 基隆的廟口夜市
    w65630200: { tourism: "attraction" }, // 日月潭纜車
    w115373530: { tourism: "attraction" }, // 高美濕地
    w203987696: { tourism: "attraction" }, // 台南的林百貨
    n3124088457: { tourism: "attraction" }, // 宮原眼科
    w262805714: { tourism: "attraction" }, // 一中街
    r3020111: { tourism: "attraction" }, // 佛光山佛陀紀念館
    w397783067: { tourism: "attraction" }, // 旗山老街
    r7210301: { tourism: "attraction" }, // 和平島公園
    r16794569: { tourism: "attraction" }, // 擎天崗大草原
    w563384988: { tourism: "attraction" }, // 嘉義文化路夜市
    w1484064323: { tourism: "attraction" }, // 台南的國華街三段
    w228244746: { tourism: "attraction" }, // 阿里山的姊妹潭
    n1067352387: { tourism: "attraction" }, // 內灣老街
    n6162597493: { tourism: "attraction" }, // 太平山森林遊樂區，在太平山莊旁
    n6959225885: { tourism: "attraction" }, // 金門太武山的毋忘在莒
    n2451220980: { tourism: "attraction" }, // 芹壁村
    w236254216: { tourism: "attraction" }, // 馬祖的媽祖巨神像
    n761954108: { tourism: "attraction" }, // 漁翁島燈塔
    w531151254: { tourism: "attraction" }, // 綠島燈塔
    n1838152717: { tourism: "attraction" }, // 蘭嶼的野銀部落
    // 貓空纜車: drawn from 動物園 to 貓空, the end visitors go for.
    w71266575: { tourism: "attraction", atLineEnd: true },
  },
  // #737: squares chosen by the user; Prague alone has hundreds, so place=square
  // is not imported. 十字軍廣場 and 摩拉維亞廣場 are imported by their own tags.
  cz: {
    r3366641: { tourism: "attraction" }, // 布拉格的瓦茨拉夫廣場
    r2362716: { tourism: "attraction" }, // 布拉格的舊城廣場
    r4270084: { tourism: "attraction" }, // 布拉格的城堡廣場
    r6750981: { tourism: "attraction" }, // 布拉格的小城廣場
    r4104361: { tourism: "attraction" }, // 庫倫洛夫的協和廣場
    w1306223603: { tourism: "attraction" }, // 卡羅維瓦利的劇院廣場
    w4934858: { tourism: "attraction" }, // 布爾諾的自由廣場
    w8153695: { tourism: "attraction" }, // 布爾諾的捲心菜市場
    // Memorials, a cemetery and art, not read as sights by their own tags.
    n3166450188: { tourism: "attraction" }, // 布拉格的卡夫卡旋轉頭像
    n1200250404: { tourism: "attraction" }, // 布拉格的卡夫卡雕像
    w176442801: { tourism: "attraction" }, // 布拉格的胡斯紀念碑
    w455283559: { tourism: "attraction" }, // 布拉格節拍器
    r422679: { tourism: "attraction" }, // 布拉格的維謝赫拉德公墓
    n332431322: { tourism: "attraction" }, // 布拉格的共產主義受難者紀念碑
  },
};

/**
 * Countries where an archaeological site with a Wikidata entry and no other
 * tag we read is a sight (#738): 赫庫蘭尼姆 is mapped this way. Most are
 * single houses and nuraghi, so only Claude's score makes one a stop
 * (placeTypes.ts).
 */
export const ARCHAEOLOGICAL_SITE_COUNTRIES: readonly string[] = ["it"];
const ARCHAEOLOGICAL_SITE = "archaeological_site";

/**
 * Sights whose tags are on a relation osmium builds no shape from
 * (type=building), by country and the id of the outline that is exported
 * (#738): the tags that outline is read with.
 */
export const OUTLINE_SIGHTS: Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>
> = {
  it: {
    w1287188470: {
      name: "Ponte di Rialto",
      "name:en": "Rialto Bridge",
      tourism: "attraction",
      wikidata: "Q52505",
    },
  },
};

/**
 * Wikidata entries read instead of the one a place has in OSM, by country and
 * OSM id, where OSM names a little covered double of a famous entry (#738):
 * 龐貝's has 2 Wikipedia editions, too few for a name, and the city's 122.
 * 皮拉圖斯山 and 徐尼格觀景台 are read from a station, which names the station
 * or its railway (#745).
 */
export const WIKIDATA_CORRECTIONS: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  it: { w26707240: "Q43332" },
  cz: {
    r4104361: "Q43588968", // 協和廣場 has no entry in OSM (#737)
    w7649971: "Q732697", // 布拉格國家劇院: OSM names the building's own entry
    w25456828: "Q96482839", // 國立技術博物館: OSM names a barely covered double
  },
  ch: { n11184000039: "Q15265", n6037884622: "Q661856" },
};

/** Countries whose known buildings are imported as landmarks (ADR-0043). */
export const LANDMARK_COUNTRIES: readonly string[] = [
  "kr",
  "jp",
  "hk",
  "mo",
  "tw",
  "cz",
  "ch",
];
/** Building values never worth a visit, left out of landmarks. */
export const NOT_LANDMARK_BUILDINGS: ReadonlySet<string> = new Set([
  "school",
  "university",
  "college",
  "kindergarten",
  "hospital",
  "clinic",
  "apartments",
  "residential",
  "house",
  "detached",
  "dormitory",
  "fire_station",
  "police",
]);
/**
 * Services a building houses that are never worth a visit, whatever its
 * Wikidata entry: 2026-12-25's Korean candidates had some 200 police
 * stations, 170 post offices and 120 fire stations among 1,400. A building
 * with any office tag (district offices, embassies) or railway tag (signal
 * boxes) is left out too.
 */
export const NOT_LANDMARK_AMENITIES: ReadonlySet<string> = new Set([
  "police",
  "post_office",
  "post_depot",
  "fire_station",
  "school",
  "kindergarten",
  "college",
  "university",
  "hospital",
  "clinic",
  "bus_station",
  "townhall",
  "courthouse",
  "bank",
  "studio",
]);

/**
 * The osmium tags-filter passes, one after the other, that leave the
 * buildings with a Wikidata entry: one pass would OR the two and keep every
 * building in the country.
 */
export const LANDMARK_FILTER_PASSES = ["nwr/wikidata", "nwr/building"];

/** Settlements a trip's city name is looked up in. */
export const CITY_PLACE_VALUES = ["city", "town", "village"] as const;

/**
 * Tags kept besides names and kind: what ranking, details cards and
 * deduplication read. Everything else stays in the extract.
 */
const KEPT_TAGS = new Set([
  "wikidata",
  "cuisine",
  "opening_hours",
  "website",
  "contact:website",
  "religion",
  "brand",
  "brand:wikidata",
  "diet:vegan",
  "diet:vegetarian",
  "diet:halal",
  "addr:full",
  "addr:city",
  "addr:suburb",
  "addr:quarter",
  "addr:neighbourhood",
  "addr:street",
  "addr:housenumber",
]);

export type Position = [number, number];
type Geometry =
  | { type: "Point"; coordinates: Position }
  | { type: "LineString"; coordinates: Position[] }
  | { type: "MultiLineString"; coordinates: Position[][] }
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] };

/** One line of `osmium export -f geojsonseq --attributes type,id`. */
export interface ExportedFeature {
  type: "Feature";
  geometry: Geometry | null;
  properties: Record<string, string | number>;
}

export interface ImportedPlace {
  id: string;
  lat: number;
  lng: number;
  names: Record<string, string>;
  kind: Record<string, string>;
  tags: Record<string, string>;
  categories: PlaceCategory[];
}

export interface ImportedCity {
  id: string;
  place: string;
  lat: number;
  lng: number;
  names: Record<string, string>;
  population: string | null;
}

/** The osmium tags-filter expressions for what this module reads of `country`. */
export function osmiumFilterExpressions(country = ""): string[] {
  const byKey = new Map<string, Set<string>>();
  for (const tags of Object.values(CATEGORY_TAGS)) {
    for (const [key, values] of Object.entries(tags)) {
      const set = byKey.get(key) ?? new Set<string>();
      for (const v of values as readonly string[]) set.add(v);
      byKey.set(key, set);
    }
  }
  const place = byKey.get("place") ?? new Set<string>();
  for (const v of CITY_PLACE_VALUES) place.add(v);
  byKey.set("place", place);
  const levels = new Set(Object.values(BOUNDARY_DISTRICT_LEVELS).flat());
  return [
    ...[...byKey].map(([key, values]) => `nwr/${key}=${[...values].join(",")}`),
    // Only relations: a boundary's ways carry admin_level too.
    ...(levels.size ? [`r/admin_level=${[...levels].join(",")}`] : []),
    ...(RELIGIOUS_LAND_COUNTRIES.includes(country)
      ? ["nwr/landuse=religious"]
      : []),
    ...(HAWKER_CENTRE_COUNTRIES.includes(country)
      ? [`nwr/amenity=${FOOD_COURT_AMENITY}`]
      : []),
    ...(TOURISM_LIST_COUNTRIES.includes(country) ? ["nwr/tourism=*;*"] : []),
    ...(ARCHAEOLOGICAL_SITE_COUNTRIES.includes(country)
      ? [`nwr/historic=${ARCHAEOLOGICAL_SITE}`]
      : []),
    ...extraFilterExpressions(country),
  ];
}

export function categoriesOf(kind: Record<string, string>): PlaceCategory[] {
  return (Object.keys(CATEGORY_TAGS) as PlaceCategory[]).filter((category) =>
    Object.entries(CATEGORY_TAGS[category]).some(([key, values]) =>
      (values as readonly string[]).includes(kind[key]),
    ),
  );
}

/** `kind` with a list of tourism values cut to the first one we know. */
function withOneTourism(kind: Record<string, string>): Record<string, string> {
  const values = kind.tourism?.split(";").map((v) => v.trim()) ?? [];
  if (values.length < 2) return kind;
  const known = values.find((v) => categoriesOf({ tourism: v }).length > 0);
  return known ? { ...kind, tourism: known } : kind;
}

/** `kind` with a sight's tag added for a mall of SIGHT_MALLS. */
function withMallSight(
  kind: Record<string, string>,
  country: string,
  name: string,
): Record<string, string> {
  return kind.shop === "mall" &&
    !kind.tourism &&
    SIGHT_MALLS[country]?.includes(name)
    ? { ...kind, tourism: "attraction" }
    : kind;
}

/** Signed area and centroid of a closed ring, by the shoelace formula. */
function ringCentroid(ring: Position[]): { area: number; at: Position } {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    x += (x0 + x1) * cross;
    y += (y0 + y1) * cross;
  }
  area /= 2;
  if (area === 0) return { area: 0, at: vertexAverage(ring) };
  return { area, at: [x / (6 * area), y / (6 * area)] };
}

function vertexAverage(points: Position[]): Position {
  const n = points.length;
  return [
    points.reduce((s, p) => s + p[0], 0) / n,
    points.reduce((s, p) => s + p[1], 0) / n,
  ];
}

/**
 * One point for a place: the point itself, the centroid of an area's outer
 * ring (the largest part of a multipolygon: a park in several pieces is
 * shown at its main piece), or the middle vertex of a line.
 */
export function representativePoint(geometry: Geometry): Position | undefined {
  switch (geometry.type) {
    case "Point":
      return geometry.coordinates;
    case "LineString":
      return geometry.coordinates[Math.floor(geometry.coordinates.length / 2)];
    case "MultiLineString": {
      const longest = [...geometry.coordinates].sort(
        (a, b) => b.length - a.length,
      )[0];
      return longest?.[Math.floor(longest.length / 2)];
    }
    case "Polygon":
      return ringCentroid(geometry.coordinates[0]).at;
    case "MultiPolygon": {
      const parts = geometry.coordinates.map((p) => ringCentroid(p[0]));
      return parts.sort((a, b) => Math.abs(b.area) - Math.abs(a.area))[0]?.at;
    }
  }
}

const TYPE_PREFIX: Record<string, string> = {
  node: "n",
  way: "w",
  relation: "r",
};

function split(properties: ExportedFeature["properties"]) {
  const names: Record<string, string> = {};
  const kind: Record<string, string> = {};
  const tags: Record<string, string> = {};
  for (const [key, raw] of Object.entries(properties)) {
    if (key.startsWith("@")) continue;
    const value = String(raw);
    if (key === "name" || key.startsWith("name:")) names[key] = value;
    else if ((KIND_KEYS as readonly string[]).includes(key)) kind[key] = value;
    else if (KEPT_TAGS.has(key)) tags[key] = value;
  }
  return { names, kind, tags };
}

export type ImportedRow =
  { table: "place"; row: ImportedPlace } | { table: "city"; row: ImportedCity };

/** A boundary relation of a level `country` imports as a district. */
function isBoundaryDistrict(feature: ExportedFeature, country: string) {
  const { properties } = feature;
  return (
    properties["@type"] === "relation" &&
    properties.boundary === "administrative" &&
    (BOUNDARY_DISTRICT_LEVELS[country] ?? []).includes(
      String(properties.admin_level ?? ""),
    )
  );
}

/** A building `country` imports as a landmark, before its Wikidata check. */
function isLandmarkBuilding(feature: ExportedFeature, country: string) {
  const { properties } = feature;
  const building = String(properties.building ?? "");
  return (
    LANDMARK_COUNTRIES.includes(country) &&
    !!building &&
    !NOT_LANDMARK_BUILDINGS.has(building) &&
    !NOT_LANDMARK_AMENITIES.has(String(properties.amenity ?? "")) &&
    properties.office === undefined &&
    properties.railway === undefined &&
    !isClosedToVisitors(country, properties) &&
    !isRejectedExtraType(country, properties)
  );
}

/**
 * A row for an exported feature, or undefined for one this app can't use:
 * no name, no geometry, or only there because a way referenced it.
 * `country` is the extract's (lower case), for BOUNDARY_DISTRICT_LEVELS.
 */
export function featureToRow(
  feature: ExportedFeature,
  country = "",
): ImportedRow | undefined {
  const type = TYPE_PREFIX[String(feature.properties["@type"])];
  const osmId = feature.properties["@id"];
  if (!type || osmId === undefined || !feature.geometry) return undefined;
  const id = `${type}${osmId}`;
  const named = NAMED_SIGHTS[country]?.[id];
  const point =
    named?.atLineEnd && feature.geometry.type === "LineString"
      ? feature.geometry.coordinates.at(-1)
      : representativePoint(feature.geometry);
  if (!point || !point.every(Number.isFinite)) return undefined;
  const correctedItem = WIKIDATA_CORRECTIONS[country]?.[id];
  const {
    names,
    kind: own,
    tags,
  } = split({
    ...feature.properties,
    ...OUTLINE_SIGHTS[country]?.[id],
    ...(correctedItem ? { wikidata: correctedItem } : {}),
  });
  if (!names.name) return undefined;
  const raw = named ? { ...own, tourism: named.tourism } : own;
  const single = withMallSight(
    TOURISM_LIST_COUNTRIES.includes(country) ? withOneTourism(raw) : raw,
    country,
    names.name,
  );
  const hawker = isHawkerCentre(
    country,
    single.amenity,
    names.name,
    tags.wikidata,
  );
  const tagged = hawker ? { ...single, ...HAWKER_CENTRE_KIND } : single;
  const [lng, lat] = point;
  const place = String(feature.properties.place ?? "");
  if (!named && (CITY_PLACE_VALUES as readonly string[]).includes(place)) {
    const population = feature.properties.population;
    return {
      table: "city",
      row: {
        id,
        place,
        lat,
        lng,
        names,
        population: population === undefined ? null : String(population),
      },
    };
  }
  // A boundary is a district, a building a landmark and religious land a
  // place of worship only when nothing else says what it is.
  const extra = extraTypesOf(country, feature.properties);
  const basic = hawker || categoriesOf(tagged).length > 0;
  const untyped = !basic && extra.categories.length === 0;
  const boundary = untyped && isBoundaryDistrict(feature, country);
  const religiousLand =
    untyped &&
    !boundary &&
    RELIGIOUS_LAND_COUNTRIES.includes(country) &&
    feature.properties.landuse === "religious" &&
    !!tags.wikidata;
  const archaeologicalSite =
    untyped &&
    !boundary &&
    !religiousLand &&
    ARCHAEOLOGICAL_SITE_COUNTRIES.includes(country) &&
    tagged.historic === ARCHAEOLOGICAL_SITE &&
    !!tags.wikidata;
  const landmark =
    untyped &&
    !archaeologicalSite &&
    !boundary &&
    !religiousLand &&
    isLandmarkBuilding(feature, country);
  const kind = boundary
    ? { ...tagged, ...BOUNDARY_DISTRICT_KIND }
    : landmark
      ? { ...tagged, building: String(feature.properties.building) }
      : religiousLand
        ? { ...tagged, ...RELIGIOUS_LAND_KIND }
        : basic
          ? // Unchanged: the night check reads which keys a kind has.
            tagged
          : { ...tagged, ...extra.kind };
  const found: PlaceCategory[] = boundary
    ? ["districts"]
    : landmark
      ? ["landmarks"]
      : archaeologicalSite
        ? ["sights"]
        : hawker
          ? ["restaurants", ...categoriesOf(kind)]
          : [...categoriesOf(kind), ...extra.categories];
  // Japan alone has some 200,000 named quarters; without a Wikidata entry
  // none is known enough to visit. The same holds for buildings.
  const categories = found.filter(
    (c) => (c !== "districts" && c !== "landmarks") || !!tags.wikidata,
  );
  if (categories.length === 0) return undefined;
  return {
    table: "place",
    row: { id, lat, lng, names, kind, tags, categories },
  };
}
