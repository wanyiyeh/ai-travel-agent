"use client";

import { TripHeader } from "@/components/itinerary/TripHeader";
import { Button } from "@/components/ui/Button";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { Icon, TRIP } from "../itineraryFixtures";

/** 輸出成 PDF、刪除行程、編輯偏好 as on the mock-up. */
export function TripActions() {
  return (
    <>
      <Button variant="ghost" size="sm">
        <Icon d="M12 15V3m0 0l-4 4m4-4l4 4M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
        輸出成 PDF
      </Button>
      <Button variant="ghost" size="sm">
        <Icon d="M6 7h12M10 11v6m4-6v6M7 7l1 12a1.5 1.5 0 001.5 1.4h5a1.5 1.5 0 001.5-1.4L17 7M9.5 7V4.5h5V7" />
        刪除行程
      </Button>
      <Button variant="ghost" size="sm">
        <Icon d="M15.232 5.232l3.536 3.536M9 13l6.232-6.232a2.5 2.5 0 113.536 3.536L12.536 16.536 8 18l1-4z" />
        編輯偏好
      </Button>
    </>
  );
}

export default function TripHeaderDoc() {
  return (
    <>
      <DocSection id="variants" title="內容組合" hint="Content">
        <div className="flex max-w-3xl flex-col gap-6">
          <Example title="完整：名稱、人數天數、頁面動作">
            <TripHeader title={TRIP.title} meta={TRIP.meta} actions={<TripActions />} />
          </Example>
          <Example title="最少：只有名稱">
            <TripHeader title="京都三日" />
          </Example>
          <Example title="自訂圖示">
            <TripHeader title="首爾週末" meta="1 人・2 天 1 夜" icon={<span className="text-xl" aria-hidden>🌸</span>} />
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>每個行程頁頂端放一次；頁面動作用 <Code>Button variant=&quot;ghost&quot; size=&quot;sm&quot;</Code> 傳進 <Code>actions</Code>。</>,
            <><Code>meta</Code> 由頁面組好字串，例如「2 人・5 天 4 夜」。</>,
          ]}
          avoid={[<>在標題區放主要動作（primary）：行程頁的主要互動是聊天與拖拉。</>]}
        />
      </DocSection>
    </>
  );
}
