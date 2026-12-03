"use client";

import { Button } from "@/components/ui/Button";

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

/** Stand-in for PlaceDetailsButton. */
export function DetailsLink() {
  return (
    <Button variant="link" size="sm" className="text-xs">
      📷 照片與詳情
    </Button>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
    </svg>
  );
}

/** The four icon actions a stop has on the itinerary page. */
export function StopActions() {
  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label="編輯">
        <Icon d="M15.232 5.232l3.536 3.536M9 13l6.232-6.232a2.5 2.5 0 113.536 3.536L12.536 16.536 8 18l1-4z" />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="換一個">
        <Icon d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="移到其他天">
        <Icon d="M11 16l4-4m0 0l-4-4m4 4H3m5 4v1a3 3 0 003 3h7a3 3 0 003-3V7a3 3 0 00-3-3h-7a3 3 0 00-3 3v1" />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="刪除">
        <Icon d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
      </Button>
    </>
  );
}

/** 換一家 / 刪除 on a meal. */
export function MealActions({ empty = false, label = "午餐" }: { empty?: boolean; label?: string }) {
  return (
    <>
      <Button variant="link" size="sm" className="text-xs">
        {empty ? `選擇${label}` : "換一家"}
      </Button>
      <Button variant="link-danger" size="sm" className="text-xs">
        刪除
      </Button>
    </>
  );
}
