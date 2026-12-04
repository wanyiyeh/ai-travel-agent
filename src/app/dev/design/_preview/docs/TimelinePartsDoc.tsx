"use client";

import { GripIcon, ItemCard, TimelineMarker, TimeOfDayDivider, TravelConnector } from "@/components/itinerary/TimelineParts";

import { Code, DocSection, Matrix, Usage } from "../chrome/DocKit";
import { StopActions } from "../itineraryFixtures";

export default function TimelinePartsDoc() {
  return (
    <>
      <DocSection
        id="item-card"
        title="項目卡片"
        hint="ItemCard"
        description="StopItem、MealItem、TransitLeg 共用的外框：圓角卡片加右側的動作分頁。自己組新的時間軸列時才直接用。"
      >
        <div className="flex max-w-2xl flex-col gap-3">
          <ItemCard leading={<TimelineMarker tone="stop"><GripIcon /></TimelineMarker>} actions={<StopActions />}>
            <p className="font-semibold">tone=&quot;default&quot;</p>
          </ItemCard>
          <ItemCard tone="transit" leading={<TimelineMarker tone="transit"><GripIcon /></TimelineMarker>} actions={<StopActions />}>
            <p className="font-semibold">tone=&quot;transit&quot;</p>
          </ItemCard>
          <ItemCard leading={<TimelineMarker tone="stop"><GripIcon /></TimelineMarker>} actions={<StopActions />} state="dragging">
            <p className="font-semibold">state=&quot;dragging&quot;</p>
          </ItemCard>
        </div>
      </DocSection>

      <DocSection id="variants" title="時段分隔" hint="TimeOfDayDivider">
        <div className="max-w-2xl">
          <TimeOfDayDivider timeOfDay="morning" />
          <TimeOfDayDivider timeOfDay="afternoon" />
          <TimeOfDayDivider timeOfDay="evening" />
        </div>
      </DocSection>

      <DocSection id="connector" title="景點間交通" hint="TravelConnector">
        <div className="max-w-2xl">
          <TravelConnector>搭乘地鐵約 15 分鐘</TravelConnector>
          <TravelConnector afterMeal>步行約 8 分鐘</TravelConnector>
        </div>
      </DocSection>

      <DocSection id="states" title="把手與標記" hint="TimelineMarker">
        <Matrix
          rows={["stop", "meal", "transit"] as const}
          columns={["static", "drag handle"] as const}
          render={(tone, column) => (
            <TimelineMarker tone={tone} handleProps={column === "drag handle" ? {} : undefined}>
              {tone === "meal" ? <span aria-hidden>☀️</span> : <GripIcon />}
            </TimelineMarker>
          )}
        />
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>每個時段第一個項目前放一次 <Code>TimeOfDayDivider</Code>。</>,
            <>中間隔了一餐時加 <Code>afterMeal</Code>：交通時間仍是從上一個景點算。</>,
            <>StopItem、MealItem 已內含 TimelineMarker，自己組新的時間軸列時才直接用。</>,
          ]}
          avoid={[<>自己畫分隔線或箭頭。</>]}
        />
      </DocSection>
    </>
  );
}
