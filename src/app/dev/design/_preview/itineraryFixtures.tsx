"use client";

import { Button } from "@/components/ui/button";
import { Info, SquarePen, Trash2 } from "@/components/ui/icons";

// Made-up sample data and stand-ins for the itinerary docs. Nothing here
// calls Google: the real page passes PlacePhotoThumb and PlaceDetailsButton
// into the same slots (and adds GoogleMapsAttribution, see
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
    <Button variant="ghost" size="icon-sm" shape="round" aria-label="照片與詳情" className="-my-1.5">
      <Info />
    </Button>
  );
}

/**
 * The round edit and delete buttons in an item's action tab, shared by
 * stops, meals and transit legs.
 */
export function ItemActions({ onEdit, onDelete }: { onEdit?: () => void; onDelete?: () => void }) {
  return (
    <>
      <Button variant="soft" size="icon-sm" shape="round" aria-label="編輯" onClick={onEdit} data-edit-trigger>
        <SquarePen />
      </Button>
      <Button variant="soft" size="icon-sm" shape="round" aria-label="刪除" onClick={onDelete}>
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
    { day: 4, theme: "由法國前往義大利", cost: 500, kind: "transit" as const, transitTo: "比薩" },
    { day: 5, theme: "比薩斜塔", cost: 500 },
  ],
};

export const TRIP_STOPS = [
  {
    name: "盧森堡公園",
    description: "寬闊的步道與大片樹蔭，坐在綠色鐵椅上看巴黎人散步，很適合排在博物館之間喘口氣。",
    durationMinutes: 75,
    cost: 0,
    rating: 4.7,
  },
  {
    name: "聖日耳曼德佩",
    description: "左岸的咖啡館街區，花神咖啡館與雙叟咖啡館都在這，順路逛書店與小古董店。",
    durationMinutes: 90,
    cost: 450,
    rating: 4.5,
  },
  {
    name: "比薩斜塔",
    description: "奇蹟廣場上的鐘樓，登塔要預約時段；傍晚光線柔和，草地上拍照人也比較少。",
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
