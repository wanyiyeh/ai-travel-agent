import { lookupByQuery, upsertPlace } from "@/lib/placeCache";
import { prisma } from "@/lib/db";
import { islandNamed } from "@/lib/islandGroups";
import { haversineKm } from "@/lib/distanceMatrix";
import { googleFetch } from "@/lib/googleFetch";
import { REJECT_KM_THRESHOLD, textSearchBody } from "@/lib/googlePlaceSource";
import { PlacesApiError, type PlaceSource, type ResolvedPlace } from "@/lib/placeSource";

export { PlacesApiError, type ResolvedPlace } from "@/lib/placeSource";

const PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

export interface TextSearchPlace {
  id: string;
  displayName: { text: string };
  formattedAddress: string;
  location: { latitude: number; longitude: number };
  rating?: number;
  priceLevel?: string;
  photos?: { name: string; widthPx?: number; heightPx?: number }[];
}

// Kept to Pro-tier fields on purpose. A request bills at the highest tier of
// any field in its mask, and `rating`/`priceLevel` are Enterprise-tier: with
// them here, every Text Search billed as Enterprise (1,000 free/month), which
// was ~98% of the 2026-09 Google bill. Pro gets 5,000 free/month. Callers
// already handle both as optional (a cache hit never carried priceLevel),
// and Nearby Search still supplies ratings for meal/lodging candidates.
// `photos` only returns photo *metadata* (a resource name); the actual image
// bytes are a separate billable call via the Photo Media endpoint.
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.photos",
].join(",");

// Single source of truth for how a stop's Text Search query (and therefore
// its PlaceQuery cache key) is built. Every caller — the single-stop enrich
// route and the bulk enrich-all-stops route — must build this string identically,
// or the same real-world place ends up under different cache keys and silently
// re-bills Google on every "backfill" that doesn't actually hit the same key.
export function buildStopQuery(name: string, district: string | null | undefined, cityHint: string): string {
  const namePart = district ? `${name} ${district}` : name;
  return cityHint ? `${namePart} ${cityHint}` : namePart;
}

// Same idea for meals — kept separate from buildStopQuery since meals have
// no district field.
export function buildMealQuery(name: string, cityHint: string): string {
  return cityHint ? `${name} ${cityHint}` : name;
}

// Identical Text Search requests that are in flight at the same time share one
// Google call. Opening an itinerary fires several auto-enrich effects at once
// (EditableItineraryCard's enrich-all-stops + accommodation/enrich, and
// ItineraryMap's per-stop + accommodation/enrich), and dev-mode StrictMode
// runs each effect twice — all of them miss the cache together and used to
// bill the same query up to 4x. Only concurrent calls are merged; sequential
// repeats are the caches' job. Stored on globalThis (like the Prisma client in
// db.ts) so it survives dev HMR module reloads.
const globalForTextSearch = globalThis as unknown as {
  textSearchInFlight?: Map<string, Promise<TextSearchPlace | null>>;
};
const inFlight = (globalForTextSearch.textSearchInFlight ??= new Map());

export function searchPlaceText(
  query: string,
  apiKey: string,
  locationBias?: { lat: number; lng: number } | null,
  includedType?: string,
): Promise<TextSearchPlace | null> {
  const key = JSON.stringify([query, locationBias?.lat ?? null, locationBias?.lng ?? null, includedType ?? null]);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const promise = searchPlaceTextUncached(query, apiKey, locationBias, includedType).finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}

/**
 * Where a place is, for the many lookups that only need to find it — enrich,
 * city centers — and not to show its name (ADR-0004: the name is fetched
 * when shown). Rejects a match too far from `locationBias`.
 */
export function resolvePlace(
  query: string,
  placeSource: PlaceSource,
  locationBias?: { lat: number; lng: number } | null,
  includedType?: string,
): Promise<ResolvedPlace | null> {
  const key = JSON.stringify(["resolve", placeSource.name, query, locationBias?.lat ?? null, locationBias?.lng ?? null, includedType ?? null]);
  const existing = inFlightResolves.get(key);
  if (existing) return existing;
  const promise = placeSource.resolve(query, locationBias, includedType).finally(() => {
    inFlightResolves.delete(key);
  });
  inFlightResolves.set(key, promise);
  return promise;
}

const inFlightResolves = new Map<string, Promise<ResolvedPlace | null>>();

/** Coordinates, types and address of a known place. */
export function fetchPlaceEssentials(placeId: string, placeSource: PlaceSource): Promise<ResolvedPlace | null> {
  return placeSource.lookup(placeId);
}


async function searchPlaceTextUncached(
  query: string,
  apiKey: string,
  locationBias?: { lat: number; lng: number } | null,
  includedType?: string,
): Promise<TextSearchPlace | null> {
  const res = await googleFetch(PLACES_TEXT_SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": FIELD_MASK,
    },
    body: textSearchBody(query, locationBias, includedType),
  });

  if (!res.ok) throw new PlacesApiError(res.status);
  const data = await res.json();
  const place: TextSearchPlace | null = data.places?.[0] ?? null;
  if (!place) return null;

  if (locationBias) {
    const km = haversineKm(
      place.location.latitude,
      place.location.longitude,
      locationBias.lat,
      locationBias.lng,
    );
    if (km > REJECT_KM_THRESHOLD) return null;
  }

  return place;
}

// Cache key prefix keeps city-center lookups in their own namespace within
// the shared PlaceQuery cache so they can't collide with stop/meal queries.
// v2: lookups used to be unrestricted, and some cached centers were wrong
// ("Barcelona" resolved to a bar in Taipei), so v1 entries are left behind.
const CITY_CACHE_PREFIX = "city-center:v2:";

// Names Google resolves to a whole metropolis, prefecture or island, whose
// geographic center is nowhere near where a visitor stays: 東京 gave
// Tokyo Metropolis's center in residential Suginami (Asakusa and Ginza fell
// outside the 10 km attraction radius), 沖繩 gave a point near Itoman, 北海道
// the mountains near Kamikawa. These use the downtown a trip is based in.
const CITY_CENTER_OVERRIDES: Record<string, { lat: number; lng: number }> = {
  東京: { lat: 35.6812, lng: 139.7671 }, // Tokyo Station
  沖繩: { lat: 26.2124, lng: 127.6809 }, // Naha
  北海道: { lat: 43.0618, lng: 141.3545 }, // Sapporo
};

// Cities whose sights sit in areas too far apart for the one 10 km circle
// around the center: 釜山's center (City Hall) is halfway between 南浦洞 and
// 海雲台, and 甘川洞文化村 (10.1 km), 松島海上纜車 (11.9 km), 太宗台 (13.4 km)
// and 海東龍宮寺 (13.9 km) never made the pool (plan/attraction-candidate-pool.md
// plan B). A city listed here gets its sights from each area instead. 西面,
// in between, was tried as a third and added nothing the other two didn't.
const CITY_SIGHT_AREAS: Record<string, { lat: number; lng: number }[]> = {
  釜山: [
    { lat: 35.0985, lng: 129.03 }, // 南浦洞
    { lat: 35.1587, lng: 129.1604 }, // 海雲台
  ],
};

/** The areas to look for a city's sights around, or undefined for one circle around its center. */
export function sightAreasFor(cityName: string): { lat: number; lng: number }[] | undefined {
  return CITY_SIGHT_AREAS[cityName];
}

// Same 30-day TTL as the other Places caches — a city Google adds or starts
// matching later eventually gets picked up.
const CITY_MISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Resolve a city name to a coordinate usable as a locationBias center,
 * cached through the existing place-query cache so repeated enrich calls
 * for the same city don't re-hit the API.
 */
export async function getCityCenter(
  cityName: string,
  placeSource: PlaceSource,
): Promise<{ lat: number; lng: number } | null> {
  if (!cityName) return null;
  // An island of 馬祖 or 澎湖: Google gave 馬祖's county center, out at sea
  // between 北竿 and 東引 (islandGroups.ts).
  const override = CITY_CENTER_OVERRIDES[cityName] ?? islandNamed(cityName)?.center;
  if (override) return override;
  // OSM answers from memory for free, and the cache below holds Google
  // place IDs (ADR-0024), so an OSM source just asks.
  if (placeSource.name === "osm") {
    const city = await placeSource.resolve(cityName, null, "locality");
    return city ? { lat: city.lat, lng: city.lng } : null;
  }
  const cacheKey = `${CITY_CACHE_PREFIX}${cityName}`;

  const cached = await lookupByQuery(cacheKey);
  if (cached && cached.lat != null && cached.lng != null) {
    return { lat: cached.lat, lng: cached.lng };
  }

  const miss = await prisma.cityCenterMissCache.findUnique({ where: { cityName } });
  if (miss && Date.now() - miss.updatedAt.getTime() < CITY_MISS_TTL_MS) return null;

  // A city-center lookup only feeds locationBias (a ranking hint, not a hard
  // requirement) — if the Places API itself is down, degrade to "no bias"
  // rather than surfacing the failure here; the caller that actually needs to
  // report a real error (the direct search a user triggers) sees it via its
  // own searchPlaceText call instead.
  let place: ResolvedPlace | null;
  try {
    // As a city first: unrestricted, "Barcelona" matched a Taipei bar called
    // 巴賽隆納俱樂部. Regions and islands (西奈半島, 石垣島) aren't localities,
    // so those fall back to the unrestricted search.
    place = (await resolvePlace(cityName, placeSource, null, "locality")) ?? (await resolvePlace(cityName, placeSource));
  } catch (err) {
    if (err instanceof PlacesApiError) return null;
    throw err;
  }
  if (!place) {
    await prisma.cityCenterMissCache.upsert({
      where: { cityName },
      create: { cityName },
      update: { updatedAt: new Date() },
    });
    return null;
  }

  await upsertPlace(cacheKey, { placeId: place.placeId, lat: place.lat, lng: place.lng });

  return { lat: place.lat, lng: place.lng };
}
