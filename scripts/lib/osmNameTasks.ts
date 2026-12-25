import type { PrismaClient } from "@prisma/client";

import type { NameTask } from "@/lib/experimental/osmNames";

import { loadWikidataItems, wikidataLinkOf } from "./osmWikidataLinks";

/**
 * Every packaged place without OSM's own Traditional name: the translation
 * list, and what a finished translation file is checked against before
 * packaging. Small shrines and neighbourhood parks without a Wikidata entry
 * are left out: packaged, but hardly ever picked, so not worth translating
 * (#472). A `wikidata` tag that names something else than the place
 * (ADR-0030) gives it no fame and no Chinese hint, as in the packaged file.
 */
export async function loadNameTasks(
  db: PrismaClient,
  country?: string,
): Promise<NameTask[]> {
  const items = await loadWikidataItems(db);
  const rows = await db.$queryRaw<(NameTask & { wikidata: string | null })[]>`
    SELECT p.id, p.country,
      CASE WHEN p.categories && '{sights,worship,markets,shopping,districts,landmarks}' THEN 'sight'
           WHEN p.categories && '{lodging}' THEN 'lodging'
           WHEN p.categories && '{stations}' THEN 'station'
           ELSE 'restaurant' END AS "group",
      COALESCE(w.sitelinks, 0)::int AS sitelinks,
      p.names->>'name' AS name, COALESCE(p.names->>'name:en', '') AS name_en,
      COALESCE(p.names->>'name:zh', w.zh_hant, w.zh, '') AS zh_hint,
      CASE WHEN p.names ? 'name:zh' THEN 'osm'
           WHEN COALESCE(w.zh_hant, w.zh) IS NOT NULL THEN 'wikidata' ELSE '' END AS hint_source,
      p.lat, p.lng, p.tags->>'wikidata' AS wikidata
    FROM osm_place p LEFT JOIN osm_wikidata w ON w.id = p.tags->>'wikidata'
    WHERE (${country ?? null}::text IS NULL OR p.country = ${country ?? null})
      AND NOT p.names ?| ARRAY['name:zh-Hant', 'name:zh-TW', 'name:zh-HK']
      AND NOT (p.categories <@ '{sights,worship}' AND NOT p.tags ? 'wikidata'
        AND NOT p.kind ? 'tourism'
        AND (p.kind->>'leisure' IN ('park', 'garden') OR p.categories = '{worship}'))`;
  return rows.map(({ wikidata, ...task }) => {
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
