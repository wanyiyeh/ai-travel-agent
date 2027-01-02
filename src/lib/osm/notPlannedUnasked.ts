// #745: sights a trip never adds by itself, by OSM id. A low score doesn't
// keep a place out when little else is near: two village churches filled a
// day around 聖貝亞圖斯洞. The traveler can still name one. Named one by one,
// and read when a trip reads the place, so a new one needs no new place file.

interface Exclusion {
  /** For a reader; the OSM id is what counts. */
  name: string;
  reason: string;
}

const VILLAGE_CHURCH_REASON =
  "A village church, 90 m from another one; no reason to go up there for it";

export const NOT_PLANNED_UNASKED: Readonly<Record<string, Exclusion>> = {
  w309649979: { name: "Kirche Beatenberg", reason: VILLAGE_CHURCH_REASON },
  w309649973: { name: "Kirche St. Beat", reason: VILLAGE_CHURCH_REASON },
  n436629041: {
    name: "Esel",
    reason: "A summit of Pilatus 40 m from 皮拉圖斯山 (n11184000039)",
  },
  // Not in coveredSights.ts: in winter, with that railway closed, it would
  // come back as a stop nobody can get to.
  n474774710: {
    name: "Oberberghorn",
    reason: "A walk from 徐尼格觀景台 (n6037884622), reached by its railway",
  },
  w1163063399: {
    name: "Fernsehturm Uetliberg",
    reason:
      "A transmission tower normally closed to the public (https://de.wikipedia.org/wiki/Fernsehturm_Uetliberg); the lookout tower is w334161815",
  },
};

export const isPlannedOnlyWhenAsked = (p: { id: string }): boolean =>
  p.id in NOT_PLANNED_UNASKED;
