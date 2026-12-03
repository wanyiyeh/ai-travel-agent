"use client";

import { GripIcon, TimelineMarker, TimeOfDayDivider, TravelConnector } from "@/components/itinerary/TimelineParts";

import { Code, DocSection, Matrix, Usage } from "../chrome/DocKit";

export default function TimelinePartsDoc() {
  return (
    <>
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

      <DocSection id="states" title="圓形標記" hint="TimelineMarker">
        <Matrix
          rows={["stop", "meal"] as const}
          columns={["static", "drag handle"] as const}
          render={(tone, column) => (
            <TimelineMarker tone={tone} handleProps={column === "drag handle" ? {} : undefined}>
              {tone === "stop" ? <GripIcon /> : <span aria-hidden>☀️</span>}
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
