import { haversineKm } from "@/lib/geo";

// The volcanoes the Japan Meteorological Agency watches around the clock
// (常時観測火山), at the positions on its warning map
// (出典：気象庁ホームページ, https://www.jma.go.jp/bosai/volcano/). OpenStreetMap's
// `natural=volcano` can't stand in: it leaves out 箱根山, 浅間山 and 御嶽山, and
// has many that are long quiet.
const WATCHED_VOLCANOES: readonly { name: string; lat: number; lng: number }[] =
  [
    { name: "アトサヌプリ", lat: 43.61, lng: 144.439 },
    { name: "雌阿寒岳", lat: 43.386, lng: 144.009 },
    { name: "大雪山", lat: 43.664, lng: 142.854 },
    { name: "十勝岳", lat: 43.418, lng: 142.686 },
    { name: "樽前山", lat: 42.691, lng: 141.377 },
    { name: "倶多楽", lat: 42.505, lng: 141.144 },
    { name: "有珠山", lat: 42.544, lng: 140.839 },
    { name: "北海道駒ヶ岳", lat: 42.063, lng: 140.677 },
    { name: "恵山", lat: 41.805, lng: 141.166 },
    { name: "岩木山", lat: 40.656, lng: 140.303 },
    { name: "八甲田山", lat: 40.659, lng: 140.877 },
    { name: "十和田", lat: 40.459, lng: 140.91 },
    { name: "秋田焼山", lat: 39.964, lng: 140.757 },
    { name: "岩手山", lat: 39.853, lng: 141.001 },
    { name: "秋田駒ヶ岳", lat: 39.761, lng: 140.799 },
    { name: "鳥海山", lat: 39.099, lng: 140.049 },
    { name: "栗駒山", lat: 38.961, lng: 140.788 },
    { name: "蔵王山", lat: 38.144, lng: 140.44 },
    { name: "吾妻山", lat: 37.735, lng: 140.244 },
    { name: "安達太良山", lat: 37.633, lng: 140.283 },
    { name: "磐梯山", lat: 37.601, lng: 140.072 },
    { name: "那須岳", lat: 37.125, lng: 139.963 },
    { name: "日光白根山", lat: 36.799, lng: 139.376 },
    { name: "草津白根山", lat: 36.644, lng: 138.528 },
    { name: "浅間山", lat: 36.406, lng: 138.523 },
    { name: "新潟焼山", lat: 36.921, lng: 138.036 },
    { name: "弥陀ヶ原", lat: 36.571, lng: 137.59 },
    { name: "焼岳", lat: 36.227, lng: 137.587 },
    { name: "乗鞍岳", lat: 36.106, lng: 137.554 },
    { name: "御嶽山", lat: 35.893, lng: 137.48 },
    { name: "白山", lat: 36.155, lng: 136.771 },
    { name: "富士山", lat: 35.361, lng: 138.728 },
    { name: "箱根山", lat: 35.233, lng: 139.021 },
    { name: "伊豆東部火山群", lat: 34.903, lng: 139.095 },
    { name: "伊豆大島", lat: 34.724, lng: 139.394 },
    { name: "新島", lat: 34.397, lng: 139.27 },
    { name: "神津島", lat: 34.219, lng: 139.153 },
    { name: "三宅島", lat: 34.094, lng: 139.526 },
    { name: "八丈島", lat: 33.137, lng: 139.766 },
    { name: "青ヶ島", lat: 32.458, lng: 139.759 },
    { name: "硫黄島", lat: 24.751, lng: 141.289 },
    { name: "鶴見岳・伽藍岳", lat: 33.287, lng: 131.43 },
    { name: "九重山", lat: 33.086, lng: 131.249 },
    { name: "阿蘇山", lat: 32.884, lng: 131.104 },
    { name: "雲仙岳", lat: 32.761, lng: 130.299 },
    { name: "霧島山", lat: 31.934, lng: 130.862 },
    { name: "桜島", lat: 31.593, lng: 130.657 },
    { name: "薩摩硫黄島", lat: 30.793, lng: 130.305 },
    { name: "口永良部島", lat: 30.443, lng: 130.217 },
    { name: "諏訪之瀬島", lat: 29.638, lng: 129.714 },
  ];

/** About as far as a warning closes paths and ropeways: 大涌谷 is 1 km from 箱根山. */
const NEAR_VOLCANO_KM = 5;

export const isNearVolcano = (place: { lat: number; lng: number }): boolean =>
  WATCHED_VOLCANOES.some(
    (v) => haversineKm(v.lat, v.lng, place.lat, place.lng) <= NEAR_VOLCANO_KM,
  );
