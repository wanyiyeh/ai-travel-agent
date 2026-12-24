import type { PlaceCandidate } from "@/lib/fetchCityRestaurants";
import { haversineKm } from "@/lib/geo";
import { isMealOrStay } from "@/lib/itineraryCityGen";
import { getCityCenter } from "@/lib/placesTextSearch";
import { isOsmPlaceId } from "@/lib/placeStorage";
import { tripSourcesInRequest } from "@/lib/requestSourceContext";
import type { MustSeePlace } from "@/lib/restructureItinerary";
import type { ProposedCity } from "@/lib/chat/restructureProposal";

// The places a traveler names for a new city in chat (ADR-0037), matched in
// the trip's own OpenStreetMap place file when the plan is made, so the
// preview shows what was found and confirming plans exactly that. Only an
// OSM trip has them: a Google place can't be kept on a card (ADR-0004) or
// shown to the model (ADR-0008).

/** A must-see place further than this from the new city's center is another city's. */
export const MUST_SEE_MAX_KM = 30;

/** How the model separates the names (「、」), and what else it may use. */
const MUST_SEE_SEPARATORS = /[、,，;；\n]/;

/** Where a Google trip's traveler can add the place instead. */
export const MUST_SEE_GOOGLE_TRIP =
  "這份行程不能在加城市時先指定必去景點；城市改好後，可以在那天用「加景點」搜尋";

/** A city step as the model gives it: the places by the names the traveler used. */
export type CityWithMustSee = Omit<ProposedCity, "mustSee"> & {
  /** The names, separated by 「、」; empty when there are none. */
  mustSee?: string | null;
};

function mustSeePlaceOf(p: PlaceCandidate): MustSeePlace {
  return {
    placeId: p.placeId,
    name: p.name,
    ...(p.originalName ? { originalName: p.originalName } : {}),
    lat: p.lat,
    lng: p.lng,
    address: p.address ?? "",
    types: p.types ?? [],
    ...(p.openingHours ? { openingHours: p.openingHours } : {}),
    ...(p.website ? { website: p.website } : {}),
    ...(p.placeDescription ? { placeDescription: p.placeDescription } : {}),
  };
}

/**
 * The model's city steps with each new city's must-see names matched: the
 * first sight (not a restaurant or a hotel) the place file finds by that
 * name near the city's center, each place once. A problem when a name finds
 * none, or when the trip or the city can't take them. A city the file
 * doesn't have is left as it is, for citiesOutsideOsmTrip to explain.
 */
export async function withMustSeePlaces(
  cities: CityWithMustSee[],
): Promise<
  { ok: true; cities: ProposedCity[] } | { ok: false; problem: string }
> {
  const named = (c: CityWithMustSee) => [
    ...new Set(
      (c.mustSee ?? "")
        .split(MUST_SEE_SEPARATORS)
        .map((n) => n.trim())
        .filter(Boolean),
    ),
  ];
  const strip = (city: CityWithMustSee): ProposedCity => {
    const kept: CityWithMustSee = { ...city };
    delete kept.mustSee;
    return kept as ProposedCity;
  };
  if (!cities.some((c) => named(c).length > 0))
    return { ok: true, cities: cities.map(strip) };

  const place = tripSourcesInRequest()?.place;
  if (place?.name !== "osm")
    return { ok: false, problem: MUST_SEE_GOOGLE_TRIP };
  const existing = cities.find((c) => !c.isNew && named(c).length > 0);
  if (existing)
    return {
      ok: false,
      problem: `「${existing.name}」已經在行程裡，只有新加入的城市可以先指定必去景點，改好後可以在那天加景點`,
    };

  const matched: ProposedCity[] = [];
  for (const city of cities) {
    const names = named(city);
    const center =
      names.length > 0 ? await getCityCenter(city.name.trim(), place) : null;
    if (!center) {
      matched.push(strip(city));
      continue;
    }
    const found = await Promise.all(
      names.map(async (name) => {
        const results = await place.searchText({
          query: name,
          coords: center,
          radiusM: MUST_SEE_MAX_KM * 1000,
          detail: "basic",
        });
        return (results ?? []).find(
          (p) =>
            isOsmPlaceId(p.placeId) &&
            !isMealOrStay(p) &&
            haversineKm(center.lat, center.lng, p.lat, p.lng) <=
              MUST_SEE_MAX_KM,
        );
      }),
    );
    const missing = names.filter((_, i) => !found[i]);
    if (missing.length > 0)
      return {
        ok: false,
        problem: `在「${city.name}」附近找不到${missing.map((n) => `「${n}」`).join("、")}`,
      };
    const places = [
      ...new Map(
        found.map((p) => [p!.placeId, mustSeePlaceOf(p!)] as const),
      ).values(),
    ];
    matched.push({ ...strip(city), mustSee: places });
  }
  return { ok: true, cities: matched };
}
