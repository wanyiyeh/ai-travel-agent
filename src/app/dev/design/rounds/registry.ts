// Metadata for every comparison round. Plain data only (no components), so the
// manifest route and scripts/design-check.mjs can read it.
// Components live in variants.tsx under the key "<topic>/<round>/<id>".

export type Variant = {
  id: string;
  label: string;
  /** One sentence: what this variant is testing. */
  hypothesis: string;
  /** Preference-library rules it follows or deliberately breaks. */
  prefs?: string[];
  /**
   * Structure rounds: how each walkthrough task (Round.tasks id) is done on
   * desktop and on mobile — steps, switches, whether everything needed is on
   * one screen. Written after actually walking through the variant. Scoring
   * rules are in _kit/walk-score.ts.
   */
  walk?: Record<string, { desktop: WalkStep; mobile: WalkStep }>;
  /** Structure rounds: task ids directly visible on mobile vs collapsed/moved down. */
  mobile?: { visible: string[]; collapsed: string[] };
  /** Structure principles this variant departs from, and which exception applies. */
  deviations?: Deviation[];
};

/**
 * A walkthrough task's importance. "key" is a key path: the task the page
 * exists for. Mirrors the "重要性" column of brief.md.
 */
export type Importance = "key" | "common" | "rare";

/** A walkthrough task from brief.md (the starred ones). */
export type Task = {
  id: string;
  label: string;
  importance: Importance;
  /**
   * "user": the user named it a key path. "claude": derived from frequency in
   * brief.md (every visit → key, often → common, sometimes → rare).
   */
  importanceBy: "user" | "claude";
};

/** One task on one device, as actually walked through. */
export type WalkStep = {
  /**
   * Each click, toggle, expand, dropdown pick or scroll past the first screen
   * counts as 1. null: cannot be done, or the state is not handled.
   */
  steps: number | null;
  /**
   * Few steps, but the user must compare by eye or the needed information is
   * incomplete. Scored as one extra step.
   */
  hard?: boolean;
  note: string;
};

/**
 * violation: breaks a principle with no valid exception.
 * exception: departs from a principle, but a listed exception applies.
 * deferred: not done in the grey prototype, to be added when finalizing.
 */
export type Deviation = {
  level: "violation" | "exception" | "deferred";
  text: string;
};

export type Round = {
  topic: string;
  round: string;
  title: string;
  /** The one question this round answers. */
  question: string;
  /** Structure rounds: the walkthrough tasks every variant is compared on. */
  tasks?: Task[];
  variants: Variant[];
  /**
   * Reviewed: the user has seen it and given feedback. The index lists it
   * under 封存 instead of with the rounds still waiting for a look.
   */
  archived?: boolean;
  /**
   * Finalized: screenshots of every variant at every width are kept as the
   * visual-regression baseline (npm run design:regress). Exploration rounds
   * change daily, so only set this once a round is decided.
   */
  baseline?: boolean;
  /** Only these frame widths (e.g. [375] for a phone-only round); all of WIDTHS when left out. */
  widths?: number[];
};

export const WIDTHS = [
  { width: 1280, height: 800, label: "桌機 1280" },
  { width: 768, height: 1024, label: "平板 768" },
  { width: 375, height: 812, label: "手機 375" },
] as const;

export const rounds: Round[] = [
  {
    topic: "demo",
    round: "kit",
    baseline: true,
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
    topic: "itinerary",
    round: "detail-add-stop",
    archived: true,
    title: "用名稱加景點（使用者故事 2.6）",
    question:
      "票券上要怎麼直接用名稱加景點，又分得清「我自己加」和「請 AI 推薦」？",
    variants: [
      {
        id: "inline",
        label: "最後一列就地輸入",
        hypothesis:
          "票券最後一列安靜的「＋ 加景點」點開就變成輸入框，下面另放一顆小的「問 AI」chip，夠不夠讓人一眼分清直接加入和問 AI。",
      },
      {
        id: "between",
        label: "插在兩站之間",
        hypothesis:
          "能在兩個項目之間的線上直接插入，會不會比只能加在最後更符合排行程的想法。",
      },
      {
        id: "composer",
        label: "浮動輸入框分兩種模式",
        hypothesis:
          "一個入口、用「搜尋地點／請 AI 推薦」分段切換兩種模式，會不會比兩個分開的入口更清楚。",
      },
      {
        id: "suggest-first",
        label: "先看附近建議",
        hypothesis:
          "先擺出兩、三張附近的建議卡片、旁邊附名稱搜尋，邊看邊加會不會比只有空白輸入框更容易下手。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-guest",
    archived: true,
    title: "訪客知道行程會過期（使用者故事 7.1）",
    question:
      "過期提醒放在哪裡，才會被看到又不擋編輯？（網址加 ?hours=1 看剩不到 2 小時的樣子）",
    variants: [
      {
        id: "below-title",
        label: "標題下一行",
        hypothesis:
          "把過期時間當成行程的一項事實，像日期一樣安靜地寫在標題下，看得到又不搶票券。",
      },
      {
        id: "top-bar",
        label: "頂端橫條",
        hypothesis:
          "全寬橫條最不會被錯過，可以收成標題下的小 chip，讓不想被打擾的人保有版面、倒數仍看得到。",
      },
      {
        id: "panel-status",
        label: "右欄狀態",
        hypothesis:
          "過期是「行程狀態」的一部分，和預算放在一起最自然，又完全不碰行程本身。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-mobile-actions",
    archived: true,
    title: "手機的刪除與移到別天",
    question:
      "手機沒有 hover、只能拖拉時，刪除和移到別天要用哪種點擊方式？（桌機維持原樣，請用 375 寬看）",
    variants: [
      {
        id: "action-sheet",
        label: "底部動作面板",
        hypothesis:
          "手機上點項目就從底部拉出看詳情、移到別天、請 AI 調整、刪除；選天與詳情是同一面板的第二步，拇指不必離開畫面下方。",
      },
      {
        id: "row-menu",
        label: "每列 ⋯ 選單",
        hypothesis:
          "手機每列多一個 ⋯（「移到另一天」是子選單），點列本身仍是看詳情，讓「點列」在桌機和手機意思一致。",
      },
      {
        id: "inline-tray",
        label: "列下動作列",
        hypothesis:
          "點項目後在它正下方、票券裡面展開 2×2 按鈕；不浮在頁面上，動作就貼在它作用的東西旁邊。",
      },
      {
        id: "select-mode",
        label: "選取模式（批次）",
        hypothesis:
          "標題下的「選取」開關讓每列可以勾選，底部工具列一次移動或刪除多項，測試批次操作值不值得多一個模式。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-candidates",
    archived: true,
    title: "換景點、餐廳、住宿的候選清單（使用者故事 2.4、2.10、2.11）",
    question:
      "候選清單放在哪裡、長什麼樣，才能邊挑邊判斷順不順路？（hover 一列按「換一個」；住宿從 ⋯ 選單打開）",
    variants: [
      {
        id: "inline",
        label: "列內展開",
        hypothesis:
          "候選直接展開在那一列底下，前後的行程一直看得到，最容易判斷換了順不順路。",
      },
      {
        id: "drawer",
        label: "右側抽屜",
        hypothesis:
          "候選放在右欄（手機是底部面板），票券保持完整、被換的那列加框標出，看候選時不會擠到行程。",
      },
      {
        id: "popover",
        label: "列旁小清單",
        hypothesis:
          "跟住宿資訊卡同款的小清單掛在那一列旁邊，不改動版面、可以只用鍵盤挑，最快換完。",
      },
      {
        id: "chat",
        label: "在對話裡挑",
        hypothesis:
          "候選卡片直接出現在 AI 對話裡，自己挑跟請 AI 縮小範圍（近一點、便宜一點）在同一處完成，不必切換。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "converge",
    archived: true,
    title: "收斂：修正檢查警告＋併入各輪選擇",
    question:
      "跟原本的票券版比，收斂版好在哪、差在哪？（手機請用 375 寬看直式票券與 ⋯ 動作面板）",
    variants: [
      {
        id: "base",
        label: "原版",
        hypothesis: "原本的票券 mockup，沒有任何更動，當作對照。",
      },
      {
        id: "merged",
        label: "收斂版",
        hypothesis:
          "修掉原版的對比、巢狀按鈕、點擊範圍、字重與列表結構問題；手機票券改直式、列上固定 ⋯ 開動作面板；併入頂端訪客橫條與先看附近建議的加景點。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-candidates-merged",
    archived: true,
    title: "候選清單（套在收斂版上）",
    question:
      "入口改成桌機 hover 時「⇄ 換一個」和「✦ 請 AI 調整」並排、手機從 ⋯ 面板進入後，四種候選清單哪一種最好用？",
    variants: [
      {
        id: "inline",
        label: "列內展開",
        hypothesis:
          "候選直接展開在那一列底下，前後的行程一直看得到，最容易判斷換了順不順路。",
      },
      {
        id: "drawer",
        label: "右側抽屜",
        hypothesis:
          "候選放在右欄（手機是底部面板），票券保持完整、被換的那列加框標出，看候選時不會擠到行程。",
      },
      {
        id: "popover",
        label: "列旁小清單",
        hypothesis:
          "跟住宿資訊卡同款的小清單掛在那一列旁邊，不改動版面、可以只用鍵盤挑，最快換完。",
      },
      {
        id: "chat",
        label: "在對話裡挑",
        hypothesis:
          "候選卡片直接出現在 AI 對話裡，自己挑跟請 AI 縮小範圍（近一點、便宜一點）在同一處完成，不必切換。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "converge-2",
    title: "收斂優化版",
    question:
      "第一版收斂的意見改完了嗎？手機（375 寬）：訪客提示、標題列、票券頂部、AI 調整面板；桌機：候選清單的 AI 入口。",
    variants: [
      {
        id: "previous",
        label: "第一版收斂",
        hypothesis: "上一輪的收斂版，當作對照。",
      },
      {
        id: "refined",
        label: "優化版",
        hypothesis:
          "手機：訪客提示一行（14px）、拿掉全部天數／單日、⋯ 在標題右邊、票頭是「小字列＋價格」加標題、圖示按鈕縮成 32px 圓、AI 調整用底部面板、預算與 AI 用咖啡色膠囊打開。全部寬度：拿掉停留時間；候選清單列內展開，「描述想找的地方」就地開 AI 輸入框。第三次意見（手機與平板）：面板蓋在膠囊上、換一個／換一間改成全寬底部面板、送出後膠囊顯示「思考中」、日期列跟著捲動標示目前的天、底部留白縮小、票頭加高。第四次：平板的列也用常駐 ⋯ 與動作面板、日期列不顯示捲軸、膠囊思考中與有新回覆同寬（紅點）、訪客提示收起後只在標題旁留警告圖示；預算改在標題下一行開面板、手機票券的當天花費收到票尾；顏色改讀設計系統 token，分類色調飽和一點。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-color",
    archived: true,
    title: "加一點顏色（套在優化版上）",
    question:
      "只用頁面已有的三個分類色（景點綠、餐點琥珀、交通藍），哪一種上色方式讓畫面不只咖啡色、又不變亂？前三款的顏色都在傳達資訊，第四款是純裝飾。",
    variants: [
      {
        id: "kinds",
        label: "類別上色",
        hypothesis:
          "類別字變成淡底色小標籤，票頭標題下多一條細細的組成條（景點／用餐／交通各佔多少時間）：一眼看出這天以什麼為主。",
        prefs: [
          "顏色少，強調色只用在有意義的地方",
          "摘要資訊簡約、不靠 badge（刻意試：小標籤只用在類別）",
        ],
      },
      {
        id: "weather",
        label: "天氣",
        hypothesis:
          "加入新資訊：每天的天氣與氣溫（晴用琥珀、雨用藍），日期列也帶小天氣圖示；下雨又排了戶外景點時，用藍色淡底提示。顏色跟著天氣的意義走。",
        prefs: ["圖示少而有用，不當裝飾", "裝飾要傳達內容"],
      },
      {
        id: "transit",
        label: "移動用藍色",
        hypothesis:
          "所有「怎麼移動」的資訊都用交通藍：票頭寫當天移動多久、換城市那天標飛機、項目之間的交通文字也是藍色。看得出哪天最趕。",
        prefs: ["項目之間的附屬資訊 hover 才出現（不變：只改顏色）"],
      },
      {
        id: "stamp",
        label: "郵戳（純裝飾）",
        hypothesis:
          "每張票券右下角蓋一個淡淡的郵戳（巴黎藍、比薩綠，寫城市與日期），像真的票根被蓋過章；不加任何新資訊，只增加溫度。",
        prefs: ["裝飾要傳達內容（刻意試反例：使用者允許一款純裝飾）"],
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-ticket-head",
    archived: true,
    title: "手機票券上方的排法",
    widths: [375],
    question:
      "第幾天、日期、城市、當天花費、標題都要留著，哪一種排法最清楚、最平衡？（只看手機 375，畫面只有一張票）",
    variants: [
      {
        id: "current",
        label: "現況（加高）",
        hypothesis:
          "優化版目前的排法，只把上下留白加大：小字列行尾放金額，當作對照。",
      },
      {
        id: "total-under",
        label: "金額移到第三行",
        hypothesis:
          "小字列只留第幾天與日期，標題下面多一行「巴黎・預估 NT$」：金額不再擠在第一行，但多了一行高度。",
      },
      {
        id: "title-first",
        label: "標題在前",
        hypothesis:
          "標題放第一行當主角，所有事實排成標題下一行安靜的小字，金額用主要文字色收尾。",
      },
      {
        id: "title-total",
        label: "金額與標題同列",
        hypothesis:
          "金額和標題放在同一行的兩端（像桌機版總額對齊價格欄），⋯ 移到小字列右邊：左右重量平衡。",
      },
      {
        id: "split",
        label: "上下兩行夾標題",
        hypothesis:
          "上面一行是「何時」（第幾天、日期、⋯），下面一行是「哪裡、多少」（城市在左、金額在右），標題夾在中間：每行只做一件事。",
      },
      {
        id: "receipt",
        label: "金額收到票尾",
        hypothesis:
          "票頭只留何時、哪裡與標題；當天花費像收據合計放在票券最下面、項目之後：在加總的位置看總數。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-budget",
    archived: true,
    title: "手機與平板的預算放哪裡（套在優化版上）",
    question:
      "預算不放在聊天室後（膠囊只開 AI 對話），放在哪裡最直覺、又不打擾看行程？請用 375 與 768 看；桌機維持右欄不變。",
    variants: [
      {
        id: "title-line",
        label: "標題下一行",
        hypothesis:
          "行程標題下面多一行「預估每人 NT$ ⌄」，點了就地展開每天明細與「請 AI 調整預算」：跟日期、人數這些整趟資訊放在一起。",
      },
      {
        id: "header-chip",
        label: "頁首右上的金額",
        hypothesis:
          "每人金額放在頁首右上、⋯ 旁邊（兩行小字：金額、每人預估），點了從底部打開預算面板：一進頁面就看到總數，明細要時才出現。",
      },
      {
        id: "strip-end",
        label: "日期列最後一格",
        hypothesis:
          "預算是黏在上方的日期列最後一格（外框樣式，跟天數分開），捲到哪裡都點得到，點了開預算面板。",
      },
      {
        id: "receipt",
        label: "行程最後的結算",
        hypothesis:
          "最後一張票之後放一張「整趟預估花費」結算單（每天一行、每人與總計）；標題下一行「預估每人・看明細」可直接跳過去。",
      },
    ],
  },
  {
    topic: "itinerary",
    round: "detail-phone-chat",
    archived: true,
    title: "手機聊天室（套在優化版上）",
    question:
      "手機上預算與 AI 對話要放在哪、怎麼打開，才不會藏在頁面最下面？（請用 375 寬看）",
    variants: [
      {
        id: "bar",
        label: "底部常駐輸入列",
        hypothesis:
          "輸入列一直在畫面底部，點了展開接近全螢幕的對話；AI 隨時可用，適合常用的助理（PatternFly、Agentman 的做法）。",
      },
      {
        id: "pill",
        label: "浮動膠囊",
        hypothesis:
          "底部中間一顆小膠囊，點了展開半屏對話，還看得到上半部的行程；比輸入列安靜（Gemini 在測的做法）。",
      },
      {
        id: "fab",
        label: "右下圓形按鈕",
        hypothesis:
          "右下角一顆圓鈕，有新回覆時加紅點，點了開四分之三高的對話；最不佔版面，適合偶爾用（客服小工具常見）。",
      },
      {
        id: "tabs",
        label: "底部分頁",
        hypothesis:
          "底部兩個分頁「行程｜預算與 AI」，聊天是獨立的一頁；切換最明確，但看對話時看不到行程。",
      },
    ],
  },
];

/** The frame widths a round is shown and checked at. */
export function widthsOf(round: Pick<Round, "widths">) {
  return WIDTHS.filter((w) => !round.widths || round.widths.includes(w.width));
}

export function findRound(topic: string, round: string) {
  return rounds.find((r) => r.topic === topic && r.round === round);
}
