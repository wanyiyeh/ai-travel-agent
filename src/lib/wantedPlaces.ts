import { haversineKm } from "@/lib/geo";
import { isMealOrStay } from "@/lib/itineraryCityGen";
import { findByNameNear, keptPlaceOf } from "@/lib/placeByName";
import type { PlaceCandidate, PlaceSource } from "@/lib/placeSource";
import { getCityCenter } from "@/lib/placesTextSearch";
import type { MustSeePlace } from "@/lib/restructureItinerary";
import type { WantedLeftReason } from "@/lib/scheduler/assignWantedPlaces";

// PLAN-017 (ADR-0056): the places a traveler named on the form, matched in
// the trip's OpenStreetMap place file once the route is known. Unlike the
// chat's must-see places, one that isn't found doesn't stop the others: it
// comes back with the reason, for the trip page to list.

/**
 * How far from a city on the route a wanted place may be: as far out as the
 * product's own day trips to a top sight go (ADR-0055).
 */
export const WANTED_PLACE_MAX_KM = 40;

export type WantedPlaceMissReason =
  /** Nothing goes by the name. */
  | "not_found"
  /** A restaurant or somewhere to stay. */
  | "not_a_sight"
  /** It exists, but not near any city on the route. */
  | "off_route";

export type WantedPlaceMatches = {
  /** In the order the traveler gave them, each place once. */
  found: {
    /** The name as the traveler typed it. */
    name: string;
    place: PlaceCandidate;
    /** The route's city it's nearest to, and how far from its center. */
    cityName: string;
    km: number;
  }[];
  missed: {
    name: string;
    reason: WantedPlaceMissReason;
    /**
     * What the name turned out to be, when that isn't what was typed: a shop
     * labeled 「宮崎駿」 is too far away, and the reason alone doesn't say so.
     */
    matched?: string;
  }[];
};

/** What came of the wanted places, for unplacedWanted to check the finished trip by. */
export type WantedOutcome = {
  matches: WantedPlaceMatches;
  /** Why a matched place found no day, by place ID. */
  left: ReadonlyMap<string, WantedLeftReason>;
};

/** A wanted place that isn't on the trip (還沒排進去), kept in the trip's config. */
export type UnplacedWanted = {
  /** The name as the traveler typed it. */
  name: string;
  reason: WantedPlaceMissReason | WantedLeftReason;
  /** See WantedPlaceMatches: what an unusable match really is. */
  matched?: string;
  /** The place, when one was found: it can still be added to a day. */
  place?: MustSeePlace;
};

/**
 * The wanted places the finished days don't have, whatever took them out, so
 * every name is either on the trip or here with a reason (ADR-0056).
 */
export function unplacedWanted(
  { matches, left }: WantedOutcome,
  days: readonly Record<string, unknown>[],
): UnplacedWanted[] {
  const planned = new Set(
    days.flatMap((d) =>
      Array.isArray(d.stops)
        ? d.stops.map((s: Record<string, unknown>) => s.placeId)
        : [],
    ),
  );
  return [
    ...matches.found
      .filter(({ place }) => !planned.has(place.placeId))
      .map(({ name, place }) => ({
        name,
        reason: left.get(place.placeId) ?? ("no_room" as const),
        place: keptPlaceOf(place),
      })),
    ...matches.missed,
  ];
}

/** The best known of the places a name found, by a name that isn't the typed one. */
function matchedOf(
  typed: string,
  places: readonly PlaceCandidate[],
): { matched?: string } {
  const [best] = [...places].sort((a, b) => (b.fame ?? 0) - (a.fame ?? 0));
  const matched = [best?.name, best?.originalName].find(
    (n) => n && n !== typed,
  );
  return matched ? { matched } : {};
}

type RouteCity = { name: string; center: { lat: number; lng: number } };

/**
 * What to look a typed name up as: in one piece, as searching word by word
 * would take any bridge for 「Golden Bridge」, then without the words that only
 * name a city (「京都 清水寺」).
 */
async function queriesFor(name: string, place: PlaceSource): Promise<string[]> {
  const words = name.trim().split(/\s+/);
  const isCity = await Promise.all(
    words.map((word) =>
      words.length > 1 ? place.resolve(word, null, "locality") : null,
    ),
  );
  const whole = words.join("");
  const withoutCity = words.filter((_, i) => !isCity[i]).join("");
  return [...new Set([whole, withoutCity])].filter(Boolean);
}

/**
 * Finds each name near the route's cities. A sight that goes by exactly the
 * name, with or without a route city's before it (「迪士尼樂園」 is
 * 東京迪士尼樂園, not a hall in it that goes by the short name), comes before
 * one whose name only contains it; among several (two cities each with a
 * 清水寺) the best known, then the nearest to its city.
 */
export async function matchWantedPlaces(
  names: readonly string[],
  cityNames: readonly string[],
  place: PlaceSource,
): Promise<WantedPlaceMatches> {
  const matches: WantedPlaceMatches = { found: [], missed: [] };
  const typed = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  if (typed.length === 0) return matches;

  const cities: RouteCity[] = [];
  for (const name of new Set(cityNames)) {
    const center = await getCityCenter(name, place);
    if (center) cities.push({ name, center });
  }
  const nearestCity = (p: PlaceCandidate) =>
    cities
      .map(({ name, center }) => ({
        cityName: name,
        km: haversineKm(center.lat, center.lng, p.lat, p.lng),
      }))
      .filter(({ km }) => km <= WANTED_PLACE_MAX_KM)
      .sort((a, b) => a.km - b.km)[0];
  const bestSight = (places: readonly PlaceCandidate[]) =>
    places
      .filter((p) => !isMealOrStay(p))
      .flatMap((p) => {
        const city = nearestCity(p);
        return city ? [{ place: p, ...city }] : [];
      })
      .sort(
        (a, b) => (b.place.fame ?? 0) - (a.place.fame ?? 0) || a.km - b.km,
      )[0];

  const queries = await Promise.all(typed.map((n) => queriesFor(n, place)));
  const withCity = (query: string) => cities.map((c) => c.name + query);
  const named =
    (await place.placesNamed?.([
      ...new Set(queries.flat().flatMap((q) => [q, ...withCity(q)])),
    ])) ?? new Map<string, PlaceCandidate[]>();

  const taken = new Set<string>();
  for (const [i, name] of typed.entries()) {
    const exact = queries[i].flatMap((q) => named.get(q) ?? []);
    // Not a station: 「晴空塔」 is the tower, not 東京晴空塔 the station by it.
    const exactWithCity = queries[i]
      .flatMap(withCity)
      .flatMap((q) => named.get(q) ?? [])
      .filter((p) => !p.types?.includes("train_station"));
    let best = bestSight([...exact, ...exactWithCity]);
    let reason: WantedPlaceMissReason | undefined;
    // The places the reason is about.
    let unusable: PlaceCandidate[] = [];
    const mealsNearby = exact.filter((p) => isMealOrStay(p) && nearestCity(p));
    if (!best && mealsNearby.length > 0) {
      reason = "not_a_sight";
      unusable = mealsNearby;
    }
    if (!best && !reason) {
      const partial: PlaceCandidate[] = [];
      for (const query of queries[i])
        for (const { center } of cities)
          partial.push(
            ...(await findByNameNear(
              place,
              query,
              center,
              WANTED_PLACE_MAX_KM,
            )),
          );
      best = bestSight(partial);
      if (!best) {
        const farSights = exact.filter((p) => !isMealOrStay(p));
        unusable =
          farSights.length > 0 ? farSights : exact.length > 0 ? exact : partial;
        reason =
          farSights.length > 0
            ? "off_route"
            : unusable.length > 0
              ? "not_a_sight"
              : "not_found";
      }
    }
    if (!best) {
      matches.missed.push({
        name,
        reason: reason ?? "not_found",
        ...matchedOf(name, unusable),
      });
    } else if (!taken.has(best.place.placeId)) {
      taken.add(best.place.placeId);
      matches.found.push({ name, ...best });
    }
  }
  return matches;
}
