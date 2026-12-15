import { describe, expect, it, vi } from "vitest";

import {
  createOsmGoogleFetch,
  findByName,
  findCity,
  googleTypesOf,
  UnhandledGoogleRequestError,
  type OsmData,
  type OsmPlace,
} from "@/lib/experimental/osmGoogleFetch";

const CENTER = { lat: 35.6812, lng: 139.7671 };
const NEARBY = "https://places.googleapis.com/v1/places:searchNearby";
const TEXT = "https://places.googleapis.com/v1/places:searchText";
const ROUTES =
  "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";

const place = (id: string, over: Partial<OsmPlace> = {}): OsmPlace => ({
  id,
  lat: CENTER.lat,
  lng: CENTER.lng,
  names: { name: id },
  kind: {},
  tags: {},
  ...over,
});

const sensoji = place("w1", {
  lat: 35.7148,
  lng: 139.7967,
  names: { name: "浅草寺", "name:en": "Sensō-ji" },
  kind: { amenity: "place_of_worship" },
  tags: { religion: "buddhist", wikidata: "Q1" },
});
const localShrine = place("n2", {
  names: { name: "稲荷神社" },
  kind: { amenity: "place_of_worship" },
  tags: { religion: "shinto" },
});
const ramen = place("n3", {
  names: { name: "麺屋" },
  kind: { amenity: "restaurant" },
  tags: { cuisine: "ramen;noodle" },
});
const plainRestaurant = place("n4", { kind: { amenity: "restaurant" } });
const far = place("n5", {
  lat: 34.69,
  lng: 135.5,
  kind: { amenity: "restaurant" },
});
const station = place("n6", {
  names: { name: "東京", "name:zh": "東京站" },
  kind: { railway: "station" },
});

const data: OsmData = {
  places: [localShrine, sensoji, ramen, plainRestaurant, far, station],
  cities: [
    { id: "c1", place: "town", lat: 1, lng: 1, names: { name: "東京" } },
    {
      id: "c2",
      place: "city",
      lat: 35.68,
      lng: 139.76,
      names: { name: "東京都", "name:zh": "東京" },
    },
    {
      id: "c3",
      place: "city",
      lat: 37.56,
      lng: 126.99,
      names: { name: "서울", "name:zh-Hant": "首爾特別市" },
    },
  ],
};

const circle = (radius: number) => ({
  circle: { center: { latitude: CENTER.lat, longitude: CENTER.lng }, radius },
});
const setup = () => {
  const passThrough = vi.fn(async () => new Response("other"));
  return {
    passThrough,
    osm: createOsmGoogleFetch(data, passThrough as unknown as typeof fetch),
  };
};
const post = async (
  osm: ReturnType<typeof setup>["osm"],
  url: string,
  body: unknown,
) =>
  (await osm.fetch(url, { method: "POST", body: JSON.stringify(body) })).json();

describe("googleTypesOf", () => {
  it("puts the kind of food first", () => {
    expect(googleTypesOf(ramen)).toEqual([
      "ramen_restaurant",
      "noodle_shop",
      "restaurant",
    ]);
  });

  it("counts a temple as a sight only when it has a Wikidata entry", () => {
    expect(googleTypesOf(sensoji)).toContain("tourist_attraction");
    expect(googleTypesOf(localShrine)).not.toContain("tourist_attraction");
  });
});

describe("nearby search", () => {
  it("keeps the asked types within the radius", async () => {
    const { osm } = setup();
    const res = await post(osm, NEARBY, {
      includedTypes: ["restaurant"],
      maxResultCount: 20,
      locationRestriction: circle(3000),
    });
    expect(res.places.map((p: { id: string }) => p.id).sort()).toEqual([
      "n3",
      "n4",
    ]);
  });

  it("matches only the main type for includedPrimaryTypes", async () => {
    const { osm } = setup();
    const res = await post(osm, NEARBY, {
      includedPrimaryTypes: ["restaurant"],
      locationRestriction: circle(3000),
    });
    expect(res.places.map((p: { id: string }) => p.id)).toEqual(["n4"]);
  });

  it("follows the ranker, and returns no rating", async () => {
    const osm = createOsmGoogleFetch(data, fetch, (ps) =>
      [...ps].sort((a, b) => b.id.localeCompare(a.id)),
    );
    const res = await post(osm, NEARBY, {
      includedTypes: ["restaurant"],
      locationRestriction: circle(3000),
    });
    expect(res.places.map((p: { id: string }) => p.id)).toEqual(["n4", "n3"]);
    expect(res.places[0]).not.toHaveProperty("rating");
  });

  it("answers an empty list when nothing matches", async () => {
    const { osm } = setup();
    expect(
      await post(osm, NEARBY, {
        includedTypes: ["zoo"],
        locationRestriction: circle(3000),
      }),
    ).toEqual({
      places: [],
    });
    expect(osm.unhandled).toEqual([]);
  });
});

describe("text search", () => {
  it("finds a place by its Taiwanese spelling with the city appended", async () => {
    const { osm } = setup();
    const res = await post(osm, TEXT, {
      textQuery: "淺草寺 東京",
      maxResultCount: 1,
      locationBias: circle(50000),
    });
    expect(res.places[0].id).toBe("w1");
  });

  it("records a name it can't find instead of offering another place", async () => {
    const { osm } = setup();
    const res = await post(osm, TEXT, {
      textQuery: "不存在的景點 東京",
      locationBias: circle(50000),
    });
    expect(res.places).toEqual([]);
    expect(osm.misses).toEqual(["不存在的景點 東京"]);
  });

  it("finds a city without a bias, the larger place first", async () => {
    const { osm } = setup();
    const res = await post(osm, TEXT, {
      textQuery: "東京",
      includedType: "locality",
    });
    expect(res.places[0].id).toBe("c2");
    expect(findCity(data.cities, "首爾")?.id).toBe("c3");
  });

  it("ignores a same-named place far away", () => {
    expect(findByName(data, "n5", CENTER)).toEqual([]);
  });
});

describe("details and routes", () => {
  it("looks a place or a city up by id, 404 otherwise", async () => {
    const { osm } = setup();
    const get = (id: string) =>
      osm.fetch(
        `https://places.googleapis.com/v1/places/${id}?languageCode=zh-TW`,
      );
    expect((await (await get("w1")).json()).location.latitude).toBe(35.7148);
    expect((await (await get("c3")).json()).types).toContain("locality");
    expect((await get("nope")).status).toBe(404);
  });

  it("estimates a leg from distance", async () => {
    const { osm } = setup();
    const at = (p: { lat: number; lng: number }) => ({
      waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } },
    });
    const ask = (travelMode: string) =>
      post(osm, ROUTES, {
        origins: [at(CENTER)],
        destinations: [at(sensoji)],
        travelMode,
      });
    const [walk] = await ask("WALK");
    const [transit] = await ask("TRANSIT");
    expect(walk.condition).toBe("ROUTE_EXISTS");
    expect(parseInt(walk.duration)).toBeGreaterThan(parseInt(transit.duration));
  });
});

describe("requests it doesn't know", () => {
  it.each([
    [
      "another Places endpoint",
      "https://places.googleapis.com/v1/places:autocomplete",
    ],
    ["a photo", "https://places.googleapis.com/v1/places/w1/photos/x/media"],
    ["another Google API", "https://maps.googleapis.com/maps/api/geocode/json"],
  ])("refuses %s and never passes it on", async (_label, url) => {
    const { osm, passThrough } = setup();
    await expect(osm.fetch(url)).rejects.toBeInstanceOf(
      UnhandledGoogleRequestError,
    );
    expect(osm.unhandled).toHaveLength(1);
    expect(passThrough).not.toHaveBeenCalled();
  });

  it("leaves other hosts alone, look-alikes included", async () => {
    const { osm, passThrough } = setup();
    await osm.fetch("https://api.open-meteo.com/v1/x");
    await osm.fetch("https://evilgoogleapis.com/v1/places:searchText");
    expect(passThrough).toHaveBeenCalledTimes(2);
    expect(osm.unhandled).toEqual([]);
  });
});
