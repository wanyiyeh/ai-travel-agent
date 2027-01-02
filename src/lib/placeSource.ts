// PLAN-010 (#475, ADR-0022, ADR-0023): where places and travel times come
// from, in our own terms. Google implements it today (googlePlaceSource.ts); OpenStreetMap
// will next. Nothing here is tied to one provider: no API key, no billing
// tier, no response format.
//
// Place types keep the names the app has always used (restaurant,
// tourist_attraction, ...). They match Google Places' type names, but they
// are our own vocabulary: the rule engine reads them, and an OSM source maps
// its tags onto the same names (ADR-0023).

import type { TravelMode } from "@/lib/travelMode";

export type PriceRange = { currency: string; start?: number; end?: number };

/** One place a search found, the same shape whichever source found it. */
export interface PlaceCandidate {
  name: string;
  /**
   * The local name, when `name` is a translation of it. Only OpenStreetMap
   * places have one; their names may be kept (ADR-0024).
   */
  originalName?: string;
  /**
   * What an OpenStreetMap place's details card shows, as the raw OSM tag
   * values (opening_hours, website, cuisine); kept with the place (#479).
   */
  openingHours?: string;
  website?: string;
  cuisine?: string;
  /** Only with detail "price" or "kids"; absent when the source has none. */
  rating?: number;
  /**
   * How well known an OpenStreetMap sight is, 2 to 10 (osm/ranking.ts
   * sightScore). The rule engine scores it in place of a rating; it isn't a
   * rating, so it's never shown, sent to a route or stored (#482).
   */
  fame?: number;
  /**
   * An OpenStreetMap place's description, written when the place files were
   * packaged (ADR-0026). osmFieldsOf copies it into the item's `description`.
   */
  placeDescription?: string;
  /** 0 (free) to 4 (very expensive); only with detail "price" or "kids". */
  priceLevel?: number | null;
  /**
   * Per-person price range in local currency ("$1-200"), only with detail
   * "price" or "kids". `end` unset means open-ended ("$2,000+").
   */
  priceRange?: PriceRange | null;
  placeId: string;
  lat: number;
  lng: number;
  address: string;
  photoName?: string | null;
  /**
   * Place types (our vocabulary, see above). The rule engine maps them to a
   * category for duration estimates (mapPlaceTypeToCategory).
   */
  types?: string[];
  /**
   * Its main type is only the cuisine of the country it is in
   * (vietnamese_restaurant in Vietnam), which says no more than "restaurant"
   * (#633). Only OpenStreetMap places carry it.
   */
  nationalCuisine?: true;
  /** Only with detail "kids"; absent when the source doesn't say. */
  goodForChildren?: boolean;
  menuForChildren?: boolean;
  /** A wheelchair-accessible entrance; absent when the source doesn't say. */
  accessibleEntrance?: boolean;
  /** Only with detail "pets"; absent when the source doesn't say. */
  allowsDogs?: boolean;
  /** IDs of the places this one lies within; absent when there are none. */
  containingPlaceIds?: string[];
}

/**
 * What a search needs to know about each place, beyond name, position and
 * types. More detail can cost more (Google bills by field), so callers ask
 * only for what they read: "price" for budget ranking, "kids" adds whether a
 * restaurant suits children, "pets" whether a stay takes dogs.
 */
export type PlaceDetail = "basic" | "price" | "kids" | "pets";

/**
 * How `types` match: "any" takes a place that has one of them anywhere,
 * "primary" only a place whose main type is one. A bar search by "any" came
 * back with 2 bars in 20; the rest were famous places that merely have a bar.
 */
export type TypeMatch = "any" | "primary";

export interface NearbyQuery {
  coords: { lat: number; lng: number };
  types: string[];
  radiusM: number;
  maxCount: number;
  detail: PlaceDetail;
  match: TypeMatch;
  /**
   * Rank restaurants that are vegetarian only lower (#646), for a traveler
   * who didn't ask for one. Only an OpenStreetMap source gets it.
   */
  vegetarianLast?: true;
  /**
   * Also places of the types imported beyond a city trip's basics, only those
   * a trip may use unasked (ADR-0065). Only an OpenStreetMap source gets it.
   */
  extraTypes?: true;
  /**
   * Also sights that are of these types by their category alone (白良濱, an
   * attraction and a beach), with the types on the result (#769): for the
   * activities the traveler ticked. Only an OpenStreetMap source gets it.
   */
  activities?: true;
}

/** What is known of getting to a place, which its position doesn't say. */
export interface PlaceAccess {
  /** Months (1-12) it is usually closed. */
  closedMonths?: readonly number[];
  /** Visitors may not get there: a waterfall, a lake, a mountain top. */
  highRisk?: true;
  /** By a volcano that is watched for eruptions. */
  nearVolcano?: true;
}

export interface TextQuery {
  query: string;
  /** Results are biased toward, not limited to, this circle. */
  coords: { lat: number; lng: number };
  radiusM: number;
  type?: string;
  detail: PlaceDetail;
  /** Only places at these price levels (0-4, as `priceLevel`). */
  priceLevels?: number[];
  minRating?: number;
  /**
   * The traveler gave the name: also places a trip may not use unasked
   * (ADR-0065). Only an OpenStreetMap source tells them apart.
   */
  asked?: true;
  /**
   * Only sights are matched, so the one a name means is found behind what is
   * named after it: 「Kew Gardens」 is exactly a station's name, and part of a
   * hotel's, before it is part of the gardens' own (#780).
   * Only an OpenStreetMap source applies it.
   */
  sightsOnly?: true;
}

/** Where a found place is: enough to pin it, not to show its name. */
export interface ResolvedPlace {
  placeId: string;
  lat: number;
  lng: number;
  types: string[];
  /** See PlaceCandidate. */
  nationalCuisine?: true;
  address: string | null;
}

// Thrown when the source itself fails (quota exhausted, 5xx, auth issues),
// as distinct from a legitimate "no such place" result, so callers that show
// the user a message can tell "try a different name" apart from "the search
// service is down right now".
export class PlacesApiError extends Error {
  constructor(public readonly status: number) {
    super(`Places API request failed with status ${status}`);
    this.name = "PlacesApiError";
  }
}

/** What a page shows for a place it has only the ID of. */
export type PlaceDisplay = {
  name: string;
  address: string | null;
  lat?: number;
  lng?: number;
};

export interface FoundStation {
  name: string;
  lat: number;
  lng: number;
}

/**
 * A source of places. Every method resolves to undefined for a failed call
 * and to an empty result for a confirmed one, so callers share and remember
 * only the latter (requestMemo.ts).
 */
export interface PlaceSource {
  /** Which source this is; part of every key results are shared under. */
  readonly name: "google" | "osm";
  /** Places of these types within the circle, most popular first. */
  nearby(query: NearbyQuery): Promise<PlaceCandidate[] | undefined>;
  /** Places matching free text, best match first. */
  searchText(query: TextQuery): Promise<PlaceCandidate[] | undefined>;
  /**
   * The places anywhere the source covers that go by exactly one of these
   * names, by the name asked for, the best known first; a name nothing goes
   * by is left out. Only a source that can tell for free has it (PLAN-017).
   */
  placesNamed?(
    names: readonly string[],
  ): Promise<Map<string, PlaceCandidate[]>>;
  /** The nearest rail station within the radius; null when there is none. */
  nearestStation(
    coords: { lat: number; lng: number },
    radiusM: number,
  ): Promise<FoundStation | null | undefined>;
  /**
   * The one place a query names, near `bias` if given and only of `type` if
   * given; null when there is none or it is too far from `bias`. Throws
   * PlacesApiError when the source fails, unlike the searches above.
   */
  resolve(
    query: string,
    bias?: { lat: number; lng: number } | null,
    type?: string,
  ): Promise<ResolvedPlace | null>;
  /** Where a place this source found before is; throws PlacesApiError on failure. */
  lookup(placeId: string): Promise<ResolvedPlace | null>;
  /** Name, address and position of a place this source found before; null when it can't say, never throws. */
  display(placeId: string): Promise<PlaceDisplay | null>;
  /**
   * The chain a restaurant or shop belongs to, the same for all its branches;
   * undefined for any other place. Only a source that can tell for free has it.
   */
  chainOf?(placeId: string): string | undefined;
  /**
   * What is known of getting to one of its places; undefined for a place it
   * doesn't have. Only an OpenStreetMap source has it (ADR-0065).
   */
  accessOf?(placeId: string): PlaceAccess | undefined;
  /**
   * The types one of its sights also is by its category, which `lookup` and
   * the searches leave out (NearbyQuery.activities). Only an OpenStreetMap
   * source has it.
   */
  categoryTypesOf?(placeId: string): readonly string[];
  /**
   * The top sights a short way out of a city, for a day trip, the best known
   * first (ADR-0055). Only a source with its own scores has it.
   */
  landmarksOutOf?(center: {
    lat: number;
    lng: number;
  }): Promise<PlaceCandidate[]>;
}

/** A point, or an address the source looks up itself. */
export type RouteEnd = { lat: number; lng: number } | string;

export interface RouteLeg {
  distanceMeters: number;
  durationSeconds: number;
}

/**
 * Travel time between two points (ADR-0022 keeps it apart from places).
 * Resolves to null when the source confirms there is no route, undefined
 * when it failed, so callers share only the former.
 */
export interface TravelTimeSource {
  readonly name: "google" | "estimate";
  route(
    origin: RouteEnd,
    destination: RouteEnd,
    mode: TravelMode,
  ): Promise<RouteLeg | null | undefined>;
}
