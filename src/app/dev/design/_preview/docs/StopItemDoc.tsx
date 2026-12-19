"use client";

import { StopItem, type StopItemProps } from "@/components/itinerary/StopItem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { Code, DocSection, Example, Usage } from "../chrome/DocKit";
import { allValues } from "../lib/allValues";
import { CURRENCY, DetailsLink, PhotoPlaceholder, SAMPLE_STOPS, ItemActions } from "../itineraryFixtures";

const STATES = allValues<NonNullable<StopItemProps["state"]>>()(["idle", "loading", "dragging"]);

const [FUSHIMI, KIYOMIZU] = SAMPLE_STOPS;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
      <span className="pt-2 font-mono text-xs text-muted-foreground">{label}</span>
      <div className="max-w-2xl">{children}</div>
    </div>
  );
}

export default function StopItemDoc() {
  return (
    <>
      <DocSection id="variants" title="內容組合" hint="Content" description="同一個元件，依資料多寡長出不同樣子；沒傳的欄位就不畫。">
        <div className="flex flex-col gap-4">
          <Row label="完整">
            <StopItem
              index={1}
              {...FUSHIMI}
              currency={CURRENCY}
              rating={4.7}
              details={<DetailsLink />}
              actions={<ItemActions />}
            />
          </Row>
          <Row label="有照片">
            <StopItem
              index={1}
              {...FUSHIMI}
              currency={CURRENCY}
              rating={4.7}
              media={<PhotoPlaceholder />}
              details={<DetailsLink />}
              actions={<ItemActions />}
            />
          </Row>
          <Row label="最少（只有名稱）">
            <StopItem index={2} name="錦市場" />
          </Row>
          <Row label="固定行程">
            <StopItem
              index={3}
              name="京都劇場《獅子王》"
              description="已訂票，時間固定，其他行程繞著它排。"
              fixed
              fixedTime={{ start: "18:30", end: "21:15" }}
              cost={12800}
              currency={CURRENCY}
              actions={<ItemActions />}
            />
          </Row>
          <Row label="警告">
            <StopItem
              index={4}
              name="嵐山竹林"
              description="Google 找到的地點離京都市中心超過 50 公里。"
              warnings={[
                { label: "可疑", reason: "地點可能搜尋有誤" },
                { label: "重複", reason: "第 1 天也安排了這裡" },
              ]}
              durationMinutes={90}
              actions={<ItemActions />}
            />
          </Row>
        </div>
      </DocSection>

      <DocSection id="states" title="狀態" hint="States">
        <div className="flex flex-col gap-4">
          {STATES.map((state) => (
            <Row key={state} label={state}>
              <StopItem index={1} {...KIYOMIZU} currency={CURRENCY} media={<PhotoPlaceholder />} actions={<ItemActions />} state={state} />
            </Row>
          ))}
          <Row label="editor">
            <StopItem
              index={1}
              name={KIYOMIZU.name}
              editor={
                <div className="flex flex-col gap-3">
                  <Input aria-label="景點名稱" defaultValue={KIYOMIZU.name} />
                  <Textarea aria-label="景點描述" defaultValue={KIYOMIZU.description} />
                  <div className="flex gap-2">
                    <Button size="sm">儲存</Button>
                    <Button size="sm" variant="secondary">
                      取消
                    </Button>
                  </div>
                </div>
              }
            />
          </Row>
          <Row label="aside（批次編輯）">
            <StopItem
              index={1}
              {...KIYOMIZU}
              currency={CURRENCY}
              aside={<input type="checkbox" defaultChecked aria-label="保留這個景點" className="size-5 accent-primary" />}
            />
          </Row>
        </div>
      </DocSection>

      <DocSection id="examples" title="組合範例" hint="Examples">
        <Example title="手機寬度：動作移到內容下方" className="max-w-sm">
          <StopItem index={1} {...FUSHIMI} currency={CURRENCY} media={<PhotoPlaceholder />} details={<DetailsLink />} actions={<ItemActions />} />
        </Example>
      </DocSection>

      <DocSection id="usage" title="使用規則" hint="Usage">
        <Usage
          use={[
            <>動作放圓形的 <Code>Button variant=&quot;soft&quot; shape=&quot;round&quot;</Code>，桌機顯示在右側分頁、手機移到內容下方。</>,
            <><Code>details</Code> 放名稱旁的 ⓘ 按鈕；評分傳 <Code>rating</Code>。</>,
            <>只負責畫面：資料、API、拖拉邏輯留在頁面，透過 <Code>media</Code>、<Code>details</Code>、<Code>actions</Code>、<Code>handleProps</Code> 傳進來。</>,
            <>照片用 <Code>PlacePhotoThumb</Code>、詳情用 <Code>PlaceDetailsButton</Code> 放進 slot；有顯示地點名稱的列表要有 <Code>PlaceAttribution</Code>（依行程來源顯示 Google 標誌或 OpenStreetMap 出處）。</>,
            <>dnd-kit 的 <Code>attributes</Code> 與 <Code>listeners</Code> 合併後傳給 <Code>handleProps</Code>，左側兩條線就是把手。</>,
          ]}
          avoid={[<>在元件裡呼叫 API 或讀 store。</>, <>為了某一頁另外複製一份景點列。</>]}
        />
      </DocSection>
    </>
  );
}
