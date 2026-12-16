import type { Round } from "./_kit/types";

// Every comparison round, oldest first. Plain data only; components live in
// variants.tsx under the key "<topic>/<round>/<id>".

export const rounds: Round[] = [
  {
    topic: "demo",
    round: "kit",
    baseline: true,
    archived: true,
    title: "比較頁自我測試",
    question: "design-check 能不能抓到 RWD 問題？",
    tasks: [
      {
        id: "top",
        label: "看排名最前面的歌",
        importance: "key",
        importanceBy: "user",
      },
      {
        id: "find",
        label: "找某一首歌的名次",
        importance: "common",
        importanceBy: "claude",
      },
    ],
    variants: [
      {
        id: "ok",
        label: "正常",
        hypothesis: "會依寬度換欄數，檢查應該沒有 RWD 警告。",
        walk: {
          top: {
            desktop: { steps: 0, note: "首屏三欄" },
            mobile: { steps: 0, note: "首屏一欄" },
          },
          find: {
            desktop: { steps: 0, note: "六首都在首屏" },
            mobile: { steps: 1, note: "捲動 1 次" },
          },
        },
        mobile: { visible: ["top", "find"], collapsed: [] },
      },
      {
        id: "broken",
        label: "壞掉的示範",
        hypothesis: "寫死寬度、太小的按鈕，檢查應該要抓到。",
        walk: {
          top: {
            desktop: { steps: 0, hard: true, note: "名稱被截斷" },
            mobile: { steps: 1, hard: true, note: "要橫向捲動" },
          },
          find: {
            desktop: { steps: 0, note: "首屏" },
            mobile: { steps: null, note: "做不到（示範用）" },
          },
        },
        mobile: { visible: ["top"], collapsed: ["find"] },
        deviations: [
          {
            level: "violation",
            text: "第 8 條：手機上「找名次」做不到（示範用）",
          },
        ],
      },
    ],
  },
];

export function findRound(topic: string, round: string) {
  return rounds.find((r) => r.topic === topic && r.round === round);
}
