// PLAN-009 (#457): Claude scores the best covered sights of a city for a
// first-time visitor. Wikipedia coverage alone ranks a cathedral or a mosque
// above a popular market, and can't tell that 皇居 and 江戸城 are one visit.
// Claude only scores what's on the list; it can't add a place. Experimental:
// nothing on the production path imports this module (a test checks).

import { z } from "zod";

import {
  displayNameOf,
  googleTypesOf,
  type OsmPlace,
} from "@/lib/experimental/osmGoogleFetch";
import {
  isSight,
  sightScore,
  withoutDuplicates,
} from "@/lib/experimental/osmRanking";
import type { WikidataInfo } from "@/lib/experimental/wikidataSitelinks";
import { haversineKm } from "@/lib/geo";
import { generateObject } from "@/lib/llm";
import { mockSightScoresReply } from "@/lib/mockAi";
import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";

/** Enough to reach markets and shopping streets with few Wikipedia pages. */
export const SHORTLIST_SIZE = 200;
/** Day trips further out keep their coverage score. */
export const SHORTLIST_RADIUS_KM = 40;

export interface SightScore {
  /** 1 to 10. */
  score: number;
  /** The Wikidata id of the entry this one repeats. */
  sameAs?: string;
}
/** By Wikidata id, so every OSM entry for one item shares a score. */
export type SightScores = ReadonlyMap<string, SightScore>;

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

/** The best covered sights around `center`, in an order that gives nothing away. */
export function sightShortlist(
  places: OsmPlace[],
  info: ReadonlyMap<string, WikidataInfo>,
  center: { lat: number; lng: number },
): OsmPlace[] {
  const ranked = places
    .filter(
      (p) =>
        info.has(p.tags.wikidata ?? "") &&
        isSight(p) &&
        haversineKm(center.lat, center.lng, p.lat, p.lng) <=
          SHORTLIST_RADIUS_KM,
    )
    .map((p) => ({
      p,
      // Of two entries for one item, the better named one is easier to judge.
      s:
        sightScore(info.get(p.tags.wikidata)) +
        Object.keys(p.names).length / 1e4,
    }))
    .sort((a, b) => b.s - a.s || a.p.id.localeCompare(b.p.id))
    .map(({ p }) => p);
  return withoutDuplicates(ranked)
    .slice(0, SHORTLIST_SIZE)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const SIGHT_SCORES_SYSTEM = `你是熟悉日本與韓國的旅遊編輯。使用者訊息裡有一個城市和一份編號的地點清單。請替每個地點評分：第一次到這個城市、停留 5 天的一般台灣旅客，有多值得專程去？

評分（整數 1～10）：
- 10：幾乎每位第一次來的旅客都會去的代表景點
- 7～9：熱門，多數 5 天行程會排進去
- 4～6：有特定興趣或剛好在附近才去
- 1～3：很少旅客專程去，或不是可以參觀的地點（事件現場、已不存在、一般設施）

規則：
- 依旅客實際造訪的熱門程度評分，不是依歷史地位、建築價值或百科知名度。宗教場所用同一個標準，只看旅客會不會專程去
- 把分數拉開：10 分最多 12 個，7 分以上最多 40 個
- 清單裡有兩筆其實是同一個參觀地點（例如同一處的今名與舊名）時，較少用的那一筆在 sameAs 填另一筆的編號；其他填 null。只是相鄰，或一個在另一個裡面但會分開參觀的，不算同一個
- 每個編號都要回答一次，不可以新增清單以外的編號；不認得的地點給低分
${UNTRUSTED_INPUT_RULE}`;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** OpenStreetMap's own names and kind only. */
export function sightScoresPrompt(city: string, shortlist: OsmPlace[]): string {
  const lines = shortlist.map((p, i) => {
    const names = [displayNameOf(p), p.names.name, p.names["name:en"]]
      .filter(Boolean)
      .map(oneLine);
    return `${i + 1}. ${[...new Set(names)].join(" / ")} (${googleTypesOf(p)[0] ?? Object.values(p.kind)[0] ?? ""})`;
  });
  return `城市與地點清單：\n${wrapUntrusted(`${city}\n${lines.join("\n")}`)}`;
}

/** Keeps only answers about the list; a place left out keeps its coverage score. */
export function readSightScores(
  shortlist: OsmPlace[],
  reply: SightScoresReply,
): Map<string, SightScore> {
  const idOf = (n: number | null) =>
    n === null ? undefined : shortlist[n - 1]?.tags.wikidata;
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
  // Two entries naming each other, or a chain, would drop the sight
  // altogether: a repeat must point at an entry that stays.
  for (const [id, s] of scores) {
    if (s.sameAs && (!scores.has(s.sameAs) || scores.get(s.sameAs)?.sameAs))
      scores.set(id, { score: s.score });
  }
  return scores;
}

export async function scoreSights(
  city: string,
  shortlist: OsmPlace[],
): Promise<Map<string, SightScore>> {
  const reply = await generateObject({
    system: SIGHT_SCORES_SYSTEM,
    user: sightScoresPrompt(city, shortlist),
    schema: SightScoresReplySchema,
    effort: "medium",
    mock: () => mockSightScoresReply(shortlist.length),
  });
  return readSightScores(shortlist, reply);
}
