---
status: done # draft | approved | in-progress | done
branch: plan-011-osm-opening-hours
issue: 503
created: 2026-12-21
---

# PLAN-011：OSM 行程排程參考營業時間

## 目標

OSM 行程排景點與挑三餐時，參考地點的 `opening_hours`：不把景點排在公休日、不排在關門後的時段，三餐不挑那個時段沒營業的店。`dev:free` 的東京 7 天行程在週一排了新宿御苑（`Mo off`）、午餐排了 17:00 才開的店，使用者照著走會撲空（#484）。Google 行程不能存營業時間（ADR-0004），這是 OSM 行程才做得到的改進。

## 非目標

- 畫面上的「今天公休」提醒
- 國定假日（`PH`）：略過，見 [ADR-0033](../adr/0033-osm-opening-hours-own-subset-parser.md)
- OSM 沒寫的臨時休館（年末休館沒寫在資料裡）
- Google 行程（沒有營業時間，行為不變）
- 單日重新生成、聊天助理、「加景點」建議等編輯路徑；住宿
- 改每天的站數上限

## 驗收條件

- 解析器的單元測試涵蓋：週一公休、跨午夜（`17:00-00:00`、`18:00-04:00`）、多段時段、`24/7`、月日範圍公休（`Dec 26-Jan 10 off`）、`PH` 規則被略過、看不懂的字串回傳 `undefined`
- 景點不會排在 `opening_hours` 明確寫公休的日子（有其他天可放時）
- 景點的時段落在營業時間外時，先在當天調順序，調不開才拿掉
- 早餐、午餐、點心、晚餐不會挑在該時段明確沒營業的店（池子裡有其他選擇時）
- Google 行程的產生結果不變（既有測試全部通過）
- `generateStreamOsm.integration` 加一個案例：公休日的景點與沒開的餐廳不會被排進去
- `npm run osm-must-see`：東京、首爾的行程每天至少排到 1 個必去景點，而且沒有一天因為營業時間變成 0 個（使用者 2026-12-21 改的：參觀時段要整段在營業時間內，必去總數因此下降不算失敗）。首爾第 5 天在改動前就是 0 個，記在 #491
- ADR-0033 已確認並加進 `docs/adr/README.md`；`docs/features/osm-trips.md` 更新

## 邊界情況

- **看不懂或沒有營業時間**：當成「不知道」，跟現在一樣照排
- **沒有日期**（呼叫端沒傳）：不檢查，行為不變
- **每個選擇都公休／沒營業**：照現在的挑法，不留空
- **跨午夜**：`Fr 18:00-04:00` 在週六凌晨也算營業；`17:00-00:00` 的結束是當天 24:00
- **跨年的月日範圍**：`Dec 26-Jan 10 off` 包含 1 月初
- **後面的規則蓋過前面同一天的**：`Mo-Su 10:00-18:00; Mo off` 週一公休（OSM 的規則語意）
- **同一參觀地點的多筆**（`groupId`）：一起換天、一起排
- **抵達日、回程日**：只有一天可放，公休的景點直接換成別的候選，沒有就照排
- **日期與時區**：日期是旅行當地的日期字串，星期幾用 UTC 解析，不受伺服器時區影響

## 成本

無。驗證用 `npm test`、`npm run test:integration`（`MOCK_AI=1`）、`npm run osm-must-see`、`dev:free` 加 `OSM_PLACE_COUNTRIES=JP,KR`，都不呼叫 Google 或 Claude。

## 設計摘要

- **解析器**（[ADR-0033](../adr/0033-osm-opening-hours-own-subset-parser.md)）：`src/lib/osm/openingHours.ts` 的 `isClosedOn(openingHours, date)`、`isOpenAt(openingHours, date, minute)`，回傳 `true`／`false`／`undefined`。只支援常見子集（日韓地點檔 95.2% 的營業時間），整串有一段看不懂就是 `undefined`。
- **規則引擎維持純函式**：`src/lib/scheduler/` 不解析字串、不知道日期。呼叫端把判斷包成函式傳進去：
  - `partitionCandidatesWithSeeds` 新增選項 `closedOn?: (c, dayIdx) => boolean`：公休那天不放；每天都公休的候選照舊可放。
  - `buildDaySkeleton` 新增選項 `closedAt?: (c, minute) => boolean`：排完時段後，時段外的景點先跟當天其他景點換位置，換不開才拿掉。做法比照 `keepOutdoorBeforeSunset`（`src/lib/indoorOutdoor.ts`）。
- **三餐**：`pickMeals` 新增每天的日期；`pickForSlot` 先找那個時段沒有明確關門的店，找不到再退回現在的挑法。各餐的代表時間寫成具名常數，放在 `src/lib/mealLodgingPicks.ts`。保留 `MIN_REPEAT_GAP_DAYS` 與「晚餐避開午餐同類料理」。
- **日期從哪來**：`assembleItineraryDays.ts`、`restructureItinerary.ts` 已用 `dateOfTripDay` 算每天的日期（給日落與天氣用），沿用同一個值傳給景點與三餐。
- **營業時間從哪來**：`PlaceCandidate.openingHours`（`src/lib/osm/osmPlaceSource.ts` 的 `detailsOf`）。Google 候選沒有這個欄位，所以判斷永遠是「不知道」。

## 任務拆解

1. 營業時間解析器 `src/lib/osm/openingHours.ts` 與單元測試（→ #504）
2. 景點分天避開公休日：`partitionCandidatesWithSeeds` 的 `closedOn`，接上觀光日、抵達日、回程日，生成與重新規劃都傳日期（→ #505）
3. 一天內的時段：`buildDaySkeleton` 的 `closedAt`，先調順序、不行再拿掉（→ #506）
4. 三餐避開沒營業的時段：`pickMeals`／`pickForSlot` 帶日期與代表時間（→ #507）
5. 整合測試、`osm-must-see` 與 `dev:free` 驗證、文件（→ #508）

## 完成後遷移清單

- [x] 功能頁：docs/features/osm-trips.md（排程規則、已知限制：假日、臨時休館）
- [x] ADR：docs/adr/0033-osm-opening-hours-own-subset-parser.md（Accepted）
- [x] glossary 新詞（營業時間 `openingHours`）
