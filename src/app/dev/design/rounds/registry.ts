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
  {
    topic: "wanted-places",
    round: "form",
    archived: true,
    title: "表單：想去的地方、補滿或留白",
    question: "旅客怎麼填想去的地方、怎麼選空檔，最不費力又不會誤會？（#628）",
    variants: [
      {
        id: "chips",
        label: "標籤",
        hypothesis:
          "一格輸入，每加一個變成一個標籤；空檔是下面的小切換。適合邊想邊加。",
      },
      {
        id: "lines",
        label: "一行一個",
        hypothesis:
          "像備忘錄一行一個，刪改就是改文字；適合已經有清單、整段貼上。",
      },
      {
        id: "plan-first",
        label: "先問怎麼排",
        hypothesis:
          "把空檔的選擇變成第一個問題，選了要自己指定才出現輸入框；不指定的人幾乎不受影響。",
      },
    ],
  },
  {
    topic: "unplaced-wanted",
    round: "trip-page",
    title: "行程頁：還沒排進去",
    question:
      "旅客怎麼看到哪些地方沒排進去、為什麼，並自己加進某天或換掉景點？（#629）",
    variants: [
      {
        id: "list",
        label: "清單",
        hypothesis:
          "行程上方一張卡片，原因一眼看到；按「排進行程」就在那一列選哪天、加在最後或換掉誰。",
      },
      {
        id: "dialog",
        label: "一行加視窗",
        hypothesis:
          "平常只有一行「幾個還沒排進去」，不佔版面；查看與選位置都在視窗裡。",
      },
      {
        id: "on-days",
        label: "在行程上選",
        hypothesis:
          "先選地方，再直接在每天的行程上按「加在這天」或「換掉這個」，看得到前後是什麼。",
      },
    ],
  },
];

export function findRound(topic: string, round: string) {
  return rounds.find((r) => r.topic === topic && r.round === round);
}
