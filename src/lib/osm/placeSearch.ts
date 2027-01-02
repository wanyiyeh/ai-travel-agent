// PLAN-010 (#477): finding OpenStreetMap places and cities by name, in
// memory. Moved from the quality gate's osmGoogleFetch.ts (src/lib/experimental).

import { haversineKm } from "@/lib/geo";

import type { PackagedCity, PackagedPlace } from "./placeFile";

type LatLng = { lat: number; lng: number };

/** Best first, for a search around `center`. */
export type Ranker = (
  places: PackagedPlace[],
  center: LatLng,
) => PackagedPlace[];

// Character variants that keep one sight's Japanese, Korean and Taiwanese
// spellings apart: 淺草寺 / 浅草寺.
const VARIANTS: Record<string, string> = {
  浅: "淺",
  区: "區",
  国: "國",
  宝: "寶",
  広: "廣",
  駅: "站",
  桜: "櫻",
  黒: "黑",
  沢: "澤",
  渋: "澀",
  横: "橫",
  浜: "濱",
  斉: "齊",
  滝: "瀧",
  鉄: "鐵",
  蔵: "藏",
  竜: "龍",
  円: "圓",
  巌: "巖",
  増: "增",
  亀: "龜",
  楽: "樂",
  気: "氣",
  芸: "藝",
  会: "會",
  // Taiwan's official names and the everyday ones: 臺北市 / 台北 (#773).
  臺: "台",
};

/** Case, width, spacing, punctuation and character variants folded away. */
export function foldName(name: string): string {
  const plain = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, "");
  return [...plain].map((c) => VARIANTS[c] ?? c).join("");
}

/** Every name a place or city goes by: local, Chinese, English. */
export function namesOf(
  p: Pick<PackagedPlace, "name" | "zh" | "en">,
): string[] {
  return [p.name, p.zh, p.en].filter((n): n is string => !!n);
}

const THAI = /\p{Script=Thai}/u;

/**
 * The name shown: Traditional Chinese if there is one, else the local name,
 * or the English one for a name in Thai, where only well-known places have a
 * Chinese name (ADR-0052).
 */
export const displayNameOf = (p: Pick<PackagedPlace, "name" | "zh" | "en">) =>
  p.zh ?? (THAI.test(p.name) ? (p.en ?? p.name) : p.name);

/** A name shorter than this only matches exactly: 「港」 is in hundreds of names. */
const CONTAINS_MIN_LENGTH = 3;
/** Searches are biased within 50 km at most; a same-named place beyond that is another one. */
export const NAME_SEARCH_MAX_KM = 60;
const CITY_PLACE_RANK: Record<string, number> = { city: 2, town: 1 };
/** An OSM node, as its id says ("n123"); boundaries are "r…" and "w…". */
const isNode = (c: Pick<PackagedCity, "id">) => c.id.startsWith("n");

/**
 * Trip stops that are not the name of a city, town or village, or that name
 * a different one first (#489): the municipality each lies in, by its local
 * name, and a centre of our own where the municipality's point is far from
 * the place people go (由布市's is 11 km from 由布院, 廿日市市's across the
 * water from 宮島, 京都市's 8 km from 嵐山). 草津 is 群馬's hot spring town,
 * not 滋賀's 草津市; 嵐山 is 京都's, not 埼玉's 嵐山町. 東京 is listed because
 * dropping 都 as findCity drops 市 would turn 京都 into 京 (#568). Islands
 * are listed one by one (#575): dropping any 島 would take 昭和島, in 東京,
 * for 昭和町 in another prefecture. 淡路島 has three cities; 洲本市 is the
 * one in the middle, with the most sights and restaurants around it.
 */
const CITY_ALIASES: Record<
  string,
  { city: string; center?: { lat: number; lng: number } }
> = {
  草津: { city: "草津町" },
  白川鄉: { city: "白川村" },
  白川郷: { city: "白川村" },
  河口湖: { city: "富士河口湖町" },
  由布院: { city: "由布市", center: { lat: 33.2627, lng: 131.3553 } },
  湯布院: { city: "由布市", center: { lat: 33.2627, lng: 131.3553 } },
  宮島: { city: "廿日市市", center: { lat: 34.296, lng: 132.3198 } },
  嵐山: { city: "京都市", center: { lat: 35.0129, lng: 135.6777 } },
  東京: { city: "東京都" },
  濟州島: { city: "濟州市" },
  石垣島: { city: "石垣市" },
  淡路島: { city: "洲本市" },
  巨濟島: { city: "巨濟市" },
  江華島: { city: "江華邑" },
  佐渡島: { city: "佐渡市" },
  對馬島: { city: "對馬市" },
  利尻島: { city: "利尻富士町" },
  禮文島: { city: "禮文町" },
  竹富島: { city: "竹富町" },
  奄美大島: { city: "奄美市" },
  伊豆大島: { city: "大島町" },
  鬱陵島: { city: "鬱陵邑" },
  珍島: { city: "珍島邑" },
  莞島: { city: "莞島邑" },
  // Thailand (PLAN-016): OSM has no Traditional name for these cities.
  清邁: { city: "Chiang Mai" },
  清萊: { city: "Chiang Rai" },
  普吉: { city: "Phuket" },
  普吉島: { city: "Phuket" },
  芭達雅: { city: "Pattaya" },
  芭提雅: { city: "Pattaya" },
  蘇梅島: { city: "Ko Samui" },
  喀比: { city: "Krabi" },
  甲米: { city: "Krabi" },
  // Vietnam (#612): 下龍 is no longer a city in OSM; the province's point is
  // in the middle of it.
  胡志明市: { city: "Ho Chi Minh City" },
  胡志明: { city: "Ho Chi Minh City" },
  下龍灣: { city: "Quảng Ninh" },
  下龍: { city: "Quảng Ninh" },
  沙壩: { city: "Sa Pa" },
  // 寧平's city took the old capital's name; a village far south is still
  // called Ninh Bình (#655).
  寧平: { city: "Hoa Lư" },
  富國島: { city: "Phú Quốc" },
  // Malaysia (#676): cities whose only Chinese name in OSM is Simplified, and
  // the names airportIndex.ts has (a state's, for two airports). 蘭卡威 is an
  // island whose town, Kuah, is 17 km from the beach most travelers stay at.
  檳城: { city: "George Town" },
  檳島: { city: "George Town" },
  喬治市: { city: "George Town" },
  麻六甲: { city: "Bandaraya Melaka" },
  蘭卡威: { city: "Kuah", center: { lat: 6.2925, lng: 99.7278 } },
  亞庇: { city: "Kota Kinabalu" },
  沙巴: { city: "Kota Kinabalu" },
  怡保: { city: "Ipoh" },
  霹靂州: { city: "Ipoh" },
  柔佛州: { city: "Johor Bahru" },
  金馬崙高原: { city: "Tanah Rata" },
  金馬崙: { city: "Tanah Rata" },
  金馬侖高原: { city: "Tanah Rata" },
  // Czechia (#737): no Chinese name in OSM, or only a Simplified one.
  庫倫洛夫: { city: "Český Krumlov" },
  CK小鎮: { city: "Český Krumlov" },
  克魯姆洛夫: { city: "Český Krumlov" },
  捷克克魯姆洛夫: { city: "Český Krumlov" },
  卡羅維瓦利: { city: "Karlovy Vary" },
  // Italy (#738): cities with no Traditional name in OSM, and other names in
  // use (airports.ts has 那不勒斯). 五漁村 is five villages; Manarola is the
  // middle one travelers go to.
  佛羅倫斯: { city: "Firenze" },
  翡冷翠: { city: "Firenze" },
  拿坡里: { city: "Napoli" },
  那不勒斯: { city: "Napoli" },
  波西塔諾: { city: "Positano" },
  西恩納: { city: "Siena" },
  錫耶納: { city: "Siena" },
  五漁村: { city: "Manarola" },
  維洛納: { city: "Verona" },
  維羅納: { city: "Verona" },
  // United Kingdom (#744): by English name, whatever Chinese one OSM has.
  倫敦: { city: "London" },
  愛丁堡: { city: "Edinburgh" },
  約克: { city: "York" },
  巴斯: { city: "Bath" },
  牛津: { city: "Oxford" },
  劍橋: { city: "Cambridge" },
  曼徹斯特: { city: "Manchester" },
  利物浦: { city: "Liverpool" },
  // Switzerland (#745): by local name, whichever Chinese name OSM has.
  蘇黎世: { city: "Zürich" },
  琉森: { city: "Luzern" },
  盧塞恩: { city: "Luzern" },
  因特拉肯: { city: "Interlaken" },
  格林德瓦: { city: "Grindelwald" },
  格林德瓦爾德: { city: "Grindelwald" },
  策馬特: { city: "Zermatt" },
  采爾馬特: { city: "Zermatt" },
  伯恩: { city: "Bern" },
  日內瓦: { city: "Genève" },
  蒙特勒: { city: "Montreux" },
  // Taiwan (#773): the form's places (airports.ts) that are a township's, or
  // of none OSM has a point for. Centres are the form's own.
  淡水: { city: "新北市", center: { lat: 25.1676, lng: 121.4456 } },
  日月潭: { city: "魚池鄉", center: { lat: 23.8661, lng: 120.9126 } },
  清境: { city: "仁愛鄉", center: { lat: 24.0577, lng: 121.1603 } },
  阿里山: { city: "阿里山鄉", center: { lat: 23.5101, lng: 120.8018 } },
  宜蘭: { city: "宜蘭市" },
  台東: { city: "臺東市" },
  澎湖: { city: "馬公市" },
  金門: { city: "金城鎮" },
  馬祖: { city: "南竿鄉" },
  綠島: { city: "臺東市", center: { lat: 22.6608, lng: 121.4907 } },
  蘭嶼: { city: "蘭嶼鄉" },
  小琉球: { city: "琉球鄉" },
  // Districts, which the place file has no cities for (#787): 烏來's and
  // 瑞芳's old streets, and the hot springs by 新北投 station.
  烏來: { city: "新北市", center: { lat: 24.8636, lng: 121.5514 } },
  瑞芳: { city: "新北市", center: { lat: 25.1088, lng: 121.806 } },
  北投: { city: "臺北市", center: { lat: 25.137, lng: 121.5032 } },
};
const ALIAS_BY_FOLDED = new Map(
  Object.entries(CITY_ALIASES).map(([name, alias]) => [foldName(name), alias]),
);

/**
 * The city a name means. Its name as written comes first (「高山村」 is the
 * village, not 高山市); then a city over a town over a village, and the
 * biggest when several share it. A city's node comes before its boundary:
 * the node is where mappers put the city, while a boundary's point is the
 * middle of its area, which for 釜山 is in the sea and for 高崎 11 km out of
 * town; the boundary's population is often the larger one.
 */
export function findCity(
  cities: readonly PackagedCity[],
  query: string,
): PackagedCity | undefined {
  const alias = ALIAS_BY_FOLDED.get(foldName(query));
  if (alias) {
    const city = findCity(cities, alias.city);
    if (city) return alias.center ? { ...city, ...alias.center } : city;
  }
  // 「京都市」 is found by 「京都」, 「箱根町」 by 「箱根」, 「礁溪鄉」 by 「礁溪」,
  // and the other way round. A name that already ends in one (「羽村」 for 羽村市) matches
  // before its own stem does.
  const strip = (s: string) =>
    s.replace(/(特別市|廣域市|市|町|村|鄉|鎮)$/u, "");
  const q = foldName(query);
  const qStem = strip(q);
  if (!qStem) return undefined;
  const matchOf = (c: PackagedCity) =>
    Math.max(
      ...namesOf(c).map((name) => {
        const n = foldName(name);
        if (n === q) return 3;
        if (strip(n) === q) return 2;
        return strip(n) === qStem ? 1 : 0;
      }),
    );
  const matched = cities
    .map((c) => ({ c, match: matchOf(c) }))
    .filter(({ match }) => match > 0);
  return matched.sort(
    ({ c: a, match: ma }, { c: b, match: mb }) =>
      mb - ma ||
      (CITY_PLACE_RANK[b.place] ?? 0) - (CITY_PLACE_RANK[a.place] ?? 0) ||
      Number(isNode(b)) - Number(isNode(a)) ||
      (b.population ?? 0) - (a.population ?? 0),
  )[0]?.c;
}

/**
 * Places a query names, best match first. The engine appends a district or a
 * city to the name, so every run of words is tried, longest first, except a
 * run that is only a city's name.
 */
export function findByName(
  places: readonly PackagedPlace[],
  cities: readonly PackagedCity[],
  query: string,
  center: LatLng,
  rank: Ranker,
): PackagedPlace[] {
  const words = query.trim().split(/\s+/);
  const runs: string[] = [];
  for (let len = words.length; len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const run = words.slice(i, i + len).join(" ");
      if (words.length > 1 && findCity(cities, run)) continue;
      runs.push(foldName(run));
    }
  }
  const near = places
    .filter(
      (p) =>
        haversineKm(center.lat, center.lng, p.lat, p.lng) <= NAME_SEARCH_MAX_KM,
    )
    .map((p) => ({ p, names: namesOf(p).map(foldName) }));
  for (const run of runs) {
    if (!run) continue;
    const exact = near.filter(({ names }) => names.includes(run));
    if (exact.length)
      return rank(
        exact.map(({ p }) => p),
        center,
      );
    if (run.length < CONTAINS_MIN_LENGTH) continue;
    const partial = near.filter(({ names }) =>
      names.some((n) => n.includes(run)),
    );
    if (partial.length)
      return rank(
        partial.map(({ p }) => p),
        center,
      );
  }
  return [];
}
