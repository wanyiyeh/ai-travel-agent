// PLAN-020 (#683, ADR-0065): which places Claude is asked about in each
// scored city, its answers written into the place file, and the list the user
// checks them on. Kept per Wikidata item, so a place in reach of several
// cities, or in OpenStreetMap twice, is asked about once.
// Pure: scripts/osm-access.ts makes the requests.

import { haversineKm } from "@/lib/geo";

import { mayPlanUnasked } from "./arrivalPoints";
import {
  isExtraCategory,
  isExtraOnly,
  RISK_OF_CATEGORY,
  riskOf,
  type ExtraPlaceCategory,
} from "./extraPlaceTypes";
import type { PackagedCity, PackagedPlace } from "./placeFile";
import { displayNameOf, namesOf } from "./placeSearch";
import { SHORTLIST_RADIUS_KM } from "./sightScores";
import type { AccessCandidate, VisitorAccess } from "./visitorAccess";
import { listingOf, type WikivoyageListing } from "./wikivoyageListings";

/** What Claude and the user read for each high-risk category. */
const KIND_LABELS: Partial<Record<ExtraPlaceCategory, string>> = {
  waterfalls: "瀑布",
  lakes: "湖泊",
  gorges: "峽谷",
  caves: "洞穴",
  capes: "海岬",
  nationalParks: "國家公園",
  natureReserves: "自然保護區",
  breweries: "酒廠",
};

/** The Wikidata item of a place that needs an answer; undefined for others. */
function askedItemOf(p: PackagedPlace): string | undefined {
  return isExtraOnly(p) && riskOf(p.categories) === "high"
    ? p.tags?.wikidata
    : undefined;
}

export interface AccessTask {
  item: string;
  /** The best named entry of the item. */
  place: PackagedPlace;
}

/**
 * The high-risk places within reach of each scored city, each under its
 * nearest city only. Ordered by id, so the list gives nothing away.
 */
export function accessTasksByCity(
  places: readonly PackagedPlace[],
  cities: readonly { name: string; city: { lat: number; lng: number } }[],
): Map<string, AccessTask[]> {
  const byItem = new Map<string, PackagedPlace>();
  for (const p of [...places].sort((a, b) => a.id.localeCompare(b.id))) {
    const item = askedItemOf(p);
    if (!item) continue;
    const kept = byItem.get(item);
    if (!kept || namesOf(p).length > namesOf(kept).length) byItem.set(item, p);
  }
  const out = new Map<string, AccessTask[]>();
  for (const [item, place] of byItem) {
    const [nearest] = cities
      .map(({ name, city }) => ({
        name,
        km: haversineKm(city.lat, city.lng, place.lat, place.lng),
      }))
      .sort((a, b) => a.km - b.km);
    if (!nearest || nearest.km > SHORTLIST_RADIUS_KM) continue;
    out.set(nearest.name, [...(out.get(nearest.name) ?? []), { item, place }]);
  }
  for (const tasks of out.values())
    tasks.sort((a, b) => a.place.id.localeCompare(b.place.id));
  return out;
}

/** The city, town or village nearest to a place. */
export function nearestTown(
  place: { lat: number; lng: number },
  towns: readonly PackagedCity[],
): PackagedCity | undefined {
  let nearest: PackagedCity | undefined;
  let nearestKm = Infinity;
  for (const town of towns) {
    const km = haversineKm(place.lat, place.lng, town.lat, town.lng);
    if (km < nearestKm) [nearest, nearestKm] = [town, km];
  }
  return nearest;
}

export function kindLabelOf(p: PackagedPlace): string {
  const category = p.categories.find(
    (c): c is ExtraPlaceCategory =>
      isExtraCategory(c) && RISK_OF_CATEGORY[c] === "high",
  );
  if (category === "breweries" && p.kind.craft === "winery") return "酒莊";
  return (category && KIND_LABELS[category]) ?? "";
}

/** What Claude is told about a place: several share a name, so where it is too. */
export function accessCandidateOf(
  place: PackagedPlace,
  towns: readonly PackagedCity[],
): AccessCandidate {
  const town = nearestTown(place, towns);
  return {
    // The local name first: the test set (#679) gave those.
    names: [...new Set(namesOf(place))],
    kind: kindLabelOf(place),
    area: town ? `${displayNameOf(town)}附近` : "日本",
  };
}

/** The places with the answers written in; one without an answer has none. */
export function applyVisitorAccess(
  places: readonly PackagedPlace[],
  answers: ReadonlyMap<string, VisitorAccess>,
): PackagedPlace[] {
  return places.map((place) => {
    const item = askedItemOf(place);
    if (!item) return place;
    const rest = { ...place };
    delete rest.access;
    delete rest.closedMonths;
    const answer = answers.get(item);
    if (!answer) return rest;
    return {
      ...rest,
      access: answer.access,
      ...(answer.closedMonths.length
        ? { closedMonths: answer.closedMonths }
        : {}),
    };
  });
}

/** The answers a place file holds, by item, to rebuild a lost cache from. */
export function accessFromPlaces(
  places: readonly PackagedPlace[],
): Map<string, VisitorAccess & { name: string }> {
  const out = new Map<string, VisitorAccess & { name: string }>();
  for (const p of places) {
    const item = askedItemOf(p);
    if (item && p.access)
      out.set(item, {
        name: p.name,
        access: p.access,
        closedMonths: p.closedMonths ?? [],
      });
  }
  return out;
}

export const REVIEW_COLUMNS = [
  "mismatch",
  "access",
  "closedMonths",
  "name",
  "zh",
  "kind",
  "city",
  "area",
  "plannable",
  "wikivoyage",
  "id",
  "map",
] as const;
export type ReviewRow = Record<(typeof REVIEW_COLUMNS)[number], string>;

const ACCESS_ORDER = ["yes", "unsure", "no", ""];
const OSM_TYPES: Record<string, string> = {
  n: "node",
  w: "way",
  r: "relation",
};

/**
 * The answered list for the user to check (#684): first where Claude did not
 * say yes to a place Wikivoyage sends travelers to, then the yes answers.
 * Wikivoyage only points these out; it never lets a place through (ADR-0065).
 * `places` carry the answers (applyVisitorAccess).
 */
export function accessReviewRows(
  tasksByCity: ReadonlyMap<string, readonly AccessTask[]>,
  places: readonly PackagedPlace[],
  towns: readonly PackagedCity[],
  listings: readonly WikivoyageListing[],
): ReviewRow[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const rows: ReviewRow[] = [];
  for (const [city, tasks] of tasksByCity)
    for (const task of tasks) {
      const place = byId.get(task.place.id) ?? task.place;
      const listing = listingOf(place, listings);
      const { kind, area } = accessCandidateOf(place, towns);
      rows.push({
        mismatch:
          listing && place.access && place.access !== "yes" ? "yes" : "",
        access: place.access ?? "",
        closedMonths: (place.closedMonths ?? []).join(" "),
        name: place.name,
        zh: place.zh ?? "",
        kind,
        city,
        area,
        plannable: mayPlanUnasked(place) ? "yes" : "",
        wikivoyage: listing?.article ?? "",
        id: place.id,
        map: `https://www.openstreetmap.org/${OSM_TYPES[place.id[0]]}/${place.id.slice(1)}`,
      });
    }
  return rows.sort(
    (a, b) =>
      b.mismatch.localeCompare(a.mismatch) ||
      ACCESS_ORDER.indexOf(a.access) - ACCESS_ORDER.indexOf(b.access),
  );
}
