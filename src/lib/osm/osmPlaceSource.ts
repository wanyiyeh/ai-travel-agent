// PLAN-010 (#477, ADR-0022): PlaceSource over packaged OpenStreetMap place
// files (placeFile.ts), searched in memory: no network, no billing. Answers
// what the quality gate's osmGoogleFetch.ts (src/lib/experimental) answered, in our
// own types instead of Google's response shapes.
//
// OSM has no ratings or price levels, so a search's priceLevels and
// minRating are not applied and candidates carry no priceLevel; the gate
// passed the same way (#454). Sights carry their fame (ranking.ts) for the
// engine's scoring, kept apart from `rating`: it runs to 10 and isn't one
// (#482).

import { haversineKm } from "@/lib/geo";
import { isNearVolcano } from "@/lib/volcanoes";
import type {
  FoundStation,
  NearbyQuery,
  PlaceCandidate,
  PlaceDisplay,
  PlaceSource,
  ResolvedPlace,
  TextQuery,
} from "@/lib/placeSource";
import {
  OSM_PLACE_ID_PREFIX,
  isOsmPlaceId,
  toOsmPlaceId,
} from "@/lib/placeStorage";

import { mayPlanUnasked } from "./arrivalPoints";
import { COVERED_BY } from "./coveredSights";
import { type DescriptionLookup, noDescriptions } from "./descriptionStore";
import { isExtraOnly, needsWikidataToPlan, riskOf } from "./extraPlaceTypes";
import type { PlaceCategory } from "./importFeatures";
import { kindLineOf } from "./kindLine";
import { isHawkerCentreKind } from "./hawkerCentres";
import { isLocalFood, isNationalCuisine, mealTypesOf } from "./localFood";
import { withoutFalseLodging } from "./lodgingExclusions";
import { createNearbyLandmarks } from "./nearbyLandmarks";
import { isPlannedOnlyWhenAsked } from "./notPlannedUnasked";
import { OPENING_HOURS_OVERRIDES } from "./openingHoursOverrides";
import type { PackagedCity, PackagedPlace, PlaceFile } from "./placeFile";
import {
  displayNameOf,
  findByName,
  findCity,
  foldName,
  namesOf,
  NAME_SEARCH_MAX_KM,
} from "./placeSearch";
import { safeWebsite } from "./placeDetails";
import { categoryTypesOf, placeTypesOf } from "./placeTypes";
import { createOsmRanking, fameScore } from "./ranking";
import { isDomesticSearch, withDomesticTypes } from "./taiwanPlaceTypes";
import { isVegetarianOnly } from "./vegetarianOnly";

/** Grid cell size for the spatial index; about 11 km north to south. */
const CELL_DEGREES = 0.1;
/** Keyword searches cover at most this radius, as Google's bias circle does. */
const MAX_TEXT_RADIUS_M = 50_000;
const KM_PER_DEGREE_LAT = 111;
const CITY_TYPES = ["locality", "political"];
const STATION_TYPE = "train_station";

/** What is often named after a sight, and isn't one (TextQuery.sightsOnly). */
const NAMED_AFTER_SIGHTS: ReadonlySet<PlaceCategory> = new Set<PlaceCategory>([
  "stations",
  "lodging",
  "restaurants",
  "fastFood",
  "cafes",
  "bars",
]);
const mayBeSight = (p: Pick<PackagedPlace, "categories">) =>
  p.categories.some((c) => !NAMED_AFTER_SIGHTS.has(c));

/** Keyword searches the engine sends that aren't a place's name. */
const KEYWORD_SEARCHES: Record<string, (types: string[]) => boolean> = {
  "specialty coffee": (t) => t.includes("coffee_shop") || t[0] === "cafe",
  "luxury hotel": (t) => t.includes("hotel"),
  restaurant: (t) => t.includes("restaurant"),
};

type LatLng = { lat: number; lng: number };

const cellOf = (deg: number) => Math.floor(deg / CELL_DEGREES);
const cellKey = (row: number, col: number) => `${row}:${col}`;

function addressOf(p: PackagedPlace): string {
  const tags = p.tags ?? {};
  if (tags["addr:full"]) return tags["addr:full"];
  return [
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
}

/** The tags the details card shows (#479), only those the place has. */
function detailsOf(
  p: PackagedPlace,
): Pick<PlaceCandidate, "openingHours" | "website" | "cuisine"> {
  const tags = p.tags ?? {};
  const website = safeWebsite(tags.website ?? tags["contact:website"]);
  const openingHours =
    OPENING_HOURS_OVERRIDES[p.id]?.hours ?? tags.opening_hours;
  return {
    ...(openingHours ? { openingHours } : {}),
    ...(website ? { website } : {}),
    ...(tags.cuisine ? { cuisine: tags.cuisine } : {}),
  };
}

const elementIdOf = (placeId: string) =>
  isOsmPlaceId(placeId) ? placeId.slice(OSM_PLACE_ID_PREFIX.length) : undefined;

/**
 * Places and travel answers from the given country files, merged. Search
 * results carry their description when `describe` has one (ADR-0026).
 */
export function createOsmPlaceSource(
  files: readonly PlaceFile[],
  describe: DescriptionLookup = noDescriptions,
): PlaceSource {
  const places = files.flatMap((f) => f.places.map(withoutFalseLodging));
  const cities = files.flatMap((f) => f.cities);
  const countryOf = new Map(
    files.flatMap((f) => f.places.map((p) => [p.id, f.country] as const)),
  );
  const typesOf = new Map(
    places.map((p) => {
      const country = countryOf.get(p.id);
      return [
        p.id,
        withDomesticTypes(country, p, mealTypesOf(country, p, placeTypesOf(p))),
      ];
    }),
  );
  const placeById = new Map(places.map((p) => [p.id, p]));
  const cityById = new Map(cities.map((c) => [c.id, c]));
  const { rank, rankVegetarianLast, fameOf, chainOf } = createOsmRanking(
    places,
    // A hawker centre is the country's own food, and rarely tagged with any.
    (p) =>
      isHawkerCentreKind(p.kind) ||
      isLocalFood(countryOf.get(p.id), p.tags?.cuisine),
    (p) => isVegetarianOnly(countryOf.get(p.id), p),
  );
  const landmarksOutOf = createNearbyLandmarks(files);

  const grid = new Map<string, PackagedPlace[]>();
  for (const p of places) {
    const key = cellKey(cellOf(p.lat), cellOf(p.lng));
    const cell = grid.get(key);
    if (cell) cell.push(p);
    else grid.set(key, [p]);
  }

  /** Places within `radiusM` of `center`, from the grid cells the circle touches. */
  function within(center: LatLng, radiusM: number): PackagedPlace[] {
    const km = radiusM / 1000;
    const dLat = km / KM_PER_DEGREE_LAT;
    const dLng =
      km /
      (KM_PER_DEGREE_LAT *
        Math.max(0.01, Math.cos((center.lat * Math.PI) / 180)));
    const out: PackagedPlace[] = [];
    for (
      let row = cellOf(center.lat - dLat);
      row <= cellOf(center.lat + dLat);
      row++
    ) {
      for (
        let col = cellOf(center.lng - dLng);
        col <= cellOf(center.lng + dLng);
        col++
      ) {
        for (const p of grid.get(cellKey(row, col)) ?? []) {
          if (haversineKm(center.lat, center.lng, p.lat, p.lng) <= km)
            out.push(p);
        }
      }
    }
    return out;
  }

  const types = (p: PackagedPlace) => typesOf.get(p.id) ?? [];
  const nationalCuisine = (p: PackagedPlace) =>
    isNationalCuisine(countryOf.get(p.id), types(p))
      ? { nationalCuisine: true as const }
      : {};

  /** Candidates for these places, with the descriptions written for them. */
  async function toCandidates(
    found: readonly PackagedPlace[],
  ): Promise<PlaceCandidate[]> {
    const descriptions = await describe(found);
    return found.map((p) => toCandidate(p, descriptions.get(p.id)));
  }

  function toCandidate(
    p: PackagedPlace,
    placeDescription?: string,
  ): PlaceCandidate {
    const fame = fameOf(p);
    const inside = [...(p.partOf ?? []), ...(COVERED_BY[p.id] ?? [])];
    // A meal or lodging nobody wrote about still says what it is (ADR-0028).
    const description = placeDescription ?? kindLineOf(p);
    return {
      name: displayNameOf(p),
      ...(p.zh ? { originalName: p.name } : {}),
      placeId: toOsmPlaceId(p.id),
      lat: p.lat,
      lng: p.lng,
      address: addressOf(p),
      types: types(p),
      ...nationalCuisine(p),
      ...(fame !== undefined ? { fame } : {}),
      ...(inside.length > 0
        ? { containingPlaceIds: inside.map(toOsmPlaceId) }
        : {}),
      ...detailsOf(p),
      ...(description ? { placeDescription: description } : {}),
    };
  }

  const cityResolved = (c: PackagedCity): ResolvedPlace => ({
    placeId: toOsmPlaceId(c.id),
    lat: c.lat,
    lng: c.lng,
    types: CITY_TYPES,
    address: displayNameOf(c),
  });
  const placeResolved = (p: PackagedPlace): ResolvedPlace => ({
    placeId: toOsmPlaceId(p.id),
    lat: p.lat,
    lng: p.lng,
    types: types(p),
    ...nationalCuisine(p),
    address: addressOf(p) || null,
  });

  return {
    name: "osm",

    async nearby(q: NearbyQuery) {
      // Only a search that asks for the extra types gets them, so the rest
      // of a trip is the same with and without them in the file.
      // A sight is found by its category only for an activity the traveler
      // ticked, and like any beach only with a Wikidata entry (ADR-0073).
      const inCircle = within(q.coords, q.radiusM).filter(
        (p) => !isPlannedOnlyWhenAsked(p),
      );
      const byCategory = new Map<string, string[]>();
      if (q.activities)
        for (const p of inCircle) {
          if (needsWikidataToPlan(p.categories) && !p.tags?.wikidata) continue;
          const also = categoryTypesOf(p).filter((t) => q.types.includes(t));
          if (also.length > 0) byCategory.set(toOsmPlaceId(p.id), also);
        }
      const matched = inCircle.filter(
        (p) =>
          byCategory.has(toOsmPlaceId(p.id)) ||
          ((!isExtraOnly(p) || (q.extraTypes === true && mayPlanUnasked(p))) &&
            (q.match === "primary"
              ? q.types.includes(types(p)[0])
              : types(p).some((t) => q.types.includes(t)))),
      );
      const order = q.vegetarianLast ? rankVegetarianLast : rank;
      const ordered = order(matched, q.coords);
      // Most of these are equally unknown, and `rank` puts one with an English
      // name first: 新竹's dinner went 11 km out, past a night market in town.
      if (isDomesticSearch(q.types)) {
        const km = (p: PackagedPlace) =>
          haversineKm(q.coords.lat, q.coords.lng, p.lat, p.lng);
        ordered.sort((a, b) => fameScore(b) - fameScore(a) || km(a) - km(b));
      }
      const found = await toCandidates(ordered.slice(0, q.maxCount));
      // With those types on it, so a beach still waits for warm weather.
      return found.map((c) => {
        const also = byCategory.get(c.placeId);
        return also
          ? { ...c, types: [...new Set([...(c.types ?? []), ...also])] }
          : c;
      });
    },

    async searchText(q: TextQuery) {
      const keyword = KEYWORD_SEARCHES[q.query.trim().toLowerCase()];
      const found = keyword
        ? rank(
            within(q.coords, Math.min(q.radiusM, MAX_TEXT_RADIUS_M)).filter(
              (p) => keyword(types(p)),
            ),
            q.coords,
          )
        : findByName(
            // Before matching, so the next best match is found instead: the
            // viewpoint on 藻岩山 rather than its peak (#686).
            within(q.coords, NAME_SEARCH_MAX_KM * 1000).filter(
              (p) =>
                (q.asked === true ||
                  (mayPlanUnasked(p) && !isPlannedOnlyWhenAsked(p))) &&
                (!q.sightsOnly || mayBeSight(p)),
            ),
            cities,
            q.query,
            q.coords,
            rank,
          );
      const kept = q.type
        ? found.filter((p) => types(p).includes(q.type!))
        : found;
      return toCandidates(kept);
    },

    async placesNamed(names) {
      // One pass over the country for all of them: folding every name is slow.
      const found = new Map<string, PackagedPlace[]>(
        names.map((n) => [foldName(n), []]),
      );
      found.delete("");
      if (found.size > 0)
        for (const p of places)
          for (const folded of new Set(namesOf(p).map(foldName)))
            found.get(folded)?.push(p);
      const byName = new Map<string, PlaceCandidate[]>();
      for (const name of names) {
        const matched = found.get(foldName(name)) ?? [];
        if (matched.length > 0)
          byName.set(name, await toCandidates(rank(matched, matched[0])));
      }
      return byName;
    },

    async nearestStation(coords, radiusM): Promise<FoundStation | null> {
      const km = (p: PackagedPlace) =>
        haversineKm(coords.lat, coords.lng, p.lat, p.lng);
      const station = within(coords, radiusM)
        .filter((p) => types(p).includes(STATION_TYPE))
        .sort((a, b) => km(a) - km(b))[0];
      return station
        ? { name: displayNameOf(station), lat: station.lat, lng: station.lng }
        : null;
    },

    async resolve(query, bias, type) {
      // Without a bias the engine is looking for a city (getCityCenter).
      if (type === "locality" || !bias) {
        const city = findCity(cities, query);
        return city ? cityResolved(city) : null;
      }
      const found = findByName(
        within(bias, NAME_SEARCH_MAX_KM * 1000),
        cities,
        query,
        bias,
        rank,
      );
      const match = type
        ? found.find((p) => types(p).includes(type))
        : found[0];
      return match ? placeResolved(match) : null;
    },

    async lookup(placeId) {
      const id = elementIdOf(placeId);
      if (!id) return null;
      const place = placeById.get(id);
      if (place) return placeResolved(place);
      const city = cityById.get(id);
      return city ? cityResolved(city) : null;
    },

    async display(placeId): Promise<PlaceDisplay | null> {
      const id = elementIdOf(placeId);
      const p = id ? (placeById.get(id) ?? cityById.get(id)) : undefined;
      if (!p) return null;
      const address = "categories" in p ? addressOf(p) : "";
      return {
        name: displayNameOf(p),
        address: address || null,
        lat: p.lat,
        lng: p.lng,
      };
    },

    chainOf(placeId) {
      const place = placeById.get(elementIdOf(placeId) ?? "");
      return place && chainOf(place);
    },

    accessOf(placeId) {
      const place = placeById.get(elementIdOf(placeId) ?? "");
      if (!place) return undefined;
      const risk = isExtraOnly(place) ? riskOf(place.categories) : undefined;
      return {
        ...(place.closedMonths ? { closedMonths: place.closedMonths } : {}),
        ...(risk === "high" || risk === "reference"
          ? { highRisk: true as const }
          : {}),
        ...(isNearVolcano(place) ? { nearVolcano: true as const } : {}),
      };
    },

    categoryTypesOf(placeId) {
      const place = placeById.get(elementIdOf(placeId) ?? "");
      return place ? categoryTypesOf(place) : [];
    },

    async landmarksOutOf(center) {
      return toCandidates(landmarksOutOf(center));
    },
  };
}
