---
status: draft
updated: 2026-12-27
source:
  - src/components/WantedPlacesField.tsx
  - src/components/UnplacedWantedCard.tsx
  - src/hooks/useWantedPlacesOffered.ts
  - src/lib/wantedPlaceNames.ts
  - src/lib/wantedPlaces.ts
  - src/lib/unplacedWanted.ts
  - src/lib/scheduler/assignWantedPlaces.ts
  - src/lib/cityStayDays.ts
  - src/lib/tripPlan.ts
  - src/app/api/v1/trip-options/route.ts
  - src/app/api/v1/generate-stream/route.ts
  - src/app/api/v1/itinerary/[id]/unplaced-wanted/route.ts
adr: [56]
plan: PLAN-017
---

# 想去的地方

## 一句話

旅客在表單填想去的景點，產品先排它們，再依旅客的選擇把空檔補滿或留白；排不進去的列出原因，旅客可以自己加。只有 [OpenStreetMap 行程](osm-trips.md)有。

## 流程

```mermaid
flowchart TD
  F[表單：想去的地方、補滿或留白] --> P[planTrip 規劃路線，參考名稱]
  P --> M[在路線上每個城市附近的地點檔比對名稱]
  M -- 找到 --> D[分到各天：近郊的自成一天，市區的依遠近與營業時間]
  M -- 找不到、不是景點、太遠 --> U[config.unplacedWanted]
  D -- 補滿 --> E[規則引擎補景點與三餐]
  D -- 留白 --> K[不補景點，三餐留空位]
  E --> C[存檔前核對最後的行程]
  K --> C
  C -- 不在行程裡 --> U
  U --> R[行程頁「還沒排進去」]
```

## 規則 / 狀態

| 情況                         | 行為                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| 目的地不是 OSM 行程          | 表單不顯示這一欄（`GET /api/v1/trip-options` 判斷）                                          |
| 還沒填任何地方               | 不問補滿或留白，照補滿處理                                                                   |
| 同名的地點                   | 名稱完全相同的優先（前面多了路線城市名也算，車站除外），再選較知名的、離市中心近的           |
| 近郊的地方                   | 以它為中心自成一天，補滿時附近再補景點；產品不再另外排一日遊                                 |
| 排不下                       | 先求排進最多個，再求移動較少，再照填寫順序                                                   |
| 與固定行程衝突               | 固定行程優先                                                                                 |
| 補滿                         | 產品補的景點、一日遊、代表景點只用剩下的時間，不能換掉旅客選的                               |
| 留白                         | 不加旅客沒選的景點；住宿、城市間交通、固定行程照排。沒有景點的天也有三餐空位，可以自己選餐廳 |
| 填的數量夠每天一個，或選留白 | 來回同一城市的行程可以不去別的城市過夜                                                       |
| 地點檔讀不到、規則引擎失敗   | 回覆 `chosen_trip_failed` 請旅客重試，不存行程、不改用 Google 或舊流程；生成額度照扣         |

行程頁的「還沒排進去」：

| 情況                                   | 行為                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| 沒有剩下的地方                         | 整塊不顯示                                                                               |
| 對到的地點名稱跟旅客填的不同，又不能排 | 原因前面寫出找到的是哪個地點（`matched`）                                                |
| 找得到、排不下或沒營業                 | 「加入」：預選有營業、離那天的地點近、站數少的一天；加到當天最後，或換掉一站（進垃圾桶） |
| 找不到、不是景點、離路線太遠           | 只能「移除」                                                                             |
| 交通站、固定行程、整天鎖定的一日遊     | 不能換掉，也不能加進整天鎖定的天                                                         |
| 之後從聊天、重新規劃或手動加進行程     | 不再列出（清單本身不更新，顯示前先略過）                                                 |
| 不是擁有者                             | 看不到清單，API 拒絕                                                                     |

## 參數

- 數量與長度上限見 `src/lib/inputLimits.ts` 的 `MAX_WANTED_PLACES`、`WANTED_PLACE_MAX_LENGTH`；離城市多遠內算附近見 `src/lib/wantedPlaces.ts` 的 `WANTED_PLACE_MAX_KM`。
- 為了排進旅客選的地方，一天最多晚多久開始見 `src/lib/itineraryCityGen.ts` 的 `WANTED_DAY_DELAYS`。

## 成本

比對、分天與事後加入都只讀地點檔或行程本身，不呼叫 Claude 或 Google。路線規劃那次 Claude 呼叫多帶名稱，次數不變。

## 已知限制

- 只認地點名稱，不認人名或主題（「宮崎駿」不會變成吉卜力公園），表單的說明文字有寫。
- 城市名稱會影響路線，但也被當成景點比對：「輕井澤」會對到輕井澤高原教會，「箱根」會說是餐廳或住宿（#658）。
- 只認景點，不認餐廳與住宿；不排在移動日與返程日。
- 路線由模型規劃，不保證經過旅客選的地方所在的城市；沒經過的列為離路線太遠。
- 留白的行程重新規劃後，新增的天仍會補滿（#637）。
- 拖拉景點到沒有景點的天時，途中經過有景點的天會落在中間那天，改用「移到別天」（#641）。

## 相關連結

[ADR-0056](../adr/0056-wanted-places-before-filling.md)、[PLAN-017](../plans/PLAN-017-wanted-places.md)（#622）、聊天加新城市的必去景點見[行程聊天助理](itinerary-chat.md)
