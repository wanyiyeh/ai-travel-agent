// ADR-0035 (#518): Claude marks which of a scored city's district sights are
// mainly an evening out (新宿ゴールデン街, a bar street mostly shut by day).
// Districts have no opening_hours in OSM, so nothing else tells the scheduler
// not to send someone there at 14:00. Asked once per city after the scores,
// separately from them, so the scores (and osm-must-see) stay as they were.
// Pure: scripts/osm-score.ts makes the requests.

import { z } from "zod";

import { haversineKm } from "@/lib/geo";
import { UNTRUSTED_INPUT_RULE, wrapUntrusted } from "@/lib/untrustedInput";

import type { PackagedPlace } from "./placeFile";
import { displayNameOf, namesOf } from "./placeSearch";
import { isDistrict, placeTypesOf } from "./placeTypes";
import { SHORTLIST_RADIUS_KM } from "./sightScores";

type LatLng = { lat: number; lng: number };

/** A line names at most this many: a few names identify a district. */
const MAX_NAMES_PER_LINE = 3;

/**
 * The districts around `center` that are sights (scored at least
 * DISTRICT_MIN_SCORE), ordered by id so the list gives nothing away. Only
 * these can reach a trip, so only these are asked about.
 */
export function nightDistrictShortlist(
  places: readonly PackagedPlace[],
  center: LatLng,
): PackagedPlace[] {
  return places
    .filter(
      (p) =>
        isDistrict(p) &&
        placeTypesOf(p).includes("tourist_attraction") &&
        haversineKm(center.lat, center.lng, p.lat, p.lng) <=
          SHORTLIST_RADIUS_KM,
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const NIGHT_DISTRICTS_SYSTEM = `你是熟悉日本與韓國的旅遊編輯。使用者訊息裡有一個城市和一份編號的街區清單。請判斷每個街區是不是「晚上才值得去」：

- night 填 true：以酒吧、居酒屋、夜市、夜間娛樂為主，白天大多數店家沒開，旅客通常晚餐後才去（例如酒吧街、橫丁）
- night 填 false：白天就能逛的商圈、老街、購物區，即使晚上也熱鬧（例如銀座、仁寺洞、明洞）
- 拿不準就填 false
- 每個編號都要回答一次，不可以新增清單以外的編號
${UNTRUSTED_INPUT_RULE}`;

export const NightDistrictsReplySchema = z.object({
  places: z.array(
    z.object({
      n: z.number().int(),
      night: z.boolean(),
    }),
  ),
});
export type NightDistrictsReply = z.infer<typeof NightDistrictsReplySchema>;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** OpenStreetMap's own names only (R7: all of it in the user message). */
export function nightDistrictsPrompt(
  city: string,
  shortlist: readonly PackagedPlace[],
): string {
  const lines = shortlist.map((p, i) => {
    const names = [
      ...new Set([displayNameOf(p), ...namesOf(p)].map(oneLine)),
    ].slice(0, MAX_NAMES_PER_LINE);
    return `${i + 1}. ${names.join(" / ")}`;
  });
  return `城市與街區清單：\n${wrapUntrusted(`${city}\n${lines.join("\n")}`)}`;
}

/** The OSM ids of the list Claude marked as night; anything else is not. */
export function readNightDistricts(
  shortlist: readonly PackagedPlace[],
  reply: NightDistrictsReply,
): Set<string> {
  const night = new Set<string>();
  for (const { n, night: isNight } of reply.places) {
    const id = shortlist[n - 1]?.id;
    if (id && isNight) night.add(id);
  }
  return night;
}
