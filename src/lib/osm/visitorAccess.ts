// PLAN-020 (#679): Claude says whether an ordinary traveler can get to a
// natural sight (waterfall, lake, gorge, cave, cape, reserve). OpenStreetMap
// records what is there, rarely whether visitors can reach it, so these
// kinds need that evidence before a trip may use them on its own. One
// numbered list, one answer per number, like nightDistricts.ts.
// scripts/osm-access.ts asks about the scored cities (visitorAccessList.ts);
// scripts/eval-visitor-access.ts tests the prompt, and must pass again when
// the prompt or the model changes (ADR-0065). Pure: the scripts ask.

import { z } from "zod";

import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";

export interface AccessCandidate {
  /** OpenStreetMap's names for the place, the best known first. */
  names: readonly string[];
  /** What it is, in Chinese (瀑布). */
  kind: string;
  /** Where it is (富山縣): several places share a name. */
  area: string;
}

export const VISITOR_ACCESS_SYSTEM = `你是熟悉日本的旅遊編輯。使用者訊息裡有一份編號的自然景點清單，附上類型與所在地。請判斷沒有登山經驗的一般旅客到不到得了每個地點：

- access 填 "yes"：不需要登山裝備或登山經驗，靠大眾交通、開車、觀光纜車或整備好的短程步道就能抵達，看得到這個地點本身，而且當天可以往返
- access 填 "no"：要登山、溯溪、攀岩或在山上過夜才到得了，沒有整備好的步道，或是禁止進入
- access 填 "unsure"：不認得這個地點、可能跟同名的地方弄混，或沒有把握
- 地點有名、風景漂亮，或附近有熱門景點，都不代表到得了；要判斷的是清單上的地點本身
- 把到不了的地方說成 "yes" 會讓旅客遇到危險，比漏掉一個景點嚴重，所以沒有把握就填 "unsure"
- closedMonths 填通常整個月都到不了的月份（1 到 12 的數字，例如道路或纜車冬季停駛）；只是積雪、人少或部分設施休息不算；全年都到得了，或 access 不是 "yes"，就填空陣列
- 每個編號都要回答一次，不可以新增清單以外的編號
${UNTRUSTED_INPUT_RULE}`;

export const VisitorAccessReplySchema = z.object({
  places: z.array(
    z.object({
      n: z.number().int(),
      access: z.enum(["yes", "no", "unsure"]),
      closedMonths: z.array(z.number().int()),
    }),
  ),
});
export type VisitorAccessReply = z.infer<typeof VisitorAccessReplySchema>;

export interface VisitorAccess {
  access: "yes" | "no" | "unsure";
  /** Months it is usually closed, ascending; empty unless access is "yes". */
  closedMonths: number[];
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** Names, kinds and areas are data from outside: all in the user message (R7). */
export function visitorAccessPrompt(
  candidates: readonly AccessCandidate[],
): string {
  const lines = candidates.map(
    (c, i) =>
      `${i + 1}. ${c.names.map(oneLine).join(" / ")}（${oneLine(c.kind)}，${oneLine(c.area)}）`,
  );
  return `地點清單：\n${wrapUntrusted(lines.join("\n"))}`;
}

/**
 * One answer per candidate, in the list's order. A number that is missing or
 * answered twice counts as unsure: only a clear yes may put a place on a trip.
 */
export function readVisitorAccess(
  count: number,
  reply: VisitorAccessReply,
): VisitorAccess[] {
  return Array.from({ length: count }, (_, i) => {
    const answers = reply.places.filter((p) => p.n === i + 1);
    if (answers.length !== 1) return { access: "unsure", closedMonths: [] };
    const [{ access, closedMonths }] = answers;
    if (access !== "yes") return { access, closedMonths: [] };
    const months = [...new Set(closedMonths)]
      .filter((m) => m >= 1 && m <= 12)
      .sort((a, b) => a - b);
    return { access, closedMonths: months };
  });
}
