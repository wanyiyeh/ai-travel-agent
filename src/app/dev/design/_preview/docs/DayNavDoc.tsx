"use client";

import { useState } from "react";

import { DayNav } from "@/components/itinerary/DayNav";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { TRIP } from "../itineraryFixtures";

const THEMES = TRIP.days.map((day) => day.theme);

export default function DayNavDoc() {
  const [active, setActive] = useState(2);
  return (
    <>
      <DocSection id="variants" title="天數" hint="Days" description="點圓點切換；深色的是目前看到的那一天。滑過或用鍵盤聚焦圓點時，提示框顯示天數與主題，按 Esc 收起。">
        <div className="flex gap-12">
          <Example title={`5 天，目前第 ${active} 天`}>
            <DayNav days={THEMES.length} themes={THEMES} active={active} onSelect={setActive} />
          </Example>
          <Example title="12 天">
            <DayNav days={12} active={7} onSelect={() => {}} />
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>傳 <Code>themes</Code>（每天的主題）讓提示框顯示「第 1 天／抵達法國」；提示框用 <Code>aria-describedby</Code> 連到圓點，螢幕閱讀器會讀出主題。</>,
            <>放在行程欄左側並 <Code>sticky</Code>；目前是第幾天由頁面依捲動位置算好傳 <Code>active</Code>。</>,
            <><Code>onSelect</Code> 捲到那一天的 DayCard（DayCard 的 <Code>id</Code>）。</>,
          ]}
          avoid={[<>在手機寬度顯示：空間不夠時隱藏，改用一般捲動。</>]}
        />
      </DocSection>
    </>
  );
}
