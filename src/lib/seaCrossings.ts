// #713 (ADR-0073): water a day out doesn't cross, drawn by hand as lines down
// the middle of it. A straight line from 函館 to 大間崎 is 29 km, over the
// 津軽海峡. Coastlines can't tell which water matters: 江の島 is an island with
// a bridge, and 富津岬 is on the same land as 横浜, all the way round the bay.

type LatLng = { lat: number; lng: number };
type Lines = Readonly<Record<string, readonly (readonly [number, number])[]>>;

/** Each line runs out past the ends of the water, [lat, lng]. */
const SEA_LINES: Lines = {
  津軽海峡: [
    [41.33, 140.1],
    [41.33, 140.27],
    [41.5, 140.6],
    [41.63, 140.93],
    [41.7, 141.35],
  ],
  // West of 石垣島: 西表島, 小浜島, 竹富島 and 黒島 are all by boat.
  石垣島西側: [
    [24.65, 124.05],
    [24.44, 124.05],
    [24.37, 124.1],
    [24.345, 124.125],
    [24.15, 124.14],
  ],
  // 知多 and 渥美 are across it from 伊勢, but not from 名古屋.
  伊勢湾: [
    [34.98, 136.74],
    [34.75, 136.75],
    [34.6, 136.85],
    [34.545, 136.93],
    [34.3, 137.15],
  ],
  東京湾: [
    [35.58, 139.87],
    [35.45, 139.83],
    [35.33, 139.755],
    [35.25, 139.775],
    [35.05, 139.75],
    [34.9, 139.7],
  ],
};

/**
 * #787 (ADR-0085): the water between Taiwan and its islands. Apart from
 * SEA_LINES because no day out of any kind crosses it: 綠島 has a top sight
 * 36 km from 台東, while a day on 西表島 from 石垣 is a usual one.
 */
const TAIWAN_ISLAND_LINES: Lines = {
  // 綠島 and 蘭嶼, from the whole east coast; 三仙台 is on the near side.
  台東外海: [
    [23.3, 121.75],
    [22.9, 121.45],
    [22.7, 121.35],
    [22.3, 121.3],
    [21.5, 121.2],
  ],
  綠島與蘭嶼之間: [
    [22.35, 121.3],
    [22.35, 121.9],
  ],
  // Close round the island: 墾丁 to 高雄 passes 10 km off it.
  小琉球周圍: [
    [22.2, 120.15],
    [22.395, 120.3],
    [22.395, 120.4],
    [22.34, 120.42],
    [22.1, 120.45],
  ],
  澎湖水道: [
    [24.4, 120.15],
    [23.6, 119.85],
    [23.0, 119.75],
    [22.4, 119.7],
  ],
};

/**
 * #726 (ADR-0076): bays the road goes so far around that the straight line
 * says little about the drive. Not SEA_LINES: 名古屋 to 伊勢 crosses 伊勢湾's
 * line, and the way along the shore is about as long as it looks.
 */
const DETOUR_BAYS: Lines = {
  // 普吉 to 甲米 is 61 km, and some 165 km by road. The line stops short of
  // the head of the bay: 攀牙 town is on the way round.
  攀牙灣: [
    [8.3, 98.51],
    [8.2, 98.47],
    [8.0, 98.47],
    [7.6, 98.5],
  ],
};

/** Which side of the line a-b the point is on: the sign of the result. */
const side = (a: LatLng, b: LatLng, p: LatLng) =>
  (b.lng - a.lng) * (p.lat - a.lat) - (b.lat - a.lat) * (p.lng - a.lng);

const cross = (a: LatLng, b: LatLng, c: LatLng, d: LatLng) =>
  side(a, b, c) > 0 !== side(a, b, d) > 0 &&
  side(c, d, a) > 0 !== side(c, d, b) > 0;

const crossesAny = (lines: Lines, from: LatLng, to: LatLng) =>
  Object.values(lines).some((line) =>
    line
      .slice(1)
      .some(([lat, lng], i) =>
        cross(from, to, { lat: line[i][0], lng: line[i][1] }, { lat, lng }),
      ),
  );

/** Whether one of two places is on an island of Taiwan's the other isn't on. */
export const crossesToTaiwanIsland = (from: LatLng, to: LatLng): boolean =>
  crossesAny(TAIWAN_ISLAND_LINES, from, to);

/** Whether the straight line between two places goes over any of this water. */
export const crossesSea = (from: LatLng, to: LatLng): boolean =>
  crossesAny(SEA_LINES, from, to) || crossesToTaiwanIsland(from, to);

/** Whether the road between two places goes a long way around a bay. */
export const goesRoundBay = (from: LatLng, to: LatLng): boolean =>
  crossesAny(DETOUR_BAYS, from, to);
