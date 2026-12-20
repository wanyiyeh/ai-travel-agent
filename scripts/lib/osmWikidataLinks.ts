import type { PrismaClient } from "@prisma/client";

import {
  isWikidataOfPlace,
  wikidataDistanceKm,
  type WikidataCoord,
} from "@/lib/osm/wikidataLink";

/** What the working database knows about one Wikidata item. */
export interface WikidataItem {
  coords: WikidataCoord[];
  /** The item's Chinese labels, which a translation may have copied. */
  labels: string[];
}

/** Every item the working database has coordinates for (osm-names wikidata). */
export async function loadWikidataItems(
  db: PrismaClient,
): Promise<Map<string, WikidataItem>> {
  const rows = await db.$queryRaw<
    {
      id: string;
      coords: WikidataCoord[];
      zh_hant: string | null;
      zh: string | null;
    }[]
  >`SELECT c.id, c.coords, w.zh_hant, w.zh
    FROM osm_wikidata_coords c LEFT JOIN osm_wikidata w ON w.id = c.id`;
  return new Map(
    rows.map((r) => [
      r.id,
      {
        coords: r.coords,
        labels: [r.zh_hant, r.zh].filter((l): l is string => !!l),
      },
    ]),
  );
}

export type WikidataLink =
  | { kind: "none" }
  | { kind: "accepted" }
  | { kind: "rejected"; item: WikidataItem; distanceKm?: number };

/**
 * Whether the place's `wikidata` tag names the place itself (ADR-0030).
 * Throws when the item's coordinates were never fetched, so a stale working
 * database can't pass an organisation's fame off as the place's.
 */
export function wikidataLinkOf(
  place: { lat: number; lng: number; tags: Record<string, string> },
  items: ReadonlyMap<string, WikidataItem>,
): WikidataLink {
  const id = place.tags.wikidata;
  if (!id) return { kind: "none" };
  const item = items.get(id);
  if (!item) {
    throw new Error(
      `No coordinates for ${id}; run npm run osm-names -- wikidata`,
    );
  }
  if (isWikidataOfPlace(place, item.coords)) return { kind: "accepted" };
  return {
    kind: "rejected",
    item,
    distanceKm: wikidataDistanceKm(place, item.coords),
  };
}

/** The place's tags without `wikidata`, for a place whose link is rejected. */
export function withoutWikidata(
  tags: Record<string, string>,
): Record<string, string> {
  const rest = { ...tags };
  delete rest.wikidata;
  return rest;
}
