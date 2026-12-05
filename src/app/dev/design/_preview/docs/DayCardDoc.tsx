"use client";

import { useState } from "react";

import { DayCard, DayHeaderAction, type DayKind } from "@/components/itinerary/DayCard";
import { MealItem } from "@/components/itinerary/MealItem";
import { StopItem } from "@/components/itinerary/StopItem";
import { TimeOfDayDivider, TravelConnector } from "@/components/itinerary/TimelineParts";
import { TransitLeg } from "@/components/itinerary/TransitLeg";
import { SquarePen, Trash2 } from "@/components/ui/icons";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";
import {
  CURRENCY,
  DetailsLink,
  ItemActions,
  PickMealAction,
  SAMPLE_STOPS,
} from "../itineraryFixtures";

const KINDS = allValues<DayKind>()(["default", "locked", "transit"]);

const THEMES: Record<DayKind, string> = {
  default: "東山與伏見",
  locked: "環球影城",
  transit: "東京 → 京都",
};

function HeaderActions() {
  return (
    <>
      <DayHeaderAction aria-label="編輯本日" title="編輯本日">
        <SquarePen />
      </DayHeaderAction>
      <DayHeaderAction aria-label="刪除這一天" title="刪除這一天">
        <Trash2 />
      </DayHeaderAction>
    </>
  );
}

/** A full day composed from every itinerary part, as the itinerary page renders it. */
function FullDay() {
  const [collapsed, setCollapsed] = useState(false);
  const [fushimi, kiyomizu, gion] = SAMPLE_STOPS;
  return (
    <DayCard
      day={1}
      theme={THEMES.default}
      totalDurationMinutes={330}
      cost={5200}
      currency={CURRENCY}
      weatherNote="日落約 17:45・這個月常下雨，記得帶傘"
      lodging="Hotel Kanra Kyoto · 烏丸"
      actions={<HeaderActions />}
      collapsed={collapsed}
      onToggleCollapsed={() => setCollapsed((value) => !value)}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3">
          <TimeOfDayDivider timeOfDay="morning" />
          <MealItem mealType="breakfast" name="進進堂 三条河原町店" cost={900} currency={CURRENCY} actions={<ItemActions />} />
        </div>
        <div className="flex flex-col gap-2">
          <TravelConnector>{fushimi.transport}</TravelConnector>
          <StopItem index={1} {...fushimi} rating={4.8} currency={CURRENCY} details={<DetailsLink />} actions={<ItemActions />} handleProps={{}} />
        </div>
        <div className="flex flex-col gap-3">
          <TimeOfDayDivider timeOfDay="afternoon" />
          <MealItem mealType="lunch" name="奧丹 清水" cost={3300} currency={CURRENCY} actions={<ItemActions />} handleProps={{}} />
        </div>
        <div className="flex flex-col gap-2">
          <TravelConnector afterMeal>{kiyomizu.transport}</TravelConnector>
          <StopItem index={2} {...kiyomizu} rating={4.6} currency={CURRENCY} details={<DetailsLink />} actions={<ItemActions />} handleProps={{}} />
        </div>
        <div className="flex flex-col gap-2">
          <TimeOfDayDivider timeOfDay="evening" />
          <TravelConnector>{gion.transport}</TravelConnector>
          <StopItem index={3} {...gion} rating={4.5} currency={CURRENCY} details={<DetailsLink />} actions={<ItemActions />} handleProps={{}} />
        </div>
        <MealItem mealType="dinner" actions={<PickMealAction label="晚餐" />} handleProps={{}} />
      </div>
    </DayCard>
  );
}

export default function DayCardDoc() {
  return (
    <>
      <DocSection id="examples" title="完整的一天" hint="Composition" description="行程頁實際的組合方式：DayCard 包住時段分隔、景點、餐點與交通。點標題可以收合。">
        <div className="max-w-3xl">
          <FullDay />
        </div>
      </DocSection>

      <DocSection id="variants" title="三種日子" hint="Kinds">
        <div className="grid max-w-3xl gap-4">
          {KINDS.map((kind) => (
            <DayCard
              key={kind}
              day={KINDS.indexOf(kind) + 2}
              kind={kind}
              theme={THEMES[kind]}
              transitTo={kind === "transit" ? "京都" : undefined}
              transitActions={kind === "transit" ? <DayHeaderAction>移除城市</DayHeaderAction> : undefined}
              totalDurationMinutes={kind === "locked" ? 600 : 240}
              cost={kind === "locked" ? 9800 : 14170}
              currency={CURRENCY}
              actions={<HeaderActions />}
              collapsed
              onToggleCollapsed={() => {}}
            />
          ))}
        </div>
      </DocSection>

      <DocSection id="states" title="狀態" hint="States">
        <div className="grid max-w-3xl gap-4">
          <Example title="重算交通中：busyLabel 取代時長與花費">
            <DayCard day={1} theme={THEMES.default} busyLabel="更新交通中…" actions={<HeaderActions />} collapsed onToggleCollapsed={() => {}} />
          </Example>
          <Example title="移動日展開：TransitLeg 夾在景點之間">
            <DayCard day={3} kind="transit" theme={THEMES.transit} transitTo="京都" notice="載入地點名稱中…">
              <div className="flex flex-col gap-4">
                <StopItem index={1} name="築地場外市場" durationMinutes={90} cost={2000} currency={CURRENCY} actions={<ItemActions />} />
                <TransitLeg name="新幹線 東京 → 京都" durationMinutes={135} cost={14170} currency={CURRENCY} />
                <StopItem index={2} name="京都塔" durationMinutes={45} cost={900} currency={CURRENCY} actions={<ItemActions />} />
              </div>
            </DayCard>
          </Example>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>標題列的按鈕用 <Code>DayHeaderAction</Code>（只有圖示時加 <Code>aria-label</Code>）；外部連結（導航）傳 <Code>href</Code>。</>,
            <>收合狀態由頁面管理，傳 <Code>collapsed</Code> 與 <Code>onToggleCollapsed</Code>；收合時只剩標題列與分隔線。</>,
            <>移動日、整天鎖定用 <Code>kind</Code>，標題旁會出現對應的標籤。</>,
          ]}
          avoid={[<>在 DayCard 裡算總時長或花費：頁面算好再傳數字。</>, <>在 DayCard 外面再包一層 Card：一天是用分隔線分開，不是卡片。</>]}
        />
      </DocSection>
    </>
  );
}
