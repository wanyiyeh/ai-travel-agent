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
    topic: "chat-place-options",
    round: "card",
    archived: true,
    title: "聊天的計畫卡：選地點與「其他」",
    question: "旅客怎麼在窄窄的聊天卡片裡比較、改選或重找地點？（#674）",
    variants: [
      {
        id: "list",
        label: "清單",
        hypothesis:
          "一個框、一列一個，每列都看得到種類與營業；「其他」是最後一列。適合逐項比較。",
      },
      {
        id: "focus",
        label: "選中的展開",
        hypothesis:
          "選中的那個多顯示介紹，其他維持精簡；沒有外框，畫面較輕，但要點了才看得到介紹。",
      },
      {
        id: "chips",
        label: "名稱標籤",
        hypothesis:
          "只排名稱，細節共用下面一行；最省高度，但要一個一個點才能比較。",
      },
    ],
  },
  {
    topic: "destination-first",
    round: "pick",
    archived: true,
    title: "新流程：目的地、挑選、確認",
    question:
      "推薦的地方怎麼分組，旅客最快挑到想去的？（#805，其餘三個版本相同）",
    variants: [
      {
        id: "sections",
        label: "分類分段",
        hypothesis:
          "經典、美食街區、當季、近郊各一段，先露三個；一眼看到有哪些玩法，但頁面最長。",
      },
      {
        id: "tabs",
        label: "分類切換",
        hypothesis: "一份短清單加分類切換；最省高度，但要切換才看得到其他類。",
      },
      {
        id: "areas",
        label: "依區域",
        hypothesis:
          "同一區放一起，說明會盡量排同一天；幫不熟的人建立方位感，但要先知道區名才有感覺。",
      },
    ],
  },
];

export function findRound(topic: string, round: string) {
  return rounds.find((r) => r.topic === topic && r.round === round);
}
