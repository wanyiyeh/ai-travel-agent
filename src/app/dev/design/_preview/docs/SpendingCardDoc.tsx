"use client";

import { useState } from "react";

import { SpendingCard } from "@/components/itinerary/SpendingCard";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { TRIP, TRIP_CURRENCY } from "../itineraryFixtures";

const DAYS = TRIP.days.map((day) => ({ label: `第 ${day.day} 天`, cost: day.cost }));
const TOTAL = DAYS.reduce((sum, day) => sum + day.cost, 0);

export default function SpendingCardDoc() {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <DocSection id="states" title="收合與展開" hint="States">
        <div className="grid max-w-2xl gap-6 sm:grid-cols-2">
          <Example title="可展開（點箭頭）">
            <SpendingCard
              total={TOTAL}
              currency={TRIP_CURRENCY}
              days={DAYS}
              expanded={expanded}
              onToggleExpanded={() => setExpanded((value) => !value)}
            />
          </Example>
          <Example title="展開">
            <SpendingCard total={TOTAL} currency={TRIP_CURRENCY} days={DAYS} expanded onToggleExpanded={() => {}} />
          </Example>
          <Example title="沒有每日明細：不顯示箭頭">
            <SpendingCard total={TOTAL} currency={TRIP_CURRENCY} />
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>總額與每日金額由頁面加總好再傳；展開狀態由頁面管理（<Code>expanded</Code>、<Code>onToggleExpanded</Code>）。</>,
            <>放在側欄最上方，寬度跟著側欄。</>,
          ]}
          avoid={[<>拿來顯示預算上限或實際花費：這張卡只放 AI 的預估。</>]}
        />
      </DocSection>
    </>
  );
}
