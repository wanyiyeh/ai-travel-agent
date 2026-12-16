// Shape of a comparison round. Plain data only (no components), so the manifest
// route, scripts/design-check.mjs and the visual-regression test can read it.
// Managed by the uiflow kit: change the template, then run /uiflow sync.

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
  /**
   * Set when the variant only exists in one theme. The frame keeps it, so the
   * header's light/dark switch does not change it.
   */
  theme?: "light" | "dark";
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
   * Only compare at these widths, when the variants are the same everywhere
   * else (e.g. [375] for a phone-only question). All of WIDTHS when left out.
   * Never set it on a "final" round.
   */
  widths?: readonly WidthValue[];
  /** Why the other widths are left out; shown on the board. */
  widthsReason?: string;
  /**
   * The user has seen it and decided. The index lists it under 封存 instead of
   * 比較中. Remove it to bring the round back.
   */
  archived?: boolean;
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

export type Width = (typeof WIDTHS)[number];
export type WidthValue = Width["width"];

/** The widths a round is compared, checked and baselined at. */
export function widthsOf(round: Round): Width[] {
  const { widths } = round;
  return WIDTHS.filter((w) => !widths || widths.includes(w.width));
}
