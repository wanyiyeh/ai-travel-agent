import type { PrismaClient } from "@prisma/client";

import { SESSION_NAMED_COUNTRIES } from "@/lib/experimental/nameBatches";
import { ownChineseName } from "@/lib/osm/ownChineseNames";
import { nameGroupOf, type NameTask } from "@/lib/experimental/osmNames";

import { loadAlwaysNamed } from "./osmNameScope";
import { loadWikidataItems, wikidataLinkOf } from "./osmWikidataLinks";

/** The places that must be listed, in `country` or in every country. */
async function loadAlwaysListed(
  db: PrismaClient,
  country?: string,
): Promise<string[]> {
  const ids: string[] = [];
  for (const c of SESSION_NAMED_COUNTRIES)
    if (country === undefined || country === c)
      ids.push(...(await loadAlwaysNamed(db, c)));
  return ids;
}

/**
 * Every packaged place without OSM's own Traditional name: the translation
 * list, and what a finished translation file is checked against before
 * packaging. Small shrines and neighbourhood parks without a Wikidata entry
 * are left out: packaged, but hardly ever picked, so not worth translating
 * (#472), unless a session-named country must name them anyway, such as a
 * highly scored park (loadAlwaysNamed, #716). A `wikidata` tag that names
 * something else than the place (ADR-0030) gives it no fame and no Chinese
 * hint, as in the packaged file.
 */
export async function loadNameTasks(
  db: PrismaClient,
  country?: string,
): Promise<NameTask[]> {
  const items = await loadWikidataItems(db);
  const always = await loadAlwaysListed(db, country);
  // Without a `leisure` tag the park test is NULL, so the filter also drops
  // historic sites without a Wikidata entry. Left so: Japan's and Korea's
  // lists are translated whole, and would grow by thousands (#716).
  const rows = await db.$queryRaw<
    (Omit<NameTask, "group"> & {
      categories: string[];
      wikidata: string | null;
      names: Record<string, string>;
    })[]
  >`
    SELECT p.id, p.country, p.categories,
      COALESCE(w.sitelinks, 0)::int AS sitelinks,
      p.names->>'name' AS name, COALESCE(p.names->>'name:en', '') AS name_en,
      COALESCE(p.names->>'name:zh', w.zh_hant, w.zh, '') AS zh_hint,
      CASE WHEN p.names ? 'name:zh' THEN 'osm'
           WHEN COALESCE(w.zh_hant, w.zh) IS NOT NULL THEN 'wikidata' ELSE '' END AS hint_source,
      p.lat, p.lng, p.tags->>'wikidata' AS wikidata, p.names
    FROM osm_place p LEFT JOIN osm_wikidata w ON w.id = p.tags->>'wikidata'
    WHERE (${country ?? null}::text IS NULL OR p.country = ${country ?? null})
      AND NOT p.names ?| ARRAY['name:zh-Hant', 'name:zh-TW', 'name:zh-HK']
      AND (p.id = ANY(${always}::text[])
        OR NOT (p.categories <@ '{sights,worship}' AND NOT p.tags ? 'wikidata'
          AND NOT p.kind ? 'tourism'
          AND (p.kind->>'leisure' IN ('park', 'garden') OR p.categories = '{worship}')))`;
  return rows.map(({ wikidata, categories, names, ...row }) => {
    const own = ownChineseName(names, row.country);
    const task: NameTask = {
      ...row,
      group: nameGroupOf(categories),
      ...(own ? { own_zh: own } : {}),
    };
    const link = wikidataLinkOf(
      { lat: task.lat, lng: task.lng, tags: wikidata ? { wikidata } : {} },
      items,
    );
    if (link.kind !== "rejected") return task;
    const fromItem = task.hint_source === "wikidata";
    return {
      ...task,
      sitelinks: 0,
      ...(fromItem ? { zh_hint: "", hint_source: "" } : {}),
    };
  });
}
