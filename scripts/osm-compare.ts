/**
 * PLAN-009 (#458): a page on this computer with each city's OpenStreetMap
 * trip next to its Google one.
 *
 *   npm run osm-compare                 Google faked, free: checks the page
 *   npm run osm-compare -- --google     REAL Google, paid: one trip per city
 *   npm run osm-compare -- --city=seoul tokyo or seoul; default both
 *
 * The OSM version shows translated names (#459) from every translation file
 * in eval-results/osm-names/zh/ (columns id,name,zh,source,confident), after
 * the trip is generated, so the places stay the ones already judged. Places
 * still shown in kana or hangul go to eval-results/osm-names/trip-<city>.csv,
 * in the same columns as the export, for the next translation run.
 *
 * --google BILLS Google: confirm before running (CLAUDE.md R1). The Google
 * trips live in this process's memory only (ADR-0004): closing it (Ctrl+C)
 * loses them, and seeing them again means paying again. Their names are
 * never printed, since terminal output can end up in a file.
 *
 * Claude is faked for both versions, so both get the same city plan, and
 * neither gets the seasonal or day-trip ideas Claude adds in the app.
 *
 * The Google version is generated in a child process with its own database:
 * the two share code that remembers place ids by query, and an OSM id must
 * not answer a Google lookup. Besides the databases osm-quality-gate needs,
 * create travel_osm_gate_mock and travel_osm_gate_google the same way.
 */

import { fork } from "child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "fs";
import { createServer } from "http";
import { join, resolve } from "path";

import { CITIES } from "@/lib/experimental/evalCities";
import type { OsmPlace } from "@/lib/experimental/osmGoogleFetch";
import {
  CSV_BOM,
  NAME_TASK_COLUMNS,
  parseCsv,
  toCsv,
  translatedNames,
  type NameTask,
} from "@/lib/experimental/osmNames";
import {
  comparePage,
  googleNamesOf,
  osmLocalNameOf,
  osmNamesOf,
  tripStats,
  unreadableOsmPlaces,
  withTranslatedNames,
  type CityComparison,
  type TripDay,
} from "@/lib/experimental/tripCompare";

import {
  AIRPORT,
  generateOsmTrip,
  generateTrip,
  LOCAL_DB,
  setOsmEnvironment,
} from "./lib/osmGate";

const HOST = "127.0.0.1";
const PORT = 3120;
/** A trip takes 14 to 30 requests (docs/runbook.md); more means something loops. */
const MAX_GOOGLE_REQUESTS_PER_TRIP = 45;
const CITY_LABEL: Record<string, { title: string; localName: string }> = {
  tokyo: { title: "東京", localName: "東京" },
  seoul: { title: "首爾", localName: "서울" },
};
const LOGOS = ["google-maps-logo-gray.svg", "google-maps-logo-white.svg"];
const CHILD_FLAG = "--google-child=";
const NAMES_DIR = join("eval-results", "osm-names");
const TRANSLATIONS_DIR = join(NAMES_DIR, "zh");
const COUNTRY: Record<string, string> = { tokyo: "jp", seoul: "kr" };

type ChildReply = { days?: TripDay[]; requests: number; error?: string };

const isGoogle = (input: RequestInfo | URL) => {
  const { hostname } = new URL(
    input instanceof Request ? input.url : String(input),
  );
  return hostname === "googleapis.com" || hostname.endsWith(".googleapis.com");
};

/** The child: one Google trip, sent back over IPC. */
async function googleChild(cityKey: string) {
  const real = process.argv.includes("--google");
  process.env.SHARED_STATE = "memory";
  process.env.MOCK_AI = "1";
  if (real) {
    delete process.env.MOCK_PLACES;
    process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_google`;
    const env = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
    const key = env.match(/^GOOGLE_PLACES_API_KEY="?([^"\r\n]+)"?\s*$/m)?.[1];
    if (!key) throw new Error("GOOGLE_PLACES_API_KEY is not in .env");
    process.env.GOOGLE_PLACES_API_KEY = key;
  } else {
    process.env.MOCK_PLACES = "1";
    process.env.DATABASE_URL = `${LOCAL_DB}/travel_osm_gate_mock`;
    process.env.GOOGLE_PLACES_API_KEY = "fake-google-no-real-key";
  }
  let requests = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (isGoogle(input)) {
      if (!real) throw new Error("A fake run tried to reach Google");
      if (requests >= MAX_GOOGLE_REQUESTS_PER_TRIP)
        throw new Error("Too many Google requests for one trip");
      requests++;
    }
    return realFetch(input, init);
  }) as typeof fetch;
  let reply: ChildReply;
  try {
    const days = await generateTrip(`osm-compare google ${cityKey}`, cityKey);
    reply = days
      ? { days, requests }
      : { requests, error: "the rule engine returned no itinerary" };
  } catch (err) {
    reply = { requests, error: err instanceof Error ? err.message : "failed" };
  }
  process.send!(reply, () => process.exit(0));
}

function generateGoogleTrip(
  cityKey: string,
  real: boolean,
): Promise<ChildReply> {
  return new Promise((done) => {
    // No stdout or stderr: the app's own logs may name places.
    const child = fork(
      process.argv[1],
      [`${CHILD_FLAG}${cityKey}`, ...(real ? ["--google"] : [])],
      { stdio: ["ignore", "ignore", "ignore", "ipc"] },
    );
    const failed = (error: string) => done({ requests: 0, error });
    child.once("message", (reply) => done(reply as ChildReply));
    child.once("error", (err) => failed(err.message));
    child.once("exit", (code) =>
      failed(`the Google process ended early (exit ${code})`),
    );
  });
}

function loadTranslations() {
  if (!existsSync(TRANSLATIONS_DIR)) return [];
  return readdirSync(TRANSLATIONS_DIR)
    .filter((f) => f.endsWith(".csv"))
    .flatMap((f) => parseCsv(readFileSync(join(TRANSLATIONS_DIR, f), "utf8")));
}

/** The places still unreadable on a city's trip, as a list to translate. */
function writeTripTasks(
  cityKey: string,
  left: { place: OsmPlace; group: string }[],
) {
  const tasks: NameTask[] = left.map(({ place: p, group }) => ({
    id: p.id,
    country: COUNTRY[cityKey],
    group,
    sitelinks: 0,
    name: p.names.name ?? "",
    name_en: p.names["name:en"] ?? "",
    zh_hint: p.names["name:zh"] ?? "",
    hint_source: p.names["name:zh"] ? "osm" : "",
    lat: p.lat,
    lng: p.lng,
  }));
  mkdirSync(NAMES_DIR, { recursive: true });
  const file = join(NAMES_DIR, `trip-${cityKey}.csv`);
  writeFileSync(file, CSV_BOM + toCsv(tasks, NAME_TASK_COLUMNS));
  return file;
}

async function main() {
  const real = process.argv.includes("--google");
  const only = process.argv
    .find((a) => a.startsWith("--city="))
    ?.slice("--city=".length);
  const wanted = CITIES.filter(
    (c) => AIRPORT[c.key] && (!only || c.key === only),
  );
  if (wanted.length === 0)
    throw new Error(`--city must be one of ${Object.keys(AIRPORT).join(", ")}`);
  setOsmEnvironment();
  const translations = loadTranslations();
  console.log(`${translations.length} translated names in ${TRANSLATIONS_DIR}`);

  const cities: CityComparison[] = wanted.map((c) => ({
    key: c.key,
    ...CITY_LABEL[c.key],
    mustSeeTotal: c.mustSee.length,
    osm: { state: "pending" },
    google: { state: "pending" },
    localNameOf: () => undefined,
  }));

  // Listening comes first: a port already in use must fail before paying.
  const server = createServer((req, res) => {
    // no-store keeps Google's content out of the browser's disk cache too.
    const send = (status: number, type: string, body: string | Buffer) =>
      res
        .writeHead(status, {
          "Content-Type": type,
          "Cache-Control": "no-store",
        })
        .end(body);
    // Another site's page can't read this one through its own host name.
    if (req.headers.host !== `${HOST}:${PORT}`)
      return send(403, "text/plain", "Forbidden");
    if (req.url === "/")
      return send(
        200,
        "text/html; charset=utf-8",
        comparePage(cities, { fakeGoogle: !real }),
      );
    const logo = LOGOS.find((f) => req.url === `/attribution/${f}`);
    if (logo)
      return send(
        200,
        "image/svg+xml",
        readFileSync(join("public", "attribution", logo)),
      );
    return send(404, "text/plain", "Not found");
  });
  await new Promise<void>((ready, failed) => {
    server.once("error", failed);
    server.listen(PORT, HOST, ready);
  });
  console.log(`http://${HOST}:${PORT}  (Google: ${real ? "REAL" : "fake"})`);

  // Every OSM trip before any Google one: a problem there costs nothing.
  for (const [i, c] of wanted.entries()) {
    const { days, data, osm } = await generateOsmTrip(c, true);
    if (osm.unhandled.length > 0)
      throw new Error(`Unhandled Google requests: ${osm.unhandled.join(", ")}`);
    if (!days) throw new Error(`No OSM itinerary for ${c.key}`);
    const zhOf = translatedNames(translations, data.places);
    const shown = withTranslatedNames(days, zhOf);
    cities[i].localNameOf = osmLocalNameOf(data.places, zhOf);
    cities[i].osm = {
      state: "ready",
      days: shown,
      stats: tripStats(shown, c.mustSee, osmNamesOf(data.places)),
    };
    const left = unreadableOsmPlaces(shown, data.places);
    const file = writeTripTasks(c.key, left);
    console.log(
      `${c.key}: OSM trip ready; ${left.length} places still unreadable, listed in ${file}`,
    );
  }
  for (const [i, c] of wanted.entries()) {
    const { days, requests, error } = await generateGoogleTrip(c.key, real);
    cities[i].google = days
      ? {
          state: "ready",
          days,
          stats: tripStats(days, c.mustSee, googleNamesOf),
        }
      : { state: "failed", reason: error ?? "unknown" };
    console.log(
      `${c.key}: Google trip ${days ? "ready" : `failed (${error})`}, ${requests} billable requests`,
    );
  }
  console.log("Ready. Keep this running while you look; Ctrl+C ends it.");
}

const child = process.argv.find((a) => a.startsWith(CHILD_FLAG));
(child ? googleChild(child.slice(CHILD_FLAG.length)) : main()).catch((err) => {
  console.error(err);
  process.exit(1);
});
