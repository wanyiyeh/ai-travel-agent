"use client";

import dynamic from "next/dynamic";

import { collectMapMarkers } from "@/lib/mapMarkers";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { MAP_DAYS } from "../itineraryFixtures";

const OsmItineraryMap = dynamic(
  () =>
    import("@/components/itinerary/OsmItineraryMap").then(
      (module) => module.OsmItineraryMap,
    ),
  { ssr: false },
);

const MARKERS = collectMapMarkers(MAP_DAYS);
const NO_MARKERS = collectMapMarkers([]);

export default function OsmItineraryMapDoc() {
  return (
    <>
      <DocSection
        id="variants"
        title="行程地圖"
        hint="Map"
        description="圓形是景點（數字是當天第幾站，顏色是哪一天），方形是餐點與住宿。同一個座標只有一個標記，右上角的數字是那裡有幾項。點標記看資訊，點路線開 Google 地圖導航。底圖連到 OpenFreeMap，免費。"
      >
        <Example title="三天：第 1 天的午餐在景點裡，住宿連住兩晚，第 3 天只有一個地點">
          <OsmItineraryMap days={MAP_DAYS} markers={MARKERS} />
        </Example>
      </DocSection>

      <DocSection id="states" title="狀態" hint="States">
        <Example title="沒有座標">
          <OsmItineraryMap days={MAP_DAYS} markers={NO_MARKERS} />
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>
              只用在 OpenStreetMap 來源的行程；<Code>markers</Code> 用{" "}
              <Code>collectMapMarkers</Code> 算好再傳。
            </>,
            <>
              用 <Code>next/dynamic</Code> 加 <Code>ssr: false</Code>{" "}
              載入，打開地圖才下載 MapLibre。
            </>,
            <>
              底圖深淺色模式都是淺色，標記用 <Code>map-*</Code>{" "}
              token，不隨主題變。
            </>,
          ]}
          avoid={[
            <>
              用在 Google 來源的行程：Google
              的地點不能放在別家的地圖上（ADR-0020）。
            </>,
            <>收起或蓋住右下角的出處，授權要求一定要看得到。</>,
          ]}
        />
      </DocSection>
    </>
  );
}
