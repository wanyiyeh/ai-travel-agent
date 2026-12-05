"use client";

import { MEAL_LABELS, MealItem } from "@/components/itinerary/MealItem";
import { MEAL_TYPES } from "@/types/itinerary";

import { Code, DocSection, Usage } from "../chrome/DocKit";
import { CURRENCY, DetailsLink, ItemActions, PhotoPlaceholder, PickMealAction } from "../itineraryFixtures";

const SAMPLE_MEALS = {
  breakfast: { name: "進進堂 三条河原町店", cost: 900 },
  lunch: { name: "奧丹 清水", cost: 3300 },
  snack: { name: "中村藤吉 本店", cost: 1200 },
  dinner: { name: "先斗町 魯山", cost: 8000, costFrom: true },
  nightcap: { name: "L'Escamoteur Bar", cost: 2000 },
} as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
      <span className="pt-2 font-mono text-xs text-muted-foreground">{label}</span>
      <div className="max-w-2xl">{children}</div>
    </div>
  );
}

export default function MealItemDoc() {
  return (
    <>
      <DocSection id="variants" title="五種餐點" hint="Meal types" description="標籤由 mealType 決定；午餐、點心、晚餐可以拖拉，早餐與小酌位置固定（沒有握把）。">
        <div className="flex flex-col gap-4">
          {MEAL_TYPES.map((mealType) => (
            <Row key={mealType} label={mealType}>
              <MealItem
                mealType={mealType}
                {...SAMPLE_MEALS[mealType]}
                currency={CURRENCY}
                media={<PhotoPlaceholder />}
                actions={<ItemActions />}
                handleProps={["lunch", "snack", "dinner"].includes(mealType) ? {} : undefined}
              />
            </Row>
          ))}
        </div>
      </DocSection>

      <DocSection id="states" title="狀態" hint="States">
        <div className="flex flex-col gap-4">
          <Row label="空的位置">
            <MealItem mealType="lunch" actions={<PickMealAction label={MEAL_LABELS.lunch.label} />} />
          </Row>
          <Row label="重複出現">
            <MealItem
              mealType="dinner"
              name="一蘭 京都河原町店"
              repeatNote="第 2 次・上次在第 1 天"
              cost={1200}
              currency={CURRENCY}
              actions={<ItemActions />}
            />
          </Row>
          <Row label="訂位（固定行程）">
            <MealItem mealType="dinner" name="菊乃井 本店" description="已訂位 19:00" fixed cost={25000} currency={CURRENCY} />
          </Row>
          <Row label="免費">
            <MealItem mealType="breakfast" name="飯店早餐" description="住宿已含" cost={0} details={<DetailsLink />} />
          </Row>
        </div>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>沒有餐廳時不傳 <Code>name</Code>，顯示虛線的空位置與「選擇午餐」。</>,
            <>可編輯價格時把行內編輯器放進 <Code>costSlot</Code>。</>,
            <>操作按鈕與景點相同：圓形的編輯、刪除（<Code>Button variant=&quot;soft&quot; shape=&quot;round&quot;</Code>）。</>,
            <>訂位類的固定行程加 <Code>fixed</Code>。</>,
          ]}
          avoid={[<>自己畫標籤顏色：由 <Code>mealType</Code> 決定。</>]}
        />
      </DocSection>
    </>
  );
}
