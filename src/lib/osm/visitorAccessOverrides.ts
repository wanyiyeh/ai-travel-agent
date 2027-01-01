// PLAN-020 (#684, ADR-0065): visitor access answers the user corrected after
// checking the review list of `npm run osm-access`. They win over Claude's,
// and an item here is not asked about again.

import type { VisitorAccess } from "./visitorAccess";

type Override = VisitorAccess & {
  /** For a reader; the Wikidata item is what counts. */
  name: string;
  reason: string;
};

export const VISITOR_ACCESS_OVERRIDES: Readonly<Record<string, Override>> = {
  Q21654302: {
    name: "ピナイサーラの滝",
    access: "no",
    closedMonths: [],
    reason: "Reached by kayak and a jungle walk, on a guided tour",
  },
  Q38266945: {
    name: "チビチリガマ",
    access: "no",
    closedMonths: [],
    reason: "A war memorial with a no-entry sign, not a cave to visit",
  },
  Q37814: {
    name: "竜頭滝",
    access: "yes",
    closedMonths: [],
    reason: "Open all year, two minutes from a bus stop",
  },
  Q1048234: {
    name: "上高地",
    access: "yes",
    closedMonths: [1, 2, 3, 12],
    reason: "Opens in mid-April; enclosedAreas.ts has the exact dates",
  },
  Q105317841: {
    name: "手宮洞窟",
    access: "yes",
    closedMonths: [1, 2, 3, 4, 11, 12],
    reason: "Its museum closes from early November to late April",
  },
  Q38154: {
    name: "洒水の滝",
    access: "yes",
    closedMonths: [],
    reason: "A new path and viewing deck opened in 2022",
  },
  Q55538580: {
    name: "高座の滝",
    access: "yes",
    closedMonths: [],
    reason: "Paved almost to the falls, 40 minutes on foot from 芦屋川 station",
  },
  Q11563734: {
    name: "湯滝",
    access: "yes",
    closedMonths: [],
    reason: "Viewing deck five minutes from a bus stop",
  },
  Q11378112: {
    name: "仙娥滝",
    access: "yes",
    closedMonths: [],
    reason: "A few minutes on foot from the bus stop or car park",
  },
};

/** The answers with the user's corrections in place of Claude's. */
export function withAccessOverrides(
  answers: ReadonlyMap<string, VisitorAccess>,
): Map<string, VisitorAccess> {
  const out = new Map(answers);
  for (const [item, { access, closedMonths }] of Object.entries(
    VISITOR_ACCESS_OVERRIDES,
  ))
    out.set(item, { access, closedMonths });
  return out;
}
