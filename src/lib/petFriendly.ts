import { searchTextCandidates, type PlaceDetail, type PlaceCandidate } from "@/lib/fetchCityRestaurants";
import { haversineKm } from "@/lib/geo";
import type { PlaceSource } from "@/lib/placeSource";

// 寵物 (國內 only, plan/form-preference-wiring.md 1.5, phase 5c). Google's
// allowsDogs field is a pricier tier and often blank for Taiwan's hotels, so
// places come from a text search for 「寵物友善」 instead, whose results
// Google ranks by what the place and its reviews say.

// Wider than the meal and lodging searches' 3km (itineraryCityGen.ts): there
// are fewer such places, and pet-friendly 民宿 often sit outside town — 20km,
// like the hot-spring hotels, so fewer cities end up with none.
const PET_LODGING_KM = 20;
const PET_RESTAURANT_KM = 5;

const within = (center: { lat: number; lng: number }, km: number) => (p: PlaceCandidate) =>
  haversineKm(center.lat, center.lng, p.lat, p.lng) <= km;

// A stay that says so in its name: 「台南寵物友善民宿」, 「毛孩上課」.
const PET_NAME = /寵物|宠物|毛孩|毛小孩|狗|犬|pet|dog/i;

/**
 * Whether a stay takes dogs: Google says so, or its name does. Google's
 * ranking alone isn't enough — with none nearby, the search for 寵物友善住宿
 * near 馬祖 returned ordinary guesthouses there.
 */
export function takesDogs(place: Pick<PlaceCandidate, "name" | "allowsDogs">): boolean {
  return place.allowsDogs !== false && (place.allowsDogs === true || PET_NAME.test(place.name));
}

/** Lodging that takes dogs. Only these are offered: a stay that turns the dog away ends the trip. */
export async function findPetFriendlyLodging(center: { lat: number; lng: number }, placeSource: PlaceSource): Promise<PlaceCandidate[]> {
  const found = await searchTextCandidates("寵物友善住宿", center, placeSource, PET_LODGING_KM * 1000, "lodging", {
    detail: "pets",
  }).catch(() => [] as PlaceCandidate[]);
  return found.filter(within(center, PET_LODGING_KM)).filter(takesDogs);
}

/** Restaurants that take dogs, put ahead of the others for lunch and dinner. */
export async function findPetFriendlyRestaurants(
  center: { lat: number; lng: number },
  placeSource: PlaceSource,
  detail: PlaceDetail
): Promise<PlaceCandidate[]> {
  const found = await searchTextCandidates("寵物友善餐廳", center, placeSource, PET_RESTAURANT_KM * 1000, "restaurant", { detail }).catch(
    () => [] as PlaceCandidate[]
  );
  return found.filter(within(center, PET_RESTAURANT_KM));
}

/** A city with no pet-friendly lodging: no stay suggested, and why. */
export function noPetLodging(city: string): Record<string, unknown> {
  return {
    name: "",
    area: city,
    reason: "這附近找不到寵物友善的住宿，請自行尋找可以帶狗的住宿",
    // Not a stay to look up: enrich would fill in any hotel by the area's name.
    noneFound: true,
  };
}
