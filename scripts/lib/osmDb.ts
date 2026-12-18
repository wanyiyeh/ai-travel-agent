/**
 * The local OpenStreetMap working database (PLAN-010): imported places
 * (npm run osm-import), Wikidata info and sight scores. Not the app's
 * database, and never on Neon; what the app reads is the packaged file.
 */
export const LOCAL_POSTGRES = "postgresql://travel:travel@localhost:5432";
export const OSM_DB_NAME = "travel_osm";
export const OSM_DB_URL = `${LOCAL_POSTGRES}/${OSM_DB_NAME}`;
