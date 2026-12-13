/**
 * PLAN-008 (#447): compare Google's candidate pools with OpenStreetMap's for
 * 東京, 서울 and 台北 — same centre, radius and categories — and print a
 * Markdown report: counts per category, must-see hit rate, Chinese name /
 * opening hours / website coverage, how many Google places can be found in
 * OSM by name and distance, and the Spearman correlation between Wikidata
 * sitelinks and Google review counts.
 *
 *   npx tsx scripts/eval-place-sources.ts                    OSM + Wikidata only (free)
 *   npx tsx scripts/eval-place-sources.ts --city=tokyo       one city (tokyo, seoul, taipei)
 *   npx tsx scripts/eval-place-sources.ts --source=both      adds Google — PAID
 *
 * --source=both makes real Google Nearby Search calls (Enterprise fields,
 * for the review count, opening hours and website): 5 per city, 15 for all
 * three. Confirm before running (CLAUDE.md R1). With MOCK_PLACES=1 the
 * Google side is fake and free, for checking the script itself.
 *
 * Overpass and Wikidata are free shared services; the fetchers space their
 * requests and back off per their usage policies. Google results are only
 * compared in memory and the report holds statistics only: nothing is
 * stored (ADR-0004). No database, no Claude.
 */

import { readFileSync } from "fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "net";
import { resolve } from "path";

import type {
  EvalCity,
  GoogleEvalPlace,
} from "@/lib/experimental/placeSourceEval";

/**
 * How long Node waits on each of a host's addresses before trying the next.
 * The default 250 ms is shorter than the ~320 ms it takes to connect to
 * Overpass in Germany, so every address was dropped and every pool failed
 * (2026-12-13); curl, which waits, got through.
 */
const CONNECT_ATTEMPT_TIMEOUT_MS = 2_000;
setDefaultAutoSelectFamilyAttemptTimeout(CONNECT_ATTEMPT_TIMEOUT_MS);

/** Google fields for the comparison: review count, hours and website are Enterprise. */
const GOOGLE_EVAL_FIELD_MASK =
  "places.id,places.displayName,places.location,places.userRatingCount,places.regularOpeningHours,places.websiteUri";
const NEARBY_SEARCH_URL =
  "https://places.googleapis.com/v1/places:searchNearby";
/** Nearby Search's maximum, as the app asks for (fetchCityRestaurants.ts). */
const GOOGLE_MAX_RESULTS = 20;

// Our own list of each city's representative sights (PLAN-008), with the
// names they go by in OSM and Google (Traditional Chinese, local, English)
// and approximate coordinates for the distance check.
const CITIES: EvalCity[] = [
  {
    key: "tokyo",
    center: { lat: 35.6812, lng: 139.7671 }, // 東京駅
    mustSee: [
      {
        id: "Senso-ji",
        names: ["淺草寺", "浅草寺", "Sensō-ji", "Senso-ji"],
        lat: 35.7148,
        lng: 139.7967,
      },
      {
        id: "Meiji Jingu",
        names: ["明治神宮", "Meiji Jingu"],
        lat: 35.6764,
        lng: 139.6993,
      },
      {
        id: "Tokyo Skytree",
        names: ["東京晴空塔", "東京スカイツリー", "Tokyo Skytree"],
        lat: 35.7101,
        lng: 139.8107,
      },
      {
        id: "Tokyo Tower",
        names: ["東京鐵塔", "東京タワー", "Tokyo Tower"],
        lat: 35.6586,
        lng: 139.7454,
      },
      {
        id: "Shinjuku Gyoen",
        names: ["新宿御苑", "Shinjuku Gyoen"],
        lat: 35.6852,
        lng: 139.71,
      },
      {
        id: "Ueno Park",
        names: ["上野恩賜公園", "上野公園", "Ueno Park"],
        lat: 35.7156,
        lng: 139.7745,
      },
      {
        id: "Tokyo National Museum",
        names: ["東京國立博物館", "東京国立博物館", "Tokyo National Museum"],
        lat: 35.7189,
        lng: 139.7765,
      },
      {
        id: "Imperial Palace",
        names: ["皇居", "Imperial Palace"],
        lat: 35.6852,
        lng: 139.7528,
      },
      {
        id: "Tsukiji Outer Market",
        names: ["築地場外市場", "Tsukiji Outer Market"],
        lat: 35.6654,
        lng: 139.7707,
      },
      {
        id: "Shibuya Crossing",
        names: [
          "澀谷十字路口",
          "渋谷スクランブル交差点",
          "Shibuya Crossing",
          "Shibuya Scramble Crossing",
        ],
        lat: 35.6595,
        lng: 139.7005,
      },
      {
        id: "Hamarikyu Gardens",
        names: ["濱離宮恩賜庭園", "浜離宮恩賜庭園", "Hamarikyu Gardens"],
        lat: 35.66,
        lng: 139.7633,
      },
      {
        id: "Ameyoko",
        names: ["阿美橫丁", "アメ横", "アメヤ横丁", "Ameyoko"],
        lat: 35.71,
        lng: 139.7745,
      },
      {
        id: "Zojo-ji",
        names: ["增上寺", "増上寺", "Zōjō-ji", "Zojo-ji"],
        lat: 35.6575,
        lng: 139.7484,
      },
      {
        id: "Roppongi Hills",
        names: ["六本木之丘", "六本木ヒルズ", "Roppongi Hills"],
        lat: 35.6604,
        lng: 139.7292,
      },
    ],
  },
  {
    key: "seoul",
    center: { lat: 37.5663, lng: 126.9779 }, // 서울시청
    mustSee: [
      {
        id: "Gyeongbokgung",
        names: ["景福宮", "경복궁", "Gyeongbokgung"],
        lat: 37.5796,
        lng: 126.977,
      },
      {
        id: "Changdeokgung",
        names: ["昌德宮", "창덕궁", "Changdeokgung"],
        lat: 37.5794,
        lng: 126.991,
      },
      {
        id: "Bukchon Hanok Village",
        names: ["北村韓屋村", "북촌한옥마을", "Bukchon Hanok Village"],
        lat: 37.5826,
        lng: 126.9831,
      },
      {
        id: "N Seoul Tower",
        names: [
          "N首爾塔",
          "南山首爾塔",
          "N서울타워",
          "남산서울타워",
          "N Seoul Tower",
        ],
        lat: 37.5512,
        lng: 126.9882,
      },
      {
        id: "Myeongdong",
        names: ["明洞", "명동", "Myeongdong"],
        lat: 37.5636,
        lng: 126.985,
      },
      {
        id: "Insadong",
        names: ["仁寺洞", "인사동", "Insadong"],
        lat: 37.574,
        lng: 126.9856,
      },
      {
        id: "Dongdaemun Design Plaza",
        names: [
          "東大門設計廣場",
          "동대문디자인플라자",
          "Dongdaemun Design Plaza",
        ],
        lat: 37.5665,
        lng: 127.0092,
      },
      {
        id: "Gwangjang Market",
        names: ["廣藏市場", "광장시장", "Gwangjang Market"],
        lat: 37.5701,
        lng: 126.9996,
      },
      {
        id: "Namdaemun Market",
        names: ["南大門市場", "남대문시장", "Namdaemun Market"],
        lat: 37.5591,
        lng: 126.9776,
      },
      {
        id: "Deoksugung",
        names: ["德壽宮", "덕수궁", "Deoksugung"],
        lat: 37.5658,
        lng: 126.9751,
      },
      {
        id: "National Museum of Korea",
        names: ["國立中央博物館", "국립중앙박물관", "National Museum of Korea"],
        lat: 37.5239,
        lng: 126.9803,
      },
      {
        id: "Cheonggyecheon",
        names: ["清溪川", "청계천", "Cheonggyecheon"],
        lat: 37.569,
        lng: 126.9787,
      },
      {
        id: "Changgyeonggung",
        names: ["昌慶宮", "창경궁", "Changgyeonggung"],
        lat: 37.5788,
        lng: 126.9949,
      },
      {
        id: "Jongmyo",
        names: ["宗廟", "종묘", "Jongmyo"],
        lat: 37.5745,
        lng: 126.9941,
      },
    ],
  },
  {
    key: "taipei",
    localNameIsZhHant: true,
    center: { lat: 25.0478, lng: 121.517 }, // 台北車站
    mustSee: [
      {
        id: "Taipei 101",
        names: ["台北101", "臺北101", "Taipei 101"],
        lat: 25.034,
        lng: 121.5645,
      },
      {
        id: "National Palace Museum",
        names: ["國立故宮博物院", "故宮博物院", "National Palace Museum"],
        lat: 25.1024,
        lng: 121.5485,
      },
      {
        id: "Chiang Kai-shek Memorial Hall",
        names: [
          "中正紀念堂",
          "國立中正紀念堂",
          "Chiang Kai-shek Memorial Hall",
        ],
        lat: 25.0346,
        lng: 121.5218,
      },
      {
        id: "Longshan Temple",
        names: ["龍山寺", "艋舺龍山寺", "Longshan Temple"],
        lat: 25.0372,
        lng: 121.4999,
      },
      {
        id: "Shilin Night Market",
        names: ["士林夜市", "Shilin Night Market"],
        lat: 25.088,
        lng: 121.5241,
      },
      {
        id: "Ximending",
        names: ["西門町", "Ximending"],
        lat: 25.0421,
        lng: 121.5081,
      },
      {
        id: "Sun Yat-sen Memorial Hall",
        names: ["國父紀念館", "國立國父紀念館", "Sun Yat-sen Memorial Hall"],
        lat: 25.0401,
        lng: 121.5603,
      },
      {
        id: "Huashan 1914 Creative Park",
        names: [
          "華山1914文化創意產業園區",
          "華山1914",
          "Huashan 1914 Creative Park",
        ],
        lat: 25.0442,
        lng: 121.5293,
      },
      {
        id: "Dihua Street",
        names: ["迪化街", "Dihua Street"],
        lat: 25.056,
        lng: 121.51,
      },
      {
        id: "Elephant Mountain",
        names: ["象山", "Elephant Mountain", "Xiangshan"],
        lat: 25.0272,
        lng: 121.5707,
      },
      {
        id: "Raohe Night Market",
        names: ["饒河街觀光夜市", "饒河夜市", "Raohe Night Market"],
        lat: 25.051,
        lng: 121.5776,
      },
      {
        id: "National Taiwan Museum",
        names: ["國立臺灣博物館", "國立台灣博物館", "National Taiwan Museum"],
        lat: 25.0427,
        lng: 121.515,
      },
      {
        id: "Xingtian Temple",
        names: ["行天宮", "Xingtian Temple"],
        lat: 25.063,
        lng: 121.5339,
      },
      {
        id: "Taipei Fine Arts Museum",
        names: ["臺北市立美術館", "台北市立美術館", "Taipei Fine Arts Museum"],
        lat: 25.0724,
        lng: 121.5246,
      },
    ],
  },
];

function arg(name: string): string | undefined {
  const i = process.argv.findIndex(
    (a) => a === `--${name}` || a.startsWith(`--${name}=`),
  );
  if (i < 0) return undefined;
  const a = process.argv[i];
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : process.argv[i + 1];
}

function loadEnv() {
  try {
    const envContent = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
    for (const line of envContent.split(/\r?\n/)) {
      const match = line.trim().match(/^([A-Z_][A-Z0-9_]*)="?([^"]*?)"?$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
    }
  } catch {}
}

async function main() {
  const source = arg("source") ?? "osm";
  if (source !== "osm" && source !== "both") {
    throw new Error(`--source must be osm or both, got ${source}`);
  }
  const cityKey = arg("city");
  const cities = cityKey ? CITIES.filter((c) => c.key === cityKey) : CITIES;
  if (cities.length === 0) {
    throw new Error(
      `--city must be one of ${CITIES.map((c) => c.key).join(", ")}`,
    );
  }

  // The daily call budget in googleFetch would otherwise need the database.
  process.env.SHARED_STATE = "memory";
  const { createOsmFetcher } =
    await import("@/lib/experimental/osmPlaceSource");
  const { createSitelinkFetcher } =
    await import("@/lib/experimental/wikidataSitelinks");
  const { evaluateCity, formatReport, parseGoogleNearby } =
    await import("@/lib/experimental/placeSourceEval");

  let fetchGoogle:
    | ((
        coords: { lat: number; lng: number },
        types: readonly string[],
        radius: number,
      ) => Promise<GoogleEvalPlace[] | undefined>)
    | undefined;
  if (source === "both") {
    loadEnv();
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey && process.env.MOCK_PLACES !== "1")
      throw new Error("GOOGLE_PLACES_API_KEY is not set");
    const { googleFetch } = await import("@/lib/googleFetch");
    fetchGoogle = async (coords, types, radius) => {
      try {
        const res = await googleFetch(NEARBY_SEARCH_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey ?? "",
            "X-Goog-FieldMask": GOOGLE_EVAL_FIELD_MASK,
          },
          body: JSON.stringify({
            includedTypes: types,
            maxResultCount: GOOGLE_MAX_RESULTS,
            languageCode: "zh-TW",
            locationRestriction: {
              circle: {
                center: { latitude: coords.lat, longitude: coords.lng },
                radius,
              },
            },
            rankPreference: "POPULARITY",
          }),
        });
        if (!res.ok) {
          console.warn(
            `[eval] Google Nearby HTTP ${res.status} for ${types.join(",")}`,
          );
          return undefined;
        }
        return parseGoogleNearby(await res.json());
      } catch (err) {
        console.warn("[eval] Google Nearby failed:", err);
        return undefined;
      }
    };
  }

  const deps = {
    fetchOsm: createOsmFetcher(),
    fetchSitelinks: createSitelinkFetcher(),
    ...(fetchGoogle ? { fetchGoogle } : {}),
  };

  const reports = [];
  for (const city of cities) {
    console.error(`[eval] ${city.key}…`);
    reports.push(await evaluateCity(city, deps));
  }
  console.log(
    `# Place source evaluation (${source === "both" ? "OSM vs Google" : "OSM only"})\n`,
  );
  console.log(formatReport(reports));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
