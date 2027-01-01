---
status: stable
updated: 2027-01-01
source:
  - src/lib/transitStop.ts
  - src/lib/itineraryCityGen.ts
  - src/lib/assembleItineraryDays.ts
  - src/lib/scheduler/departureDayBudget.ts
  - src/lib/transitDayMeals.ts
  - src/lib/restructureTransitMeals.ts
  - src/app/api/v1/itinerary/[id]/restructure/route.ts
  - src/app/api/v1/days/[dayId]/recalculate-transport/route.ts
  - src/app/api/v1/itinerary/[id]/enrich-all-stops/route.ts
  - src/components/TransitLegRow.tsx
adr: [8, 9, 17]
plan:
---

# 移動日

## 一句話

多城市行程裡從一個城市換到下一個城市的那天，怎麼排交通、三餐與抵達後的景點。

## 流程

```mermaid
flowchart TD
  A[出發城市的餐點<br/>多挑一份早餐] --> B[移動日 meals.breakfast]
  P["planTransitDay<br/>LLM 判斷交通方式、車程、抵達時間"] --> T["交通站<br/>kind: transit"]
  I[離島之間<br/>islandHopPlan 用船班資料] --> T
  T --> C[依抵達時間算抵達後能排幾站]
  C --> S[規則引擎排抵達城市的景點]
  D[抵達城市的餐點] --> M[移動日的午餐、點心、晚餐]
```

## 規則 / 狀態

| 項目                   | 怎麼做                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 交通站                 | `stops` 裡的一站，`kind: "transit"`。畫面顯示成虛線框的交通列，不能拖拉、換一個、移到別天或刪除，不佔景點編號                                                                                                                                                                                                                                                                                             |
| 交通站的文字           | LLM 只寫交通工具、路線、大約多久與要確認的班次，不寫地名由來、舊名，不確定的站名不寫（`RIDE_TEXT_RULE`）。用整個地區命名的城市，換成實際抵達的城市再問：「沖繩」問「那霸」（`RIDE_CITY_NAMES`，#734）；當天標題仍用行程的城市名稱                                                                                                                                                                         |
| 其他景點               | 可以拖到交通站前面（出發城市）或後面（抵達城市）                                                                                                                                                                                                                                                                                                                                                          |
| 交通費用               | LLM 估每人單程票價（開車是油錢與過路費）。回傳 0 或不是數字就不存（`withoutZeroFare`），畫面顯示「費用未估算」，舊行程的 0 也一樣                                                                                                                                                                                                                                                                         |
| 早餐                   | 出發城市的 `meals.breakfast`，跟其他天一樣由規則挑選                                                                                                                                                                                                                                                                                                                                                      |
| 午餐、點心、晚餐       | 抵達城市的餐點                                                                                                                                                                                                                                                                                                                                                                                            |
| 重新規劃產生的移動日   | 依序補空位，不為它多查（`fillTransitMeals`）：<br>1. 抵達城市這次本來就要查候選時（新城市、或有新增天數的城市），多挑一天給午餐、點心、晚餐<br>2. 被換掉的舊移動日的餐點：出發城市相同就沿用它的早餐，抵達城市相同就沿用午餐、點心、晚餐（在兩個城市之間插入新城市時，兩天新移動日都補得到）<br>3. 從新城市出發的移動日，早餐在新城市的候選裡多挑一份<br>補不到的留空位；使用者刪掉的餐不補，已有的餐不換 |
| 回程日的景點           | 從一早排到出發前（班機時間減去報到與到機場的時間）。排不下時，比較「從最後一站往前剪」和「先拿掉分數最低的一站、其餘重排」，取站數多的，一樣多取總分高的，所以不會比從尾巴剪少站（`src/lib/scheduler/departureDayBudget.ts` 的 `stopsBeforeCutoff`，#490）                                                                                                                                                |
| 重新規劃後的回程日     | 回程日一定是最後一天，算在調整後的最後一個城市的天數裡。最後一個城市換了（後面加城市、把它移到中間、或刪掉它）時，回程日移到新的最後一個城市，原本城市的景點、三餐與天氣提醒清掉，三餐留空位讓使用者挑（出發前要玩多久因人而異）；使用者訂的固定行程保留（`returnDayIn`，#325、#420）                                                                                                                     |
| 重新規劃時城市換了位置 | 移動日跟著新的下一站：下一站換了就重寫內容；變成最後一個城市就不要它的移動日（改由回程日收尾）；原本的最後一個城市移到中間、後面是既有城市時，新增一個前往那個城市的移動日。天數一起調整，讓既有的天都留著（`src/lib/restructureCities.ts` 的 `relinkCities`；`src/lib/restructureItinerary.ts` 的 `buildCityBlock`，[ADR-0017](../adr/0017-return-day-counts-toward-last-city.md)）                      |
| 重新計算交通           | 交通站保留 LLM 寫的車程；交通站後面第一站寫「抵達〇〇後出發」                                                                                                                                                                                                                                                                                                                                             |
| 補資料                 | 跳過交通站，不拿交通的文字查 Google                                                                                                                                                                                                                                                                                                                                                                       |
| 舊行程                 | 沒有 `kind` 的舊資料，用「移動日、沒有 placeId、不是固定行程、名稱含『前往』」辨認（`isTransitStop`）                                                                                                                                                                                                                                                                                                     |

## 參數

- 沒有回傳抵達時間時的預設值見 `src/lib/itineraryCityGen.ts` 的 `DEFAULT_ARRIVAL_MINUTE`。
- 離島上下船的準備時間見同檔的 `ISLAND_BOARDING_MINUTES`。

## 成本

- 每個移動日呼叫 Claude 一次（`planTransitDay`），離島之間不呼叫。
- 出發城市多挑一份早餐用現有的候選池，不多查 Google。
- 重新規劃只用這次本來就查的候選，不為移動日多查。
- 補資料跳過交通站，比以前少一次 Text Search。

## 已知限制

- 交通站的文字由 LLM 產生，只靠提示詞限制，程式不檢查站名與路線是否真實。
- 舊行程靠名稱辨認交通站，名稱沒有「前往」的會被當成一般景點。
- 規則引擎失敗時的整段 LLM 備援仍會寫早餐站，交通站靠形狀辨認。
- 重新規劃時，原本沒有移動日的地方（例如把新城市加在最後一個城市之後）產生的移動日，早餐和部分餐點仍是空位，要使用者自己挑（#295；#290 決定不為此多查 Google）。

## 相關連結

[ADR-0009](../adr/0009-transit-leg-as-pinned-stop.md)、[ADR-0008](../adr/0008-no-google-content-in-llm-input.md)、[地點文案與三餐住宿的挑選](place-copy-and-meals.md)、#286、#290、#313
