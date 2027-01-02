---
status: stable
updated: 2027-01-01
source:
  - src/lib/skeletonCopy.ts
  - src/lib/mealLodgingPicks.ts
  - src/lib/itineraryCityGen.ts
  - src/lib/flightDayMeals.ts
  - src/lib/scheduler/placeCandidatesToStopCandidates.ts
  - src/lib/stopSuggestionFallback.ts
  - src/lib/llmInputGuard.test.ts
  - src/app/api/v1/itinerary/[id]/restructure/route.ts
  - src/lib/osm/placeDescriptions.ts
  - src/lib/osm/descriptionStore.ts
  - scripts/osm-describe.ts
  - src/lib/osm/kindLine.ts
adr: [4, 5, 8, 9, 26, 27, 28]
plan: PLAN-002
---

# 地點文案與三餐住宿的挑選

## 一句話

行程裡每個 Google 地點旁邊寫什麼、三餐和住宿選哪家，全部由規則決定，不讓 LLM 拿 Google 的資料去寫或選。

## 流程

```mermaid
flowchart TD
  P[Google 候選池<br/>Nearby / Text Search] --> X["排除同一處的子地點<br/>containingPlaces"]
  X --> S[規則引擎排景點]
  S --> C["buildStopCopy<br/>模板文案"]
  P --> M["pickMeals / pickAccommodation<br/>依候選池順序挑"]
  N[城市完全沒有候選] --> L["LLM 自己推薦店名<br/>輸入沒有 Google 內容"]
  L --> E[enrich-all-stops 查 Google]
```

## 規則 / 狀態

| 項目                 | 怎麼做                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 景點文案             | 主題日的第一站「今天的〇〇從這裡開始。」；整天行程的最後一站「今天的最後一站。」，之後還有固定行程（例如晚間點燈的季節景點）時不加；其他站留白。移動日、出發日不加註記                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 程式的實用說明       | 照舊保留，例如「一日遊：從東京搭火車約 1.5 小時到箱根」「開場前在東京巨蛋附近用餐」                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 地點本身的介紹       | Google 行程不寫，使用者點「照片與詳情」看 Google 自己的內容（ADR-0005）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| OSM 行程的地點介紹   | 打包地點檔後由 Claude 預先寫好（`npm run osm-describe`），只替知名地點寫，越南另外包括評分夠高的景點（`src/lib/osm/placeDescriptions.ts` 的 `isDescribed`），給模型地點檔的資料與城市、位置，不寫評價。存成依地圖格子切分的介紹檔。生成與編輯只讀用到的格子，把介紹寫進景點、三餐、住宿的 `description`，取代模板短句；不知名或查不到時，餐廳、咖啡廳、酒吧與住宿顯示一行種類與料理（`src/lib/osm/kindLine.ts` 的 `kindLineOf`，例如「餐廳・拉麵、日本料理」），景點照上面的規則。住宿卡的介紹由 `src/components/PlaceDescription.tsx` 顯示。[ADR-0026](../adr/0026-llm-place-descriptions-for-osm-trips.md)、[ADR-0027](../adr/0027-describe-only-known-osm-places.md)、[ADR-0028](../adr/0028-kind-line-for-undescribed-osm-meals.md) |
| 三餐                 | 依候選池順序挑第一家沒用過的店；同一天、隔天不重複（以 place ID 判斷，早餐和午餐的搜尋找到同一家也算），候選用完才重複，挑來過最少次的；同一城市住第二段時接著第一段沒用過的店挑，不從頭開始；重新規劃新增的天先避開同一城市保留下來的天已有的店（`pickHistoryAfter`）；點心照飲料輪替；晚餐盡量避開午餐的料理類型（籠統的 `restaurant` 不算，OSM 行程裡當地國家的菜也不算）；OSM 行程的早餐另依營業時間排序、午餐改在當天景點附近找，見 [OpenStreetMap 行程](osm-trips.md)                                                                                                                                                                                                                                                             |
| 移動日的早餐         | 出發城市多挑一天的餐點，只取那天的早餐（[移動日](transit-days.md)、ADR-0009）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 抵達日與回程日的三餐 | 跟景點用同一段可用時間：抵達市區時早已過了用餐時間的餐、出發去機場之後的餐都留空，不補午餐；預訂的餐一律保留，沒填航班時間時每餐都排（`src/lib/flightDayMeals.ts`，#697）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 住宿                 | 住宿候選排第一的那家；「區域」填城市名                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 候選池的順序         | 建池時就依預算、飲食限制、親子、獨旅、帶狗、晚起、溫泉排好（`fetchMealLodgingPools`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 同一處的子地點       | 子地點的 `containingPlaces` 有池中的主地點、相距在距離上限內、名稱開頭不同，且主地點不是公園類、子地點不是獨立目的地，才不進候選池（和平鳥居併入箱根神社，東大寺不併入奈良公園）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 景點建議             | Google 候選用固定文字「靠近您行程中的景點。」，停留時間用規則引擎的對照表；找不到候選時 LLM 自己提建議，當天的名稱只在回應後過濾                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 店名                 | Google 行程顯示 Google 以 `zh-TW` 回傳的名稱，沒有中文就顯示原文；OSM 行程見 [OpenStreetMap 行程](osm-trips.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## 參數

- 子地點的距離上限見 `src/lib/scheduler/placeCandidatesToStopCandidates.ts` 的 `PART_OF_MAX_KM`，公園類與獨立目的地類型見同檔的 `AREA_TYPES`、`DESTINATION_TYPES`（待校準：只以 8 組實測決定）。
- 抵達後多晚還算趕得上一餐，見 `src/lib/flightDayMeals.ts` 的 `LATE_MEAL_GRACE_MINUTES`（待校準）。
- 餐點重複間隔見 `src/lib/mealLodgingPicks.ts` 的 `MIN_REPEAT_GAP_DAYS`；不算同類的料理類型見 `GENERIC_FOOD_TYPES`（已確認）。

## 成本

- 生成時的文案、補文案、三餐住宿挑選、店名翻譯都不再呼叫 LLM。
- OSM 的地點介紹只在打包時花錢（Message Batches）；資料沒變的地點沿用舊介紹。`osm-describe` 預設只印估算，`--sample`、`--submit` 加 `--yes` 才呼叫 Claude。也可以用 `--export`、`--import` 改由 Claude Code session 寫，不付 API 費用（步驟見 [runbook](../runbook.md)）。泰國的介紹都是這樣寫的，只涵蓋熱門城市（[ADR-0052](../adr/0052-session-names-and-describes-popular-osm-sights.md)）。
- `containingPlaces` 加在候選查詢的 Pro field mask 裡，不多付錢。
- 使用者點「照片與詳情」時，Places UI Kit 每打開一次計費一次。

## 已知限制

- 同一景點的中文、英文名稱各一筆時抓不到，可能排成兩站（#272）。
- Google 行程列表上大多數站沒有文案，看不出地點特色。
- Google 沒有中文名稱的店顯示原文（#185）。

## 相關連結

[ADR-0008](../adr/0008-no-google-content-in-llm-input.md)、[ADR-0004](../adr/0004-google-maps-content-storage.md)、[ADR-0005](../adr/0005-place-display-hybrid.md)、[PLAN-002](../plans/PLAN-002-llm-without-google-content.md)、#262、#227
