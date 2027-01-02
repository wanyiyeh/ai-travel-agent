/**
 * A trip city named after its whole region (AIRPORTS' cityZh), and the real
 * city its airport is in. OKA trips are called 「沖繩」, which the city center,
 * place lookups and the screens rely on; only text about real cities differs.
 */
const REGION_CITY_NAMES: Record<string, string> = { 沖繩: "那霸" };

/**
 * The city a ride really goes to: asked for 「沖繩」, the model wrote a bus to
 * 沖繩市, another city (#734).
 */
export function rideCityName(city: string): string {
  return REGION_CITY_NAMES[city] ?? city;
}

/**
 * The trip's name for a city the model or the traveler called by its real
 * name: 「那霸」 is 「沖繩」 on a trip that arrives in or leaves from 沖繩 (#760).
 */
export function tripCityName(city: string, tripCities: string[]): string {
  const real = city.trim().replace(/市$/, "");
  return tripCities.find((name) => REGION_CITY_NAMES[name] === real) ?? city;
}
