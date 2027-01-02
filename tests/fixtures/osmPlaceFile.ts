// A small, made-up Japan place file for tests (PLAN-010): enough sights,
// food, stays and stations around central Tokyo for the rule engine to fill
// a few days. No real OSM data.

import {
  OSM_ATTRIBUTION,
  PLACE_FILE_FORMAT,
  type PackagedPlace,
  type PlaceFile,
} from "@/lib/osm/placeFile";

export const TOKYO = { lat: 35.6812, lng: 139.7671 };
/** Where Tokyo trips look for meals and lodging (stayAreas.ts). */
export const SHINJUKU = { lat: 35.6896, lng: 139.7006 };
/** A second city, for a trip that adds one (ADR-0037). */
export const KYOTO = { lat: 35.0116, lng: 135.7681 };
/** TW-TNN and TW-KHH (airports.ts), for domestic trips (PLAN-021). */
export const TAINAN = { lat: 22.9971, lng: 120.2127 };
export const KAOHSIUNG = { lat: 22.6394, lng: 120.302 };

type Kind = {
  kind: Record<string, string>;
  categories: PackagedPlace["categories"];
  tags?: Record<string, string>;
};

const KINDS: Record<string, Kind> = {
  sight: { kind: { tourism: "attraction" }, categories: ["sights"] },
  museum: { kind: { tourism: "museum" }, categories: ["sights"] },
  restaurant: {
    kind: { amenity: "restaurant" },
    categories: ["restaurants"],
    tags: { cuisine: "ramen", opening_hours: "11:00-22:00" },
  },
  cafe: {
    kind: { amenity: "cafe" },
    categories: ["cafes"],
    tags: { cuisine: "coffee_shop" },
  },
  bakery: { kind: { shop: "bakery" }, categories: ["cafes"] },
  bar: { kind: { amenity: "bar" }, categories: ["bars"] },
  hotel: { kind: { tourism: "hotel" }, categories: ["lodging"] },
  station: { kind: { railway: "station" }, categories: ["stations"] },
  park: { kind: { leisure: "park" }, categories: ["sights"] },
};

type LatLng = { lat: number; lng: number };

/** `count` places of a kind on rings around `center`, up to about 3.6 km out. */
function ring(
  prefix: string,
  kindName: string,
  count: number,
  idStart: number,
  center: LatLng = TOKYO,
): PackagedPlace[] {
  const k = KINDS[kindName];
  return Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * i) / count;
    const km = 0.5 + (i % 8) * 0.45;
    return {
      id: `n${idStart + i}`,
      name: `${prefix}${i + 1}`,
      zh: `${prefix}${i + 1}（中）`,
      lat: Number((center.lat + (km / 111) * Math.sin(angle)).toFixed(5)),
      lng: Number((center.lng + (km / 90) * Math.cos(angle)).toFixed(5)),
      categories: k.categories,
      kind: k.kind,
      ...(kindName === "sight" || kindName === "museum"
        ? { sitelinks: 5 + ((i * 7) % 50) }
        : {}),
      ...(k.tags ? { tags: k.tags } : {}),
    };
  });
}

export function syntheticJapanFile(): PlaceFile {
  return {
    format: PLACE_FILE_FORMAT,
    country: "jp",
    version: "2026-12-17",
    extractTimestamp: "2026-12-17T21:00:00Z",
    attribution: OSM_ATTRIBUTION,
    places: [
      ...ring("テスト名所", "sight", 40, 1000),
      ...ring("テスト美術館", "museum", 12, 2000),
      ...ring("テスト公園", "park", 8, 2500),
      ...ring("テストラーメン", "restaurant", 60, 3000, SHINJUKU),
      // By the sights, for their days' lunches (ADR-0051).
      ...ring("テスト食堂", "restaurant", 40, 3500),
      ...ring("テストカフェ", "cafe", 20, 4000, SHINJUKU),
      ...ring("テストパン", "bakery", 10, 4500, SHINJUKU),
      ...ring("テストバー", "bar", 12, 5000, SHINJUKU),
      ...ring("テストホテル", "hotel", 15, 6000, SHINJUKU),
      ...ring("テスト駅", "station", 16, 7000),
      ...ring("テスト駅西", "station", 8, 7500, SHINJUKU),
      ...ring("京都テスト名所", "sight", 20, 8000, KYOTO),
      ...ring("京都テストラーメン", "restaurant", 30, 8100, KYOTO),
      ...ring("京都テストカフェ", "cafe", 10, 8200, KYOTO),
      ...ring("京都テストホテル", "hotel", 8, 8300, KYOTO),
      ...ring("京都テスト駅", "station", 8, 8400, KYOTO),
      // A sight to name in chat (「想去清水寺」), away from the rings.
      {
        id: "n8950",
        name: "清水寺",
        zh: "清水寺",
        lat: Number((KYOTO.lat - 0.017).toFixed(5)),
        lng: Number((KYOTO.lng + 0.017).toFixed(5)),
        categories: ["sights"],
        kind: { amenity: "place_of_worship" },
        sitelinks: 60,
      },
    ],
    cities: [
      {
        id: "r1",
        place: "city",
        name: "東京都",
        zh: "東京都",
        en: "Tokyo",
        lat: TOKYO.lat,
        lng: TOKYO.lng,
        population: 14000000,
      },
      {
        id: "r2",
        place: "city",
        name: "京都市",
        zh: "京都",
        en: "Kyoto",
        lat: KYOTO.lat,
        lng: KYOTO.lng,
        population: 1460000,
      },
    ],
  };
}

/** One Taiwanese city's places: enough for a few days there. */
function taiwanCity(
  name: string,
  idStart: number,
  center: LatLng,
): PackagedPlace[] {
  return [
    ...ring(`${name}測試景點`, "sight", 30, idStart, center),
    ...ring(`${name}測試博物館`, "museum", 10, idStart + 100, center),
    ...ring(`${name}測試餐廳`, "restaurant", 60, idStart + 200, center),
    ...ring(`${name}測試咖啡`, "cafe", 20, idStart + 300, center),
    ...ring(`${name}測試旅館`, "hotel", 15, idStart + 400, center),
    ...ring(`${name}測試車站`, "station", 12, idStart + 500, center),
  ];
}

/** A small, made-up Taiwan place file: Tainan, and Kaohsiung to add. */
export function syntheticTaiwanFile(): PlaceFile {
  return {
    format: PLACE_FILE_FORMAT,
    country: "tw",
    version: "2026-12-31",
    extractTimestamp: "2026-12-31T21:00:00Z",
    attribution: OSM_ATTRIBUTION,
    places: [
      ...taiwanCity("台南", 10000, TAINAN),
      ...taiwanCity("高雄", 20000, KAOHSIUNG),
    ],
    cities: [
      {
        id: "r11",
        place: "city",
        name: "臺南市",
        zh: "台南市",
        en: "Tainan",
        ...TAINAN,
        population: 1850000,
      },
      {
        id: "r12",
        place: "city",
        name: "高雄市",
        zh: "高雄市",
        en: "Kaohsiung",
        ...KAOHSIUNG,
        population: 2720000,
      },
    ],
  };
}
