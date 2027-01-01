import { haversineKm } from "@/lib/geo";

// Areas with their own way in, which a map's distances don't tell: 上高地 is a
// valley behind one tunnel. OpenStreetMap says neither that it closes for the
// winter nor that 西穗高口's viewpoint, 3.9 km off, is over the ridge and up a
// ropeway from the other side (ADR-0055).

type Area = {
  center: { lat: number; lng: number };
  /** Takes in the area's own sights and none across its edge. */
  radiusKm: number;
  /** First and last day closed, MM-DD, through the new year. */
  closed: { from: string; to: string };
};

const AREAS: readonly Area[] = [
  {
    // 上高地: open 2026-04-17 to 11-15, much the same every year
    // (環境省 中部山岳国立公園). 明神橋 is 2.8 km from the center.
    center: { lat: 36.2462, lng: 137.6355 },
    radiusKm: 3.2,
    closed: { from: "11-16", to: "04-16" },
  },
];

type LatLng = { lat: number; lng: number };

const areaOf = (place: LatLng): Area | undefined =>
  AREAS.find(
    ({ center, radiusKm }) =>
      haversineKm(center.lat, center.lng, place.lat, place.lng) <= radiusKm,
  );

/** Whether the place is in an area closed for the season on `date` (YYYY-MM-DD). */
export function isInClosedArea(place: LatLng, date: string): boolean {
  const closed = areaOf(place)?.closed;
  const day = date.slice(5);
  return closed !== undefined && (day >= closed.from || day <= closed.to);
}

/**
 * Whether the place is closed for the season on `date`. An area above has
 * exact dates, so there they count and the place's own closed months don't
 * (ADR-0065): 上高地 opens in mid-April, which a month can't say.
 */
export function isClosedForSeason(
  place: LatLng,
  date: string,
  closedMonths: readonly number[] = [],
): boolean {
  return areaOf(place)
    ? isInClosedArea(place, date)
    : closedMonths.includes(Number(date.slice(5, 7)));
}

/** Whether one can go from one place to the other without leaving an area. */
export function inSameArea(a: LatLng, b: LatLng): boolean {
  return areaOf(a) === areaOf(b);
}
