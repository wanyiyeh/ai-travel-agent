---
status: in-progress # draft | approved | in-progress | done
branch: plan-013-chat-must-see
issue: 536
created: 2026-12-25
---

# PLAN-013：OSM 行程從聊天加新城市時先指定必去景點

## 目標

旅客在日韓（OSM）行程的聊天說「加京都兩天，想去清水寺」時，修改計畫帶著比對到的清水寺，確認後重新規劃出來的京都行程裡有它，而且當成一般景點排，不佔一整天。來源是 #533（拆自 #434），做法與取捨見 [ADR-0037](../adr/0037-chat-must-see-sights-for-new-osm-cities.md)。

## 非目標

- Google 行程不做（ADR-0008）；既有城市、既有的某一天加指定景點不做
- 不改舊精靈留下的 `lockedAttractions`（整天鎖定），restructure 端點的既有行為不變
- 不做附近找店，也不做旅遊知識（#364）
- 同名地點不做反問：取第一個結果，靠預覽卡讓旅客確認

## 驗收條件

- OSM 行程「加京都兩天，想去清水寺」：計畫的城市步驟帶著比對到的清水寺（`osm:` place ID），預覽卡列出「必去：清水寺」；確認後，京都的某個觀光日有清水寺，停留時間與時段跟一般景點一樣，那天還有其他景點
- 名稱在新城市附近找不到：不給計畫，回覆說明哪個名稱找不到
- Google 行程或既有城市帶了必去景點：不給計畫，回覆說明（Google 行程改完城市後，可以在那天用「加景點」搜尋）
- 必去景點比新城市的觀光日能放的多（每天上限 × 觀光日數）：不給計畫並說明
- 必去景點在新城市的每一天都沒營業：其他照常產生，套用後的回覆說明這個景點沒排進去
- 從產生計畫到確認套用，不送出任何 Google 請求（沿用 ADR-0025 的檢查）
- 沒有必去景點時，聊天與重新規劃的行為完全不變（既有測試全過）
- `MOCK_AI` 下可以走完整個流程（`dev:free` 不花錢）
- `eval-chat` 新增案例並通過

## 邊界情況

- 旅客說的名稱很短或很常見（「神社」「公園」）：`findByName` 對短名稱只做完全比對；比對到的若不是景點類（餐廳、住宿），當成找不到
- 同一個名稱說兩次、或兩個名稱比對到同一個地點：只算一個
- 新城市只有 1 天（只有抵達的移動日、沒有觀光日）：不給計畫並說明
- 新城市最後一天是回程日：觀光日數照 `planRestructure` 的算法扣掉
- 一份計畫加兩個新城市，各自有必去景點：各自在自己的城市比對與排入
- 地點檔讀不到（R2 失敗）：沿用 OSM 行程編輯的做法回 503，不改用 Google
- 已經存著、還沒確認的舊提案沒有這個欄位：照常套用

## 成本

- 比對與排入不呼叫 Claude、也不呼叫 Google；重新規劃本來就會呼叫 Claude 寫新城市的文案，次數不變。
- 驗收：`eval-chat` 新增約 3 個案例，其中 1～2 個按確認（會重新規劃新城市），各跑 2 次，約 20～30 次 Claude 呼叫、不到 US$0.05。**跑之前先問（R1）**。

## 設計摘要

```mermaid
flowchart LR
  M[旅客：加京都兩天，想去清水寺] --> R[模型：城市步驟<br/>京都 2 天，mustSee: 清水寺]
  R --> P[planRestructure：天數、航班、上限]
  P --> F[比對：京都中心附近的地點檔<br/>取第一個景點類結果]
  F -->|找不到| X[不給計畫，說明]
  F --> C[預覽卡：必去：清水寺]
  C -->|確認| S[restructure：新城市的 buildStayDays<br/>必去景點進 reservedByDay]
  S --> D[規則引擎照平常排時段、營業時間]
```

- **城市步驟**：`src/lib/chat/schemas.ts` 的 `RouteCity` 加 `mustSee: string[] | null`（旅客說的名稱）。提示詞說明只在 OSM 行程的新城市填。
- **比對**：在 `src/lib/chat/assistant.ts` 產生計畫之後、跟 `citiesOutsideOsmTrip` 同一段做（要讀地點檔，是 async）。新城市中心用 `getCityCenter`，名稱用目前請求的地點來源 `searchText`，排除餐廳與住宿（沿用 `src/lib/itineraryCityGen.ts` 的 `isMealOrStay` 判斷，需要時匯出）。比對到的地點（`PlaceCandidate`，OSM 內容可以存，ADR-0024）寫進計畫的城市步驟。上限常數放在 `src/lib/chat/restructureProposal.ts` 最上方。
- **預覽卡**：`CityPreview` 加必去景點名稱，`src/lib/chat/display.ts` 的 `describePlanCities`（`src/components/chat/ChatPanel.tsx` 顯示）多一行。
- **重新規劃**：`src/lib/restructureItinerary.ts` 的 `CitySchema` 加 `mustSee`（地點），新城市呼叫 `buildStayDays` 時帶進去。`src/lib/cityStayDays.ts` 的 `StayDaysInput` 加 `mustSee`，從第一個觀光日開始每天最多放上限個，跟季節亮點、取景地共用 `seasonalByDay`（`generateDayStopsViaScheduler` 的 `reservedByDay`），規則引擎照平常排。
- **沒排進去的提醒**：套用後比對新的天裡有沒有每個必去景點的 place ID，沒有的寫進 `RestructureResult.warnings`，確認的回覆列出來。

## 任務拆解

1. （#537）規則引擎：`StayDaysInput.mustSee` 進 `seasonalByDay`；單元測試涵蓋放得下、跟季節亮點同一天、每天上限、那天公休
2. （#538）重新規劃：`CitySchema.mustSee`、新城市帶進 `buildStayDays`、沒排進去的 `warnings`；整合測試用 OSM 地點檔，確認不送 Google 請求
3. （#539）聊天：`RouteCity.mustSee`、比對、各種不給計畫的情況、預覽卡、提示詞、`MOCK_AI` 假回覆；單元與整合測試
4. （#540）`eval-chat` 新增案例（要用真的 OSM 地點檔建立行程來源）；使用者同意後實跑（R1），結果寫進 PR
5. （#541）文件：功能頁、已知限制、glossary

## 完成後遷移清單

- [ ] 功能頁：`docs/features/itinerary-chat.md`（規則、已知限制拿掉這一項）、`docs/features/osm-trips.md`
- [ ] ADR：ADR-0037 已是 Accepted，有改動再補
- [ ] glossary 新詞：必去景點（`mustSee`）
