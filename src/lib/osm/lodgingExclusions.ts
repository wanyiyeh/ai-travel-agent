// #670: places OpenStreetMap tags as a guest house where no traveler can book
// a night. Lodging is ranked by Wikipedia coverage, so 京都迎賓館 came before
// every hotel in the city. Named one by one: a name alone doesn't tell, as
// 熱海倶楽部迎賓館 is a real hotel. Read when a trip reads the place, so a new
// one needs no new place file.

import type { PackagedPlace } from "./placeFile";

/** By OSM id; the value is for a reader. */
const NOT_LODGING: Readonly<Record<string, string>> = {
  // https://www.geihinkan.go.jp/kyoto/
  w580521956: "京都迎賓館: the state's, for foreign guests; open for tours",
  // https://ja.wikipedia.org/wiki/大阪迎賓館
  w176301507: "大阪迎賓館: a banquet and wedding venue",
};

/** The place as it is, or no longer a stay when nobody can book it. */
export function withoutFalseLodging(p: PackagedPlace): PackagedPlace {
  if (!(p.id in NOT_LODGING)) return p;
  const kind = { ...p.kind };
  delete kind.tourism;
  return {
    ...p,
    kind,
    categories: p.categories.filter((c) => c !== "lodging"),
  };
}
