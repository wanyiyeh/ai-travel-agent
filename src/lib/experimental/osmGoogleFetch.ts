// PLAN-009 (#456): answers the rule engine's Google requests from imported
// OpenStreetMap places, in Google's response shapes, so the quality gate runs
// the real generation flow with no production change. The gate script swaps
// the global fetch for createOsmGoogleFetch; nothing on the production path
// imports this module (a test checks).
//
// A Google request this module doesn't know is an error, never passed on:
// passing it on would bill, and would mix Google places into the OSM trip.

import { normalizeName } from "@/lib/experimental/placeSourceEval";
import { haversineKm } from "@/lib/geo";
import { estimateTransit } from "@/lib/transitEstimate";

/** An imported place: the tags that say what it is, and the ones describing it. */
export interface OsmPlace {
  id: string;
  lat: number;
  lng: number;
  names: Record<string, string>;
  /** tourism, leisure, amenity, shop, railway, historic. */
  kind: Record<string, string>;
  tags: Record<string, string>;
}

export interface OsmCity {
  id: string;
  place: string;
  lat: number;
  lng: number;
  names: Record<string, string>;
  population?: string | null;
}

export interface OsmData {
  places: OsmPlace[];
  cities: OsmCity[];
}

const CUISINE_TO_GOOGLE: Record<string, string> = {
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

const RELIGION_TO_GOOGLE: Record<string, string> = {
  shinto: "shinto_shrine",
  buddhist: "buddhist_temple",
  christian: "church",
  muslim: "mosque",
  hindu: "hindu_temple",
  jewish: "synagogue",
};

const TOURISM_TO_GOOGLE: Record<string, readonly string[]> = {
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
 * The Google types a place would carry, main type first: the engine reads
 * types[0] as the primary type. Places OSM has no "attraction" tag for
 * (temples, parks, markets, malls) count as a tourist_attraction only with a
 * Wikidata entry; every neighbourhood shrine would otherwise be a sight.
 */
export function googleTypesOf(place: OsmPlace): string[] {
  const { kind, tags } = place;
  const out: string[] = [];
  const notable = !!tags.wikidata;

  if (kind.amenity === "restaurant" || kind.amenity === "fast_food") {
    for (const c of listOf(tags.cuisine)) {
      if (CUISINE_TO_GOOGLE[c]) out.push(CUISINE_TO_GOOGLE[c]);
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
    const specific = RELIGION_TO_GOOGLE[tags.religion ?? ""];
    if (specific) out.push(specific);
    out.push("place_of_worship");
    if (notable) out.push("tourist_attraction");
  }
  out.push(...(TOURISM_TO_GOOGLE[kind.tourism ?? ""] ?? []));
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

const DISPLAY_NAME_KEYS = [
  "name:zh-Hant",
  "name:zh-TW",
  "name:zh-HK",
  "name:zh",
  "name",
];

export function displayNameOf(place: Pick<OsmPlace, "names">): string {
  for (const key of DISPLAY_NAME_KEYS)
    if (place.names[key]) return place.names[key];
  return "";
}

const addressOf = ({ tags }: OsmPlace) =>
  tags["addr:full"] ??
  [
    "addr:city",
    "addr:suburb",
    "addr:quarter",
    "addr:neighbourhood",
    "addr:street",
    "addr:housenumber",
  ]
    .map((k) => tags[k])
    .filter(Boolean)
    .join(" ");

/**
 * Best first, for a search around `center`. Google answers by popularity and
 * the engine trusts that order (popularityScore), so this ranking decides
 * what the trip contains.
 */
export type Ranker = (places: OsmPlace[], center: LatLng) => OsmPlace[];

/**
 * A score for the engine's "rating × preference × distance", or undefined to
 * let it score by position. Position only spreads 3.5–5, so a famous sight
 * across town lost to an unknown one next door.
 */
export type RatingOf = (place: OsmPlace) => number | undefined;

type LatLng = { lat: number; lng: number };

const DESCRIBING_TAGS = [
  "opening_hours",
  "website",
  "cuisine",
  "stars",
  "heritage",
];

/** Baseline until #457: a Wikidata entry, then how well described, then distance. */
export const rankByDetail: Ranker = (places, center) => {
  const score = (p: OsmPlace) =>
    (p.tags.wikidata ? 1000 : 0) +
    10 *
      (DESCRIBING_TAGS.filter((k) => p.tags[k]).length +
        Object.keys(p.names).length) -
    haversineKm(center.lat, center.lng, p.lat, p.lng);
  return places
    .map((p) => ({ p, s: score(p) }))
    .sort((a, b) => b.s - a.s || a.p.id.localeCompare(b.p.id))
    .map(({ p }) => p);
};

// Character variants that keep one sight's Japanese, Korean and Taiwanese
// spellings apart: 淺草寺 / 浅草寺.
const VARIANTS: Record<string, string> = {
  浅: "淺",
  区: "區",
  国: "國",
  宝: "寶",
  広: "廣",
  駅: "站",
  桜: "櫻",
  黒: "黑",
  沢: "澤",
  渋: "澀",
  横: "橫",
  浜: "濱",
  斉: "齊",
  滝: "瀧",
  鉄: "鐵",
  蔵: "藏",
  竜: "龍",
  円: "圓",
  巌: "巖",
  増: "增",
  亀: "龜",
  楽: "樂",
  気: "氣",
  芸: "藝",
  会: "會",
};
export const foldName = (name: string) =>
  [...normalizeName(name)].map((c) => VARIANTS[c] ?? c).join("");

/** Keyword searches the engine sends that aren't a place's name. */
const KEYWORD_SEARCHES: Record<string, (types: string[]) => boolean> = {
  "specialty coffee": (t) => t.includes("coffee_shop") || t[0] === "cafe",
  "luxury hotel": (t) => t.includes("hotel"),
  restaurant: (t) => t.includes("restaurant"),
};

/** A name shorter than this only matches exactly: 「港」 is in hundreds of names. */
const CONTAINS_MIN_LENGTH = 3;
/** Text Search is asked with a 50 km bias at most; a same-named place beyond that is another one. */
const NAME_SEARCH_MAX_KM = 60;
const CITY_PLACE_RANK: Record<string, number> = { city: 2, town: 1 };

export function findCity(
  cities: OsmCity[],
  query: string,
): OsmCity | undefined {
  // 「京都市」 is found by 「京都」 and the other way round.
  const bare = (s: string) => foldName(s).replace(/(特別市|廣域市|市)$/u, "");
  const wanted = bare(query);
  if (!wanted) return undefined;
  return cities
    .filter((c) => Object.values(c.names).some((n) => bare(n) === wanted))
    .sort(
      (a, b) =>
        (CITY_PLACE_RANK[b.place] ?? 0) - (CITY_PLACE_RANK[a.place] ?? 0) ||
        Number(b.population ?? 0) - Number(a.population ?? 0),
    )[0];
}

/**
 * Places a query names, best match first. The engine appends a district or a
 * city to the name, so every run of words is tried, longest first, except a
 * run that is only a city's name.
 */
export function findByName(
  data: OsmData,
  query: string,
  center: LatLng,
  rank: Ranker = rankByDetail,
): OsmPlace[] {
  const words = query.trim().split(/\s+/);
  const runs: string[] = [];
  for (let len = words.length; len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const run = words.slice(i, i + len).join(" ");
      if (words.length > 1 && findCity(data.cities, run)) continue;
      runs.push(foldName(run));
    }
  }
  const near = data.places
    .filter(
      (p) =>
        haversineKm(center.lat, center.lng, p.lat, p.lng) <= NAME_SEARCH_MAX_KM,
    )
    .map((p) => ({ p, names: Object.values(p.names).map(foldName) }));
  for (const run of runs) {
    if (!run) continue;
    const exact = near.filter(({ names }) => names.includes(run));
    if (exact.length)
      return rank(
        exact.map(({ p }) => p),
        center,
      );
    if (run.length < CONTAINS_MIN_LENGTH) continue;
    const partial = near.filter(({ names }) =>
      names.some((n) => n.includes(run)),
    );
    if (partial.length)
      return rank(
        partial.map(({ p }) => p),
        center,
      );
  }
  return [];
}

// Speeds for legs OSM data alone can't route; transit uses the app's own
// estimate (transitEstimate.ts).
const ROAD_DETOUR_FACTOR = 1.3;
const SPEED_KMH: Record<string, number> = { WALK: 4.5, BICYCLE: 12, DRIVE: 25 };

type Circle = {
  center?: { latitude: number; longitude: number };
  radius?: number;
};
type Waypoint = {
  waypoint?: {
    location?: { latLng?: { latitude: number; longitude: number } };
  };
};

const pointOf = (w: Waypoint | undefined): LatLng | undefined => {
  const at = w?.waypoint?.location?.latLng;
  return at && { lat: at.latitude, lng: at.longitude };
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const isGoogleHost = (hostname: string) =>
  ["googleapis.com", "google.com"].some(
    (d) => hostname === d || hostname.endsWith(`.${d}`),
  );

export class UnhandledGoogleRequestError extends Error {}

export interface OsmGoogleFetch {
  fetch: typeof fetch;
  /** Requests refused. The engine swallows fetch errors, so the caller must check. */
  unhandled: string[];
  /** Text searches that found nothing. */
  misses: string[];
  /** How many Google requests were answered, by endpoint. */
  answered: Record<string, number>;
}

/** A fetch that answers Google from `data` and leaves other hosts to `passThrough`. */
export function createOsmGoogleFetch(
  data: OsmData,
  passThrough: typeof fetch,
  rank: Ranker = rankByDetail,
  ratingOf: RatingOf = () => undefined,
): OsmGoogleFetch {
  const unhandled: string[] = [];
  const misses: string[] = [];
  const answered: Record<string, number> = {};
  const byId = new Map(data.places.map((p) => [p.id, p]));
  const cityById = new Map(data.cities.map((c) => [c.id, c]));
  const typesOf = new Map(data.places.map((p) => [p.id, googleTypesOf(p)]));

  const placeBody = (p: OsmPlace) => ({
    id: p.id,
    displayName: { text: displayNameOf(p) },
    formattedAddress: addressOf(p),
    location: { latitude: p.lat, longitude: p.lng },
    types: typesOf.get(p.id) ?? [],
    ...(ratingOf(p) !== undefined ? { rating: ratingOf(p) } : {}),
    ...(p.tags.wheelchair === "yes"
      ? { accessibilityOptions: { wheelchairAccessibleEntrance: true } }
      : {}),
  });
  const cityBody = (c: OsmCity) => ({
    id: c.id,
    displayName: { text: displayNameOf(c) },
    formattedAddress: displayNameOf(c),
    location: { latitude: c.lat, longitude: c.lng },
    types: ["locality", "political"],
  });
  const refuse = (what: string): never => {
    unhandled.push(what);
    throw new UnhandledGoogleRequestError(
      `No OSM answer for a Google request: ${what}`,
    );
  };
  const within = (circle: Circle | undefined, what: string) => {
    const c = circle?.center;
    if (!c) return refuse(`${what} without a circle`);
    const center = { lat: c.latitude, lng: c.longitude };
    const km = (circle?.radius ?? 0) / 1000;
    return {
      center,
      places: data.places.filter(
        (p) => haversineKm(center.lat, center.lng, p.lat, p.lng) <= km,
      ),
    };
  };

  function nearby(body: {
    includedTypes?: string[];
    includedPrimaryTypes?: string[];
    maxResultCount?: number;
    rankPreference?: string;
    locationRestriction?: { circle?: Circle };
  }) {
    const { center, places } = within(
      body.locationRestriction?.circle,
      "searchNearby",
    );
    const { includedPrimaryTypes: primary, includedTypes: any } = body;
    if (!primary && !any) return refuse("searchNearby without types");
    const matched = places.filter((p) => {
      const types = typesOf.get(p.id) ?? [];
      return primary
        ? primary.includes(types[0])
        : types.some((t) => any!.includes(t));
    });
    const km = (p: OsmPlace) =>
      haversineKm(center.lat, center.lng, p.lat, p.lng);
    const ordered =
      body.rankPreference === "DISTANCE"
        ? [...matched].sort((a, b) => km(a) - km(b))
        : rank(matched, center);
    return {
      places: ordered.slice(0, body.maxResultCount ?? 20).map(placeBody),
    };
  }

  function text(body: {
    textQuery: string;
    maxResultCount?: number;
    pageSize?: number;
    includedType?: string;
    locationBias?: { circle?: Circle };
  }) {
    const limit = body.pageSize ?? body.maxResultCount ?? 20;
    const query = body.textQuery.trim();
    const miss = () => {
      misses.push(query);
      return { places: [] };
    };
    const circle = body.locationBias?.circle;
    // Without a circle the engine is looking for a city.
    if (body.includedType === "locality" || !circle?.center) {
      const city = findCity(data.cities, query);
      return city ? { places: [cityBody(city)] } : miss();
    }
    const keyword = KEYWORD_SEARCHES[query.toLowerCase()];
    const { center, places } = within(circle, "searchText");
    const found = keyword
      ? rank(
          places.filter((p) => keyword(typesOf.get(p.id) ?? [])),
          center,
        )
      : findByName(data, query, center, rank);
    const kept = body.includedType
      ? found.filter((p) => typesOf.get(p.id)?.includes(body.includedType!))
      : found;
    return kept.length
      ? { places: kept.slice(0, limit).map(placeBody) }
      : miss();
  }

  function route(body: {
    origins?: Waypoint[];
    destinations?: Waypoint[];
    travelMode?: string;
  }) {
    const from = pointOf(body.origins?.[0]);
    const to = pointOf(body.destinations?.[0]);
    const mode = body.travelMode ?? "DRIVE";
    if (!from || !to) return refuse("computeRouteMatrix without coordinates");
    if (mode !== "TRANSIT" && !SPEED_KMH[mode])
      return refuse(`computeRouteMatrix by ${mode}`);
    const km = haversineKm(from.lat, from.lng, to.lat, to.lng);
    const roadKm = km * ROAD_DETOUR_FACTOR;
    const leg =
      mode === "TRANSIT"
        ? estimateTransit(km)
        : {
            durationSeconds: Math.max(
              60,
              Math.round((roadKm / SPEED_KMH[mode]) * 3600),
            ),
            distanceMeters: Math.round(roadKm * 1000),
          };
    return [
      {
        originIndex: 0,
        destinationIndex: 0,
        distanceMeters: leg.distanceMeters,
        duration: `${leg.durationSeconds}s`,
        condition: "ROUTE_EXISTS",
      },
    ];
  }

  const osmFetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!isGoogleHost(url.hostname)) return passThrough(input, init);
    const count = (endpoint: string) => {
      answered[endpoint] = (answered[endpoint] ?? 0) + 1;
    };
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const path = url.pathname;
    if (url.hostname === "places.googleapis.com") {
      if (path === "/v1/places:searchNearby") {
        const res = nearby(body);
        count("searchNearby");
        return json(res);
      }
      if (path === "/v1/places:searchText") {
        const res = text(body);
        count("searchText");
        return json(res);
      }
      const id = /^\/v1\/places\/([^/:]+)$/.exec(path)?.[1];
      if (id) {
        const key = decodeURIComponent(id);
        const place = byId.get(key);
        const city = cityById.get(key);
        count("details");
        if (place) return json(placeBody(place));
        return city
          ? json(cityBody(city))
          : json({ error: { status: "NOT_FOUND" } }, 404);
      }
    }
    if (
      url.hostname === "routes.googleapis.com" &&
      path === "/distanceMatrix/v2:computeRouteMatrix"
    ) {
      const res = route(body);
      count("routes");
      return json(res);
    }
    return refuse(`${init?.method ?? "GET"} ${url.hostname}${path}`);
  };

  return { fetch: osmFetch as typeof fetch, unhandled, misses, answered };
}
