"use client";

import { Button } from "@/components/ui/button";
import { Info, SquarePen, Trash2 } from "@/components/ui/icons";
import type { Day, Stop } from "@/types/itinerary";

// Made-up sample data and stand-ins for the itinerary docs. Nothing here
// calls Google: the real page passes PlacePhotoThumb and PlaceDetailsButton
// into the same slots (and adds PlaceAttribution, see
// .claude/rules/google-places.md).

export const CURRENCY = "JPY";

export const SAMPLE_STOPS = [
  {
    name: "伏見稻荷大社",
    description: "千本鳥居一路爬到稻荷山頂，清晨人少、光線最好。",
    address: "京都府京都市伏見區深草藪之內町68",
    durationMinutes: 150,
    cost: 0,
    timeOfDay: "morning",
    transport: "從住宿搭 JR 奈良線約 10 分鐘",
  },
  {
    name: "清水寺",
    description: "清水舞台俯瞰京都市區，順路走二年坂、三年坂。",
    address: "京都府京都市東山區清水1丁目294",
    durationMinutes: 120,
    cost: 500,
    timeOfDay: "afternoon",
    transport: "搭計程車約 15 分鐘",
  },
  {
    name: "祇園白川",
    description: "石板路與町家，傍晚有機會遇到藝妓。",
    address: "京都府京都市東山區元吉町",
    durationMinutes: 60,
    cost: 0,
    timeOfDay: "evening",
    transport: "步行約 12 分鐘",
  },
] as const;

/** Stand-in for PlacePhotoThumb. */
export function PhotoPlaceholder() {
  return (
    <div
      aria-hidden
      className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-muted text-xl text-muted-foreground"
    >
      🏯
    </div>
  );
}

/** Stand-in for PlaceDetailsButton: the ⓘ next to a place's name. */
export function DetailsLink() {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      shape="round"
      aria-label="照片與詳情"
      className="-my-1.5"
    >
      <Info />
    </Button>
  );
}

/**
 * The round edit and delete buttons in an item's action tab, shared by
 * stops, meals and transit legs.
 */
export function ItemActions({
  onEdit,
  onDelete,
}: {
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <>
      <Button
        variant="soft"
        size="icon-sm"
        shape="round"
        aria-label="編輯"
        onClick={onEdit}
        data-edit-trigger
      >
        <SquarePen />
      </Button>
      <Button
        variant="soft"
        size="icon-sm"
        shape="round"
        aria-label="刪除"
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </>
  );
}

/** 選擇午餐 on an empty meal slot. */
export function PickMealAction({ label = "午餐" }: { label?: string }) {
  return (
    <Button variant="link" size="sm" className="text-xs">
      選擇{label}
    </Button>
  );
}

// France → Italy sample trip, the one in the itinerary mock-up.

export const TRIP_CURRENCY = "TWD";

export const TRIP = {
  title: "法國義大利之旅",
  meta: "2 人・5 天 4 夜",
  days: [
    { day: 1, theme: "抵達法國", cost: 500 },
    { day: 2, theme: "巴黎鐵塔", cost: 500 },
    { day: 3, theme: "法國羅浮宮", cost: 3000 },
    {
      day: 4,
      theme: "由法國前往義大利",
      cost: 500,
      kind: "transit" as const,
      transitTo: "比薩",
    },
    { day: 5, theme: "比薩斜塔", cost: 500 },
  ],
};

export const TRIP_STOPS = [
  {
    name: "盧森堡公園",
    description:
      "寬闊的步道與大片樹蔭，坐在綠色鐵椅上看巴黎人散步，很適合排在博物館之間喘口氣。",
    durationMinutes: 75,
    cost: 0,
    rating: 4.7,
  },
  {
    name: "聖日耳曼德佩",
    description:
      "左岸的咖啡館街區，花神咖啡館與雙叟咖啡館都在這，順路逛書店與小古董店。",
    durationMinutes: 90,
    cost: 450,
    rating: 4.5,
  },
  {
    name: "比薩斜塔",
    description:
      "奇蹟廣場上的鐘樓，登塔要預約時段；傍晚光線柔和，草地上拍照人也比較少。",
    durationMinutes: 120,
    cost: 1050,
    rating: 4.6,
  },
] as const;

export const TRIP_TRANSIT = {
  name: "國際線 巴黎 → 比薩",
  from: "France",
  to: "Italy",
  durationMinutes: 100,
  cost: 3200,
};

const mapStop = (
  id: string,
  name: string,
  originalName: string,
  lat: number,
  lng: number,
  description: string,
): Stop => ({
  id,
  name,
  originalName,
  lat,
  lng,
  description,
  duration_minutes: 60,
  placeId: "osm:n1",
});

const MAP_STAY = {
  name: "淺草示範旅館",
  originalName: "浅草サンプルホテル",
  area: "淺草",
  placeId: "osm:n1",
  lat: 35.7101,
  lng: 139.7935,
};

/** Days for the map: real sights' rough positions, made-up lodging and meals. */
export const MAP_DAYS: Day[] = [
  {
    id: "map-1",
    day: 1,
    theme: "淺草與上野",
    stops: [
      mapStop(
        "m1",
        "淺草寺",
        "浅草寺",
        35.7148,
        139.7967,
        "雷門的大燈籠後面是仲見世通，一路走到本堂。",
      ),
      mapStop(
        "m2",
        "東京國立博物館",
        "東京国立博物館",
        35.7188,
        139.7765,
        "本館看日本美術，逛完可以在庭園休息。",
      ),
      mapStop(
        "m3",
        "上野公園",
        "上野恩賜公園",
        35.7153,
        139.7735,
        "不忍池邊散步，傍晚人比較少。",
      ),
    ],
    meals: {
      breakfast: {
        name: "示範麵包店",
        lat: 35.7112,
        lng: 139.7952,
        placeId: "osm:n1",
      },
      lunch: {
        name: "博物館餐廳",
        lat: 35.7188,
        lng: 139.7765,
        placeId: "osm:n1",
      },
      dinner: {
        name: "示範拉麵",
        lat: 35.7085,
        lng: 139.7745,
        placeId: "osm:n1",
      },
    },
    mealPositions: { lunch: 2 },
    accommodation: MAP_STAY,
  },
  {
    id: "map-2",
    day: 2,
    theme: "澀谷",
    stops: [
      mapStop(
        "m4",
        "明治神宮",
        "明治神宮",
        35.6764,
        139.6993,
        "穿過高大的鳥居與林蔭道到本殿。",
      ),
      mapStop(
        "m5",
        "澀谷十字路口",
        "渋谷スクランブル交差点",
        35.6595,
        139.7005,
        "從旁邊的大樓往下看最清楚。",
      ),
    ],
    accommodation: MAP_STAY,
  },
  {
    id: "map-3",
    day: 3,
    theme: "築地",
    stops: [
      mapStop(
        "m6",
        "築地場外市場",
        "築地場外市場",
        35.6654,
        139.7707,
        "早上最熱鬧，邊走邊吃當早餐。",
      ),
    ],
  },
];
