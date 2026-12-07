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
   * Finalized: screenshots of every variant at every width are kept as the
   * visual-regression baseline (npm run design:regress). Exploration rounds
   * change daily, so only set this once a round is decided.
   */
  baseline?: boolean;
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
];

export function findRound(topic: string, round: string) {
  return rounds.find((r) => r.topic === topic && r.round === round);
}
