// #705 (ADR-0072): sight scores corrected by hand, for what Claude can't tell
// from a name and a kind. They win over Claude's whenever scores are written
// into a place file; the paid cache keeps Claude's own answers.

import type { SightScore } from "./sightScores";

interface Override {
  /** For a reader; the OSM id is what counts. */
  name: string;
  score: number;
  reason: string;
}

/** The boat starts 1.5 to 2.8 km away: too far for partOf and for sameAs. */
const TAM_COC_BOAT_REASON =
  "A river cave the Tam Cốc boat ride (n4567308091) goes through, no stop of its own";

/** #729: several in a row filled two days in Macau. */
const CASINO_HOTEL_REASON =
  "A casino hotel; its score kept World Heritage sights out of the trip";
const MACAU_HERITAGE_REASON =
  "Part of the Historic Centre of Macau, scored below the casino hotels";

/** #744, the user's call on 2027-01-02. */
const LONDON_SIGHT_REASON =
  "A well-known London sight, scored below lesser ones";

/** #773: still closed at the end of 2026. */
const TAROKO_CLOSED_REASON =
  "On a Taroko trail closed since the 2024 earthquake, for years to come";

/** By OSM id. */
export const SIGHT_SCORE_OVERRIDES: Readonly<Record<string, Override>> = {
  n3393595444: { name: "Hang Cả", score: 3, reason: TAM_COC_BOAT_REASON },
  n3189559919: { name: "Hang Hai", score: 3, reason: TAM_COC_BOAT_REASON },
  n3189559920: { name: "Hang Ba", score: 3, reason: TAM_COC_BOAT_REASON },
  n5866075410: {
    name: "凌霄閣觀景點",
    score: 10,
    reason:
      "Stands for Victoria Peak: the 10 went to the Peak Tram station, and a station is never a daytime sight",
  },
  n2131730508: {
    name: "太平山獅子亭",
    score: 5,
    reason:
      "A lookout next to the Peak Tower (n5866075410), not a second visit",
  },
  w1215820171: { name: "永利澳門", score: 4, reason: CASINO_HOTEL_REASON },
  w1313391925: { name: "葡京酒店", score: 4, reason: CASINO_HOTEL_REASON },
  w1312359505: { name: "新葡京", score: 5, reason: CASINO_HOTEL_REASON },
  w192182404: { name: "新葡京", score: 5, reason: CASINO_HOTEL_REASON },
  w192573688: { name: "玫瑰聖母堂", score: 8, reason: MACAU_HERITAGE_REASON },
  w404669396: { name: "東望洋炮台", score: 8, reason: MACAU_HERITAGE_REASON },
  r5828699: {
    name: "聖若瑟修院及聖堂",
    score: 7,
    reason: MACAU_HERITAGE_REASON,
  },
  n4664838891: {
    name: "龍環葡韻住宅式博物館",
    score: 7,
    reason: "One of Macau's best-known sights, scored below the casino hotels",
  },
  w83488820: { name: "華萊士收藏館", score: 7, reason: LONDON_SIGHT_REASON },
  n2647639741: {
    name: "考陶爾德美術館",
    score: 7,
    reason: LONDON_SIGHT_REASON,
  },
  w4680891: { name: "大英圖書館", score: 7, reason: LONDON_SIGHT_REASON },
  w33721672: { name: "皇家歌劇院", score: 7, reason: LONDON_SIGHT_REASON },
  n10979384545: {
    name: "利物浦市中心",
    score: 5,
    reason: "The whole city centre, not one stop",
  },
  n5568763423: {
    name: "貝克街221B號",
    score: 3,
    reason:
      "The address of the Sherlock Holmes Museum (n3916613190), not a second visit",
  },
  // #745
  n11093476105: {
    name: "Matterhorn",
    score: 1,
    reason:
      "An unmarked viewpoint north of Zermatt, scored as if it were the mountain",
  },
  n11152889710: {
    name: "Walk of Stars, Openair",
    score: 1,
    reason: "Some 30 km from Zermatt, and by its name part of a music festival",
  },
  n4849777521: { name: "酋長岩", score: 3, reason: TAROKO_CLOSED_REASON },
  n4851114803: {
    name: "燕子口步道出口",
    score: 3,
    reason: TAROKO_CLOSED_REASON,
  },
  n4849730730: {
    name: "砂卡礑步道折返點",
    score: 3,
    reason: TAROKO_CLOSED_REASON,
  },
  n2372854852: { name: "水濂洞", score: 3, reason: TAROKO_CLOSED_REASON },
  n11416226569: { name: "水簾洞", score: 3, reason: TAROKO_CLOSED_REASON },
  n4440487497: {
    name: "太魯閣國家公園",
    score: 3,
    reason: "A boundary stone on the mountain road, far from the gorge",
  },
  n4335584289: {
    name: "慕谷慕魚",
    score: 4,
    reason: "Needs an entry permit with a daily quota",
  },
  n10226831817: {
    name: "眠月神木",
    score: 3,
    reason: "Hours on foot along a disused railway, not a stop from Alishan",
  },
  n10580614341: {
    name: "嘆息灣",
    score: 2,
    reason: "Deep in the Central Mountain Range, days on foot from any road",
  },
  n5436373821: {
    name: "九九峰自然保留區",
    score: 3,
    reason: "A strict nature reserve, seen only from outside",
  },
  w34170948: {
    name: "高雄八五大樓",
    score: 3,
    reason: "Its observation deck is closed",
  },
  n12270457101: {
    name: "觀景台",
    score: 4,
    reason: "An unnamed lookout, scored like a famous one",
  },
  w109836484: {
    name: "中正公園",
    score: 4,
    reason: "A neighborhood park that shares its name with better-known ones",
  },
  n2655415952: {
    name: "象鼻隧道",
    score: 1,
    reason:
      "On an abandoned cliff road reached by rope; visitors have died there",
  },
  w1504017901: {
    name: "臺灣極南",
    score: 7,
    reason:
      "A marker at the island's southern tip, scored like its best sights",
  },
  n3166998764: {
    name: "水往上流",
    score: 6,
    reason: "A roadside optical illusion, a few minutes' stop",
  },
  n2978969923: {
    name: "金城武樹",
    score: 7,
    reason: "One tree on 伯朗大道 (w577510651), not above the road itself",
  },
  w203964308: {
    name: "台南大南門",
    score: 6,
    reason: "A city gate, a short stop, scored level with the major temples",
  },
  n3267109366: {
    name: "雷堡雅魚樂空間",
    score: 3,
    reason: "No sign online that it is a sight or open",
  },
  n1918160399: {
    name: "寶島時代村",
    score: 3,
    reason: "Closed by its own opening hours in OSM",
  },
  w446617072: {
    name: "國立傳統藝術中心",
    score: 8,
    reason: "One of Yilan's best-known sights, scored as a minor theme park",
  },
  w196842735: {
    name: "蘭陽博物館",
    score: 7,
    reason: "One of Yilan's best-known sights, scored below Taipei's",
  },
  w273394749: {
    name: "奇美博物館",
    score: 9,
    reason: "Tainan's best-known museum, scored below its night markets",
  },
  w295176190: {
    name: "黃金博物館",
    score: 7,
    reason: "The main sight of Jinguashi, scored below its viewpoints",
  },
};

/** `scores` with the corrections in; a place without a score gets none. */
export function withScoreOverrides(
  scores: ReadonlyMap<string, SightScore>,
): Map<string, SightScore> {
  return new Map(
    [...scores].map(([id, s]) => {
      const fixed = SIGHT_SCORE_OVERRIDES[id];
      return [id, fixed ? { ...s, score: fixed.score } : s];
    }),
  );
}
