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
