// PLAN-010 (#474, ADR-0031): Claude scores each listed city's best sights
// for a first-time visitor, once per place file version; the scores go into
// the place file, so generating a trip never calls Claude. Wikipedia
// coverage alone ranks a mislabelled night club near the hotel above 甘川文化村
// (every place without a Wikidata entry scores the same), and can't tell that
// 皇居 and 江戸城 are one visit. Moved from the quality gate's
// osmSightScores.ts (src/lib/experimental, #457). Pure: scripts/osm-score.ts
// makes the requests.

import { z } from "zod";

import { haversineKm } from "@/lib/geo";
import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";

import type { PackagedCity, PackagedPlace } from "./placeFile";
import { displayNameOf, findCity, foldName, namesOf } from "./placeSearch";
import {
  isBoundaryDistrict,
  isDistrict,
  isFood,
  isKnownGallery,
  isLandmark,
  isSight,
  placeTypesOf,
} from "./placeTypes";
import { withoutDuplicates } from "./ranking";

type LatLng = { lat: number; lng: number };

/**
 * The cities scored, by the name findCity looks up (the user chose them,
 * 2026-12-20; 箱根 and the 17 after it 2026-12-26, #579). Adding one needs a
 * scoring run. Score its neighbours too: where a scored city's radius ends
 * halfway across a resort, its minor scored sights outrank the unscored
 * famous ones. Tokyo's city in OSM is named 東京都 (findCity does not strip
 * 都).
 */
export const SCORED_CITIES: Readonly<Record<string, readonly string[]>> = {
  jp: [
    "東京都",
    "橫濱",
    "鎌倉",
    "日光",
    "京都",
    "大阪",
    "奈良",
    "神戶",
    "名古屋",
    "金澤",
    "高山",
    "廣島",
    "福岡",
    "大分",
    "別府",
    "長崎",
    "熊本",
    "鹿兒島",
    "札幌",
    "小樽",
    "函館",
    "那霸",
    "仙台",
    "箱根",
    "熱海",
    "河口湖",
    "輕井澤",
    "松本",
    "富山",
    "伊勢",
    "岡山",
    "倉敷",
    "高松",
    "松山",
    "名護",
    "石垣",
    "宮古島",
    "旭川",
    "富良野",
    "美瑛",
    "登別",
  ],
  kr: [
    "首爾",
    "釜山",
    "濟州",
    "慶州",
    "全州",
    "江陵",
    "仁川",
    "大邱",
    "束草",
    "水原",
    "光州",
    "麗水",
  ],
  // PLAN-016, chosen by the user 2026-12-26; also the cities whose known
  // places a session names and describes (ADR-0052).
  th: [
    "曼谷",
    "清邁",
    "清萊",
    "普吉",
    "芭達雅",
    "大城",
    "華欣",
    "蘇梅島",
    "喀比",
  ],
  // Chosen by the user 2026-12-26, named and described the same way.
  vn: [
    "河內",
    "胡志明市",
    "峴港",
    "會安",
    "順化",
    "下龍灣",
    "沙壩",
    "芽莊",
    "富國島",
    "寧平",
  ],
  // #675: the whole country is one city.
  sg: ["新加坡"],
  // #676, chosen by the user 2026-12-27.
  my: [
    "吉隆坡",
    "檳城",
    "馬六甲",
    "蘭卡威",
    "亞庇",
    "怡保",
    "新山",
    "古晉",
    "金馬崙高原",
  ],
  // #723, chosen by the user 2027-01-01: each is one city.
  hk: ["香港"],
  mo: ["澳門"],
  // #773, chosen by the user 2027-01-02: every place the form offers for a
  // trip within Taiwan (airports.ts).
  tw: [
    "台北",
    "九份",
    "淡水",
    "基隆",
    "桃園",
    "新竹",
    "台中",
    "日月潭",
    "清境",
    "嘉義",
    "阿里山",
    "台南",
    "高雄",
    "墾丁",
    "宜蘭",
    "花蓮",
    "台東",
    "澎湖",
    "金門",
    "馬祖",
    "綠島",
    "蘭嶼",
    "小琉球",
  ],
  // #737, chosen by the user 2027-01-01.
  cz: ["布拉格", "庫倫洛夫", "卡羅維瓦利", "布爾諾"],
  // #738, chosen by the user 2027-01-01.
  it: [
    "羅馬",
    "佛羅倫斯",
    "威尼斯",
    "米蘭",
    "拿坡里",
    "波西塔諾",
    "比薩",
    "西恩納",
    "五漁村",
    "維洛納",
  ],
  // #744, chosen by the user 2027-01-01.
  gb: ["倫敦", "愛丁堡", "約克", "巴斯", "牛津", "劍橋", "曼徹斯特", "利物浦"],
  // #745, chosen by the user 2027-01-01.
  ch: [
    "蘇黎世",
    "琉森",
    "因特拉肯",
    "格林德瓦",
    "策馬特",
    "伯恩",
    "日內瓦",
    "蒙特勒",
  ],
};

/**
 * Claude's score from which a sight is named and described whatever Wikipedia
 * says, by country (#612): most of Vietnam's best sights have no Wikidata
 * entry in OSM, 下龍灣 and all of 沙壩's among them. In Singapore it is for
 * ALWAYS_SCORED, as in Hong Kong; in Malaysia for the likes of Kuching
 * Waterfront (#676), in Macau for resorts such as 澳門威尼斯人 (#729),
 * in Switzerland for sights below its bar for a name (#745), in Taiwan for
 * most sights of the east coast and the islands (#773).
 */
export const WELL_KNOWN_MIN_SCORE: Readonly<Record<string, number>> = {
  vn: 7,
  sg: 7,
  my: 7,
  hk: 7,
  mo: 7,
  ch: 7,
  tw: 7,
};

/**
 * Sights scored whatever is known about them, by country and OSM name, on
 * top of SHORTLIST_SIZE (#675): none has a Wikidata entry, and in a city with
 * enough covered sights to fill the list no such place gets on it. Singapore
 * has over a thousand, mostly corners of its zoos and gardens, so these are
 * named one by one.
 */
export const ALWAYS_SCORED: Readonly<Record<string, readonly string[]>> = {
  sg: [
    "ArtScience Museum",
    "Haji Lane",
    "SkyPark Observation Deck",
    "Chinatown Heritage Centre",
  ],
  // #729: parks with an entry fill Hong Kong's list. 昂坪纜車 loses its entry,
  // whose coordinates are too far from the 東涌 end NAMED_SIGHTS puts it at.
  hk: [
    "香港故宮文化博物館 Hong Kong Palace Museum",
    "香港藝術館 Hong Kong Museum of Art",
    "凌霄閣觀景點",
    "太平山獅子亭 The Peak Lions Viewpoint",
    "赤柱市集 Stanley Market",
    "旺角花墟 Mong Kok Flower Market",
    "昂坪纜車 Ngong Ping Cable Car",
    "淺水灣泳灘 Repulse Bay Beach",
    "石澳泳灘 Shek O Beach",
  ],
  // #745: summits, viewpoints and parks without an entry.
  ch: [
    "Lindenhof",
    "Alter Botanischer Garten",
    "Stanserhorn",
    "Schilthorn",
    "Thrill Walk",
    "Niesen",
    "Höhematte",
    "Heimwehfluh",
    "Foto-Spot Giessbachfall",
    "First Cliff Walk by Tissot",
    "Eispalast",
    "Palais des Nations",
    "Parc de la Perle-du-Lac",
  ],
  // #773: temples and museums with an entry fill every large city's list.
  // 中正路 is 淡水老街 and 文化路 嘉義's night market (PLACE_NAME_OVERRIDES).
  tw: [
    "饒河街觀光夜市",
    "華山1914",
    "迪化街商圈",
    "擎天崗大草原",
    "美麗華摩天輪",
    "黃金瀑布",
    "陰陽海",
    "十分老街",
    "報時山觀景台",
    "平溪老街",
    "中正路",
    "正濱漁港彩虹屋",
    "和平島公園",
    "角板山公園",
    "大溪和平老街",
    "慈湖",
    "大溪老茶廠",
    "小烏來天空步道",
    "審計新村",
    "薰衣草森林",
    "一中街",
    "向山眺望平台",
    "車埕木業展示館",
    "武嶺瞭望臺",
    "文化路",
    "神農街",
    "七股鹽山",
    "國華街三段",
    "蓮池潭風景區",
    "佛光山佛陀紀念館",
    "愛河之心",
    "光之穹頂",
    "旗津老街",
    "墾丁森林遊樂區",
    "幾米公園",
    "太平山森林遊樂區",
    "鯉魚潭觀景台",
    "瑞穗溫泉",
  ],
};

/** Enough to reach markets and shopping streets with few Wikipedia pages. */
export const SHORTLIST_SIZE = 200;
/** Day trips further out keep their coverage score. */
export const SHORTLIST_RADIUS_KM = 40;
/**
 * Named areas scored besides the sights (ADR-0034), the best covered first:
 * around Tokyo over a thousand quarters have a Wikidata entry, nearly all
 * residential, and sharing SHORTLIST_SIZE would push real sights out.
 */
export const DISTRICT_SHORTLIST_SIZE = 40;
/**
 * Districts from administrative boundaries (ADR-0041) are listed apart, on
 * top of DISTRICT_SHORTLIST_SIZE (ADR-0042): around Seoul some 350 洞 have a
 * Wikidata entry, mostly residential, and in one list they pushed 大學路 out.
 * The 2026-12-24 scores' last boundary sight (大邱's 三德洞) ranked 30th.
 */
export const BOUNDARY_DISTRICT_SHORTLIST_SIZE = 30;
/**
 * Known buildings scored apart too (ADR-0043): their Wikipedia pages are as
 * many for a district office or a stadium as for 崇禮門, and sharing a list
 * would push either sights or districts out.
 */
export const LANDMARK_SHORTLIST_SIZE = 30;
/**
 * Two entries further apart than this are not one visit, whatever Claude
 * says: it sees names, not places, and marked same-named shrines 20 km apart
 * as repeats. The real repeats of the 2026-12-17 file (江戸城 and 皇居, 1.1 km)
 * were all within 2 km.
 */
export const SAME_VISIT_MAX_KM = 2;

export interface SightScore {
  /** 1 to 10. */
  score: number;
  /** The OSM id of the entry this one repeats. */
  sameAs?: string;
  /** A district that is mainly an evening out (ADR-0035, nightDistricts.ts). */
  night?: true;
}

/** `s` without its repeat link, keeping the rest. */
function withoutRepeat(s: SightScore): SightScore {
  return { score: s.score, ...(s.night ? { night: true } : {}) };
}

export const SightScoresReplySchema = z.object({
  places: z.array(
    z.object({
      n: z.number().int(),
      score: z.number().int(),
      sameAs: z.number().int().nullable(),
    }),
  ),
});
export type SightScoresReply = z.infer<typeof SightScoresReplySchema>;

/** How much is known about a place without a Wikidata entry. */
const detailOf = (p: PackagedPlace) =>
  namesOf(p).length +
  (p.tags?.opening_hours ? 1 : 0) +
  (p.tags?.website ? 1 : 0);

/**
 * The sights around `center` to score: the best covered ones first, then,
 * while the list isn't full, the ones without a Wikidata entry that most is
 * known about, so a city with few covered sights still gets its mislabelled
 * places marked down (ADR-0031). The best covered districts come on top
 * (DISTRICT_SHORTLIST_SIZE, ADR-0034), and the best covered boundary ones
 * apart from them (BOUNDARY_DISTRICT_SHORTLIST_SIZE, ADR-0042): only a score
 * makes one a sight. A district mapped as both a point and a boundary takes
 * one place on the list, not two: in Singapore nearly all are, and the
 * repeats pushed 克拉碼頭 out (#675). A known gallery is listed with the sights
 * before its score makes it one (#744). `always` are the names of ALWAYS_SCORED.
 * Returned in an order that gives nothing away.
 */
export function sightShortlist(
  places: readonly PackagedPlace[],
  center: LatLng,
  always: readonly string[] = [],
): PackagedPlace[] {
  const inReach = places.filter(
    (p) =>
      haversineKm(center.lat, center.lng, p.lat, p.lng) <= SHORTLIST_RADIUS_KM,
  );
  // A district scored before is a sight now; it is still listed as a district.
  const near = inReach.filter(
    (p) =>
      (isSight(p) || isKnownGallery(p)) &&
      !isFood(p) &&
      !isDistrict(p) &&
      !isLandmark(p),
  );
  const by = (key: (p: PackagedPlace) => number) => (list: PackagedPlace[]) =>
    list
      .map((p) => ({ p, s: key(p) }))
      .sort((a, b) => b.s - a.s || a.p.id.localeCompare(b.p.id))
      .map(({ p }) => p);
  // Of two entries for one item, the better named one is easier to judge.
  const known = by((p) => (p.sitelinks ?? 0) + namesOf(p).length / 1e4)(
    near.filter((p) => p.sitelinks),
  );
  const unknown = by(detailOf)(near.filter((p) => !p.sitelinks));
  const alwaysNames = new Set(always.map(foldName));
  const isAlways = (p: PackagedPlace) => alwaysNames.has(foldName(p.name));
  const candidates = withoutDuplicates([...known, ...unknown]);
  const sights = [
    ...candidates.filter((p) => !isAlways(p)).slice(0, SHORTLIST_SIZE),
    ...candidates.filter(isAlways),
  ];
  // A district's wikidata tag is gone when it named something else
  // (ADR-0030); its sitelinks went with it.
  const covered = by((p) => p.sitelinks ?? 0)(
    inReach.filter((p) => isDistrict(p) && p.tags?.wikidata && p.sitelinks),
  );
  const districts = [
    ...withoutDuplicates(covered.filter((p) => !isBoundaryDistrict(p))).slice(
      0,
      DISTRICT_SHORTLIST_SIZE,
    ),
    ...withoutDuplicates(covered.filter(isBoundaryDistrict)).slice(
      0,
      BOUNDARY_DISTRICT_SHORTLIST_SIZE,
    ),
  ];
  const landmarks = by((p) => p.sitelinks ?? 0)(
    inReach.filter((p) => isLandmark(p) && p.tags?.wikidata && p.sitelinks),
  ).slice(0, LANDMARK_SHORTLIST_SIZE);
  return [...sights, ...districts, ...landmarks].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
}

export const SIGHT_SCORES_SYSTEM = `你是熟悉日本與韓國的旅遊編輯。使用者訊息裡有一個城市和一份編號的地點清單。請替每個地點評分：第一次到這個城市的一般台灣旅客，有多值得專程去？

評分（整數 1～10）：
- 10：幾乎每位第一次來的旅客都會去的代表景點
- 7～9：熱門，多數行程會排進去
- 4～6：有特定興趣或剛好在附近才去
- 1～3：很少旅客專程去，或不是可以參觀的地點（事件現場、已不存在、一般設施、夜店、樣品屋）

規則：
- 依旅客實際造訪的熱門程度評分，不是依歷史地位、建築價值或百科知名度。宗教場所用同一個標準，只看旅客會不會專程去
- 把分數拉開：10 分最多 12 個，7 分以上最多 40 個；小城市的代表景點少，就給得更少
- 類別是 district 的是一個地區的名稱：依旅客會不會專程去那一區走走、逛街評分，例如熱門的商圈、老街區；一般住宅區、行政區給 1～3 分
- 類別是 building 的是一棟建築：依旅客會不會專程去看評分，例如古蹟城門、知名建築；政府機關、辦公大樓、銀行、機場、體育館給 1～3 分
- 清單裡有兩筆其實是同一個參觀地點（例如同一處的今名與舊名）時，較少用的那一筆在 sameAs 填另一筆的編號；其他填 null。只是相鄰，或一個在另一個裡面但會分開參觀的，不算同一個
- 每個編號都要回答一次，不可以新增清單以外的編號；不認得的地點給低分
${UNTRUSTED_INPUT_RULE}`;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * A shortlist line names at most this many: one item can have a dozen
 * entries (a park and its sections), and a few names identify it.
 */
const MAX_NAMES_PER_LINE = 5;

/**
 * Every name the entries of one Wikidata item go by. The shortlist keeps one
 * entry per item, and it may be a part: 明治神宮's was 「本殿」, which Claude
 * scored 2 without knowing whose hall it is.
 */
export function namesByItem(
  places: readonly PackagedPlace[],
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const p of places) {
    const item = p.tags?.wikidata;
    if (!item) continue;
    out.set(item, [...(out.get(item) ?? []), displayNameOf(p), ...namesOf(p)]);
  }
  return out;
}

/**
 * OpenStreetMap's own names and kind only (R7: all of it in the user
 * message). `itemNames` (namesByItem) adds the names of the item's other
 * entries.
 */
export function sightScoresPrompt(
  city: string,
  shortlist: readonly PackagedPlace[],
  itemNames: ReadonlyMap<string, readonly string[]> = new Map(),
): string {
  const lines = shortlist.map((p, i) => {
    const names = [
      ...new Set(
        [
          displayNameOf(p),
          ...namesOf(p),
          ...(itemNames.get(p.tags?.wikidata ?? "") ?? []),
        ].map(oneLine),
      ),
    ].slice(0, MAX_NAMES_PER_LINE);
    const kind = isLandmark(p)
      ? "building"
      : (placeTypesOf(p)[0] ?? Object.values(p.kind)[0] ?? "");
    return `${i + 1}. ${names.join(" / ")} (${kind})`;
  });
  return `城市與地點清單：\n${wrapUntrusted(`${city}\n${lines.join("\n")}`)}`;
}

/**
 * A repeat must point at an entry that stays: two entries naming each other,
 * or a chain, would otherwise drop the sight altogether.
 */
function withSoundRepeats(
  scores: Map<string, SightScore>,
): Map<string, SightScore> {
  for (const [id, s] of scores) {
    if (s.sameAs && (!scores.has(s.sameAs) || scores.get(s.sameAs)?.sameAs))
      scores.set(id, withoutRepeat(s));
  }
  return scores;
}

/** Keeps only answers about the list, by OSM id; a place left out keeps its coverage score. */
export function readSightScores(
  shortlist: readonly PackagedPlace[],
  reply: SightScoresReply,
): Map<string, SightScore> {
  const idOf = (n: number | null) =>
    n === null ? undefined : shortlist[n - 1]?.id;
  const scores = new Map<string, SightScore>();
  for (const { n, score, sameAs } of reply.places) {
    const id = idOf(n);
    if (!id || scores.has(id)) continue;
    const twin = idOf(sameAs);
    scores.set(id, {
      score: Math.min(10, Math.max(1, score)),
      ...(twin && twin !== id ? { sameAs: twin } : {}),
    });
  }
  return withSoundRepeats(scores);
}

/**
 * Moves a repeat link to the best covered entry when the one Claude kept is a
 * poor stand-in (#608): it has no Chinese name (a bare second entry of
 * 普吉大佛), or only names the area around the sight (大鞦韆區). Otherwise
 * Claude's choice stands however well covered the other is: its names are the
 * ones travelers know (出島, not 出島荷蘭商館跡; the user's call, 2026-12-26).
 * The entry kept takes the higher score of
 * the two and the night mark, which was asked with the first one in mind.
 * Claude's choice stands when the better covered entry would not be a sight
 * (a museum's building outline), or is too far from another of the repeats.
 */
function withBestCoveredKept(
  scores: Map<string, SightScore>,
  byId: ReadonlyMap<string, PackagedPlace>,
): Map<string, SightScore> {
  const repeatsOf = new Map<string, string[]>();
  for (const [id, { sameAs }] of scores)
    if (sameAs) repeatsOf.set(sameAs, [...(repeatsOf.get(sameAs) ?? []), id]);
  const coverage = (id: string) => byId.get(id)?.sitelinks ?? 0;

  for (const [keptId, repeats] of repeatsOf) {
    const kept = scores.get(keptId)!;
    const keptPlace = byId.get(keptId)!;
    const group = [keptId, ...repeats].map((id) => byId.get(id)!);
    const scoreIfKept = (id: string): SightScore => ({
      score: Math.max(kept.score, scores.get(id)!.score),
      ...(kept.night ? { night: true } : {}),
    });
    const [best] = repeats
      .filter((id) => {
        const p = byId.get(id)!;
        return (
          coverage(id) > coverage(keptId) &&
          (!keptPlace.zh || (isDistrict(keptPlace) && !isDistrict(p))) &&
          isSight({ ...p, ...scoreIfKept(id) }) &&
          group.every(
            (q) => haversineKm(p.lat, p.lng, q.lat, q.lng) <= SAME_VISIT_MAX_KM,
          )
        );
      })
      .sort((a, b) => coverage(b) - coverage(a) || a.localeCompare(b));
    if (!best) continue;
    const bestScore = scoreIfKept(best);
    for (const { id } of group)
      scores.set(id, { ...scores.get(id)!, sameAs: best });
    scores.set(best, bestScore);
  }
  return scores;
}

/** One city's scores, as kept between runs. */
export interface CityScores {
  center: LatLng;
  scores: Record<string, SightScore>;
}

/**
 * Every city's scores as one map: a place on several cities' lists takes the
 * score of the city whose centre is nearest (ADR-0031). Places no longer in
 * the file are dropped, and so is a repeat further than SAME_VISIT_MAX_KM
 * from the entry it names. Of the entries of one visit, the best covered one
 * stays (withBestCoveredKept).
 */
export function mergeCityScores(
  places: readonly PackagedPlace[],
  cities: readonly CityScores[],
): Map<string, SightScore> {
  const byId = new Map(places.map((p) => [p.id, p]));
  const best = new Map<string, { km: number; score: SightScore }>();
  for (const { center, scores } of cities) {
    for (const [id, score] of Object.entries(scores)) {
      const p = byId.get(id);
      if (!p) continue;
      const km = haversineKm(center.lat, center.lng, p.lat, p.lng);
      const held = best.get(id);
      if (!held || km < held.km) best.set(id, { km, score });
    }
  }
  const merged = new Map<string, SightScore>();
  for (const [id, { score }] of best) {
    const p = byId.get(id)!;
    const twin = score.sameAs ? byId.get(score.sameAs) : undefined;
    const near =
      twin &&
      haversineKm(p.lat, p.lng, twin.lat, twin.lng) <= SAME_VISIT_MAX_KM;
    merged.set(id, near ? score : withoutRepeat(score));
  }
  return withBestCoveredKept(withSoundRepeats(merged), byId);
}

/**
 * The places with `scores` written in, replacing any from before. Other
 * entries for a scored Wikidata item share its score and night mark; a
 * repeat (sameAs) stays only on the entry Claude named.
 */
export function applySightScores(
  places: readonly PackagedPlace[],
  scores: ReadonlyMap<string, SightScore>,
): PackagedPlace[] {
  const byItem = new Map<string, SightScore>();
  for (const p of places) {
    const s = scores.get(p.id);
    const item = p.tags?.wikidata;
    if (s && !s.sameAs && item && !byItem.has(item)) byItem.set(item, s);
  }
  return places.map((p) => {
    const rest = { ...p };
    delete rest.score;
    delete rest.night;
    delete rest.sameAs;
    const own = scores.get(p.id) ?? byItem.get(p.tags?.wikidata ?? "");
    if (!own) return rest;
    return {
      ...rest,
      score: own.score,
      ...(own.night ? { night: true as const } : {}),
      ...(own.sameAs ? { sameAs: own.sameAs } : {}),
    };
  });
}

/** The cities of SCORED_CITIES the file has, and the names it lacks. */
export function scoredCitiesIn(
  country: string,
  cities: readonly PackagedCity[],
): { found: { name: string; city: PackagedCity }[]; missing: string[] } {
  const found: { name: string; city: PackagedCity }[] = [];
  const missing: string[] = [];
  for (const name of SCORED_CITIES[country] ?? []) {
    const city = findCity(cities, name);
    if (city) found.push({ name, city });
    else missing.push(name);
  }
  return { found, missing };
}
