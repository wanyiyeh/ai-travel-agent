// The Google Places implementation of PlaceSource (placeSource.ts, ADR-0022).
// Everything tied to Google stays here: the API key, the field masks that
// set the billing tier, the request and response formats, and the price
// level enum. Every call goes through googleFetch, so MOCK_PLACES swaps it
// for fake data in one place (.claude/rules/google-places.md).

import { googleFetch } from "@/lib/googleFetch";
import type {
  FoundStation,
  NearbyQuery,
  PlaceCandidate,
  PlaceDetail,
  PlaceSource,
  PriceRange,
  TextQuery,
} from "@/lib/placeSource";

const NEARBY_SEARCH_URL = "https://places.googleapis.com/v1/places:searchNearby";
const TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

// Google bills a Places request at the tier of its most expensive field
// (plan/form-preference-wiring.md 1c-2; same lesson as September's Text
// Search overspend). Pro: 5,000 free calls/month. Enterprise: 1,000.
// Only lunch/dinner needs Enterprise — its budget ranking reads priceRange.
// Nearby Search has no priceLevels filter (only Text Search does): it was
// silently ignored while still splitting the cache per budget.
// accessibilityOptions is a Pro field too, for 長輩 (plan 1.5): a wheelchair-
// accessible entrance scores a sight up.
// containingPlaces is Pro and only place IDs: the sight a place is part of
// (箱根神社 for its 和平鳥居), so the pool keeps one of the two (ADR-0008).
export const PRO_FIELD_MASK =
  "places.id,places.displayName,places.location,places.formattedAddress,places.photos,places.types,places.accessibilityOptions,places.containingPlaces";
export const ENTERPRISE_FIELD_MASK = `${PRO_FIELD_MASK},places.rating,places.priceLevel,places.priceRange`;
// 親子 only (plan/form-preference-wiring.md 1.5): whether a restaurant suits
// children, an Enterprise + Atmosphere field — the costliest tier, so only
// a trip with children asks, for lunch and dinner.
export const KIDS_FIELD_MASK = `${ENTERPRISE_FIELD_MASK},places.goodForChildren,places.menuForChildren`;
// 寵物 only (petFriendly.ts): whether a stay takes dogs — Enterprise +
// Atmosphere too, asked for in the one pet-friendly lodging search. A text
// search alone returned plain local guesthouses where none take dogs (馬祖).
export const PETS_FIELD_MASK = `${PRO_FIELD_MASK},places.allowsDogs`;

const FIELD_MASK: Record<PlaceDetail, string> = {
  basic: PRO_FIELD_MASK,
  price: ENTERPRISE_FIELD_MASK,
  kids: KIDS_FIELD_MASK,
  pets: PETS_FIELD_MASK,
};

// Google reports price level as one of these enum strings from both Nearby
// Search and Text Search; PlaceCandidate.priceLevel is the number.
export const PRICE_LEVEL_MAP: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};
const PRICE_LEVEL_ENUM = Object.fromEntries(Object.entries(PRICE_LEVEL_MAP).map(([k, v]) => [v, k]));

// Google rejects a bias circle over 50km with a 400 (a car-rental search at
// 80km came back empty that way).
const MAX_TEXT_BIAS_RADIUS_M = 50000;
const STATION_TYPES = ["subway_station", "train_station", "light_rail_station"];
// Text Search bills per request, so it asks for Google's full page.
const TEXT_SEARCH_PAGE_SIZE = 20;

type GoogleMoney = { currencyCode?: string; units?: string; nanos?: number };

function moneyAmount(m: GoogleMoney | undefined): number | undefined {
  if (!m || m.units == null) return undefined;
  return Number(m.units) + (m.nanos ?? 0) / 1e9;
}

function parsePriceRange(raw: { startPrice?: GoogleMoney; endPrice?: GoogleMoney } | undefined): PriceRange | null {
  const currency = raw?.startPrice?.currencyCode ?? raw?.endPrice?.currencyCode;
  if (!raw || !currency) return null;
  return { currency, start: moneyAmount(raw.startPrice), end: moneyAmount(raw.endPrice) };
}

// Some businesses put an ad in their Google name: 「花蓮將軍府1936(免預約入園，
// 加LINE官方好友享優惠)」, 「又一村文創（各店家詳細營業時間請見粉專）」,
// 「找樂子義式料理（結束營業前90分鐘不再收客）」.
const PROMO_IN_BRACKETS = /\s*[(（][^()（）]*(優惠|LINE|預約|營業|收客|粉專|官方|折扣|免費)[^()（）]*[)）]/gi;

// Others stuff it with search keywords: 「烏龜島咖啡甜點伴手禮|宜蘭名產|採現場後位…」.
// One bar can be a branch (「店名 | 信義店」), so only two or more count.
const KEYWORD_BARS = /[|｜]/g;
const KEYWORDS_START = /\s*[|｜《]/;

/** A place's name without an advertisement in brackets or a list of keywords. */
export function cleanPlaceName(name: string): string {
  const unstuffed = (name.match(KEYWORD_BARS)?.length ?? 0) >= 2 ? name.split(KEYWORDS_START)[0] : name;
  const cleaned = unstuffed.replace(PROMO_IN_BRACKETS, "").trim();
  return cleaned || name;
}

type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  rating?: number;
  priceLevel?: string;
  priceRange?: { startPrice?: GoogleMoney; endPrice?: GoogleMoney };
  location?: { latitude?: number; longitude?: number };
  formattedAddress?: string;
  photos?: { name: string }[];
  types?: string[];
  goodForChildren?: boolean;
  menuForChildren?: boolean;
  accessibilityOptions?: { wheelchairAccessibleEntrance?: boolean };
  allowsDogs?: boolean;
  containingPlaces?: { id?: string }[];
};

function containingPlaceIds(p: GooglePlace): { containingPlaceIds?: string[] } {
  const ids = (p.containingPlaces ?? []).flatMap((c) => (c.id ? [c.id] : []));
  return ids.length > 0 ? { containingPlaceIds: ids } : {};
}

// The fields both searches read; each adds the ones only it asks for.
function baseCandidate(p: GooglePlace): PlaceCandidate {
  return {
    name: cleanPlaceName(p.displayName?.text ?? ""),
    rating: p.rating,
    priceLevel: p.priceLevel ? (PRICE_LEVEL_MAP[p.priceLevel] ?? null) : null,
    priceRange: parsePriceRange(p.priceRange),
    placeId: p.id ?? "",
    lat: p.location?.latitude ?? 0,
    lng: p.location?.longitude ?? 0,
    address: p.formattedAddress ?? "",
    photoName: p.photos?.[0]?.name ?? null,
    types: p.types,
  };
}

const isUsable = (c: PlaceCandidate) => c.name.length > 0 && c.placeId.length > 0;

async function nearby(apiKey: string, q: NearbyQuery): Promise<PlaceCandidate[] | undefined> {
  try {
    const res = await googleFetch(NEARBY_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK[q.detail],
      },
      body: JSON.stringify({
        ...(q.match === "primary" ? { includedPrimaryTypes: q.types } : { includedTypes: q.types }),
        maxResultCount: q.maxCount,
        languageCode: "zh-TW",
        locationRestriction: {
          circle: {
            center: { latitude: q.coords.lat, longitude: q.coords.lng },
            radius: q.radiusM,
          },
        },
        rankPreference: "POPULARITY",
      }),
    });

    if (!res.ok) {
      console.warn(`[Places API Candidates] HTTP ${res.status}`);
      return undefined;
    }

    const data = await res.json();
    return (data.places ?? [])
      .map((p: GooglePlace) => ({
        ...baseCandidate(p),
        ...(p.goodForChildren !== undefined ? { goodForChildren: p.goodForChildren } : {}),
        ...(p.menuForChildren !== undefined ? { menuForChildren: p.menuForChildren } : {}),
        ...(p.accessibilityOptions?.wheelchairAccessibleEntrance !== undefined
          ? { accessibleEntrance: p.accessibilityOptions.wheelchairAccessibleEntrance }
          : {}),
        ...containingPlaceIds(p),
      }))
      .filter(isUsable);
  } catch (err) {
    console.warn(`[Places API Candidates] fetch failed:`, err);
    return undefined;
  }
}

async function searchText(apiKey: string, q: TextQuery): Promise<PlaceCandidate[] | undefined> {
  try {
    const res = await googleFetch(TEXT_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK[q.detail],
      },
      body: JSON.stringify({
        textQuery: q.query,
        pageSize: TEXT_SEARCH_PAGE_SIZE,
        languageCode: "zh-TW",
        locationBias: {
          circle: {
            center: { latitude: q.coords.lat, longitude: q.coords.lng },
            radius: Math.min(q.radiusM, MAX_TEXT_BIAS_RADIUS_M),
          },
        },
        ...(q.type ? { includedType: q.type } : {}),
        ...(q.priceLevels ? { priceLevels: q.priceLevels.map((level) => PRICE_LEVEL_ENUM[level]) } : {}),
        // Filtered by Google, so it needs no rating field (stays Pro).
        ...(q.minRating !== undefined ? { minRating: q.minRating } : {}),
      }),
    });
    if (!res.ok) {
      console.warn(`[Places API Text Candidates] HTTP ${res.status}`);
      return undefined;
    }
    const data = await res.json();
    return (data.places ?? [])
      .map((p: GooglePlace) => ({
        ...baseCandidate(p),
        ...(p.allowsDogs !== undefined ? { allowsDogs: p.allowsDogs } : {}),
        ...containingPlaceIds(p),
      }))
      .filter(isUsable);
  } catch (err) {
    console.warn(`[Places API Text Candidates] fetch failed:`, err);
    return undefined;
  }
}

async function nearestStation(
  apiKey: string,
  coords: { lat: number; lng: number },
  radiusM: number,
): Promise<FoundStation | null | undefined> {
  try {
    const res = await googleFetch(NEARBY_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "places.displayName,places.location",
      },
      body: JSON.stringify({
        includedTypes: STATION_TYPES,
        maxResultCount: 1,
        languageCode: "zh-TW",
        rankPreference: "DISTANCE",
        locationRestriction: {
          circle: {
            center: { latitude: coords.lat, longitude: coords.lng },
            radius: radiusM,
          },
        },
      }),
    });

    if (!res.ok) return undefined;

    const data = await res.json();
    const station = data.places?.[0];
    if (!station?.location || !station.displayName?.text) return null;
    return { name: station.displayName.text, lat: station.location.latitude, lng: station.location.longitude };
  } catch {
    return undefined;
  }
}

/** Google Places behind PlaceSource, billed to this key. */
export function createGooglePlaceSource(apiKey: string): PlaceSource {
  return {
    nearby: (q) => nearby(apiKey, q),
    searchText: (q) => searchText(apiKey, q),
    nearestStation: (coords, radiusM) => nearestStation(apiKey, coords, radiusM),
  };
}
