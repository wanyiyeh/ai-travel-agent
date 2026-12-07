// Walkthrough scoring: turns the step counts in registry.ts into a verdict, so
// the walkthrough table can say which variant has the shortest paths instead
// of leaving the user to add them up. Pure functions, no UI.
//
// Rules (shown on the board as well):
// - cost of a task = steps, +1 if marked hard; null steps = not done.
// - weighted cost = sum of cost × importance weight (key 3, common 2, rare 1).
// - ranking: fewer tasks not done first, then lower weighted cost.
// - per task, every variant with the lowest cost is "best" (ties all win).

import type { Importance, Round, Task, WalkStep } from "../registry";

export type Device = "desktop" | "mobile";

export const WEIGHT: Record<Importance, number> = {
  key: 3,
  common: 2,
  rare: 1,
};

export const IMPORTANCE_LABEL: Record<Importance, string> = {
  key: "關鍵",
  common: "常用",
  rare: "次要",
};

const ORDER: Record<Importance, number> = { key: 0, common: 1, rare: 2 };

/** Tasks ordered key → common → rare, keeping the registry order within a level. */
export function sortTasks(tasks: Task[]): Task[] {
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => ORDER[a.t.importance] - ORDER[b.t.importance] || a.i - b.i)
    .map(({ t }) => t);
}

export function cost(step: WalkStep | undefined): number | null {
  if (!step || step.steps === null) return null;
  return step.steps + (step.hard ? 1 : 0);
}

/** Variant ids with the lowest cost for this task; empty if fewer than two variants could do it. */
export function bestForTask(
  round: Round,
  taskId: string,
  device: Device,
): Set<string> {
  const costs = round.variants
    .map((v) => ({ id: v.id, c: cost(v.walk?.[taskId]?.[device]) }))
    .filter((x): x is { id: string; c: number } => x.c !== null);
  if (costs.length < 2) return new Set();
  const min = Math.min(...costs.map((x) => x.c));
  // Everyone tied → no winner worth highlighting.
  if (costs.every((x) => x.c === min)) return new Set();
  return new Set(costs.filter((x) => x.c === min).map((x) => x.id));
}

export type Total = {
  id: string;
  weighted: number;
  /** Weighted cost of key tasks only. */
  key: number;
  /** Tasks that cannot be done or were not walked. */
  missing: number;
  rank: number;
};

export function totals(round: Round, device: Device): Total[] {
  const tasks = round.tasks ?? [];
  const rows = round.variants.map((v) => {
    let weighted = 0;
    let key = 0;
    let missing = 0;
    for (const t of tasks) {
      const c = cost(v.walk?.[t.id]?.[device]);
      if (c === null) {
        missing += 1;
        continue;
      }
      weighted += c * WEIGHT[t.importance];
      if (t.importance === "key") key += c * WEIGHT.key;
    }
    return { id: v.id, weighted, key, missing };
  });
  const better = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    a.missing - b.missing || a.weighted - b.weighted;
  return rows.map((r) => ({
    ...r,
    rank: 1 + rows.filter((o) => better(o, r) < 0).length,
  }));
}
