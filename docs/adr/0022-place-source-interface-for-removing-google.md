# ADR-0022：地點與交通時間各有一個用自己詞彙的來源介面，依行程來源切換，逐國移除 Google

日期：2026-12-19
狀態：Accepted（部分被 ADR-0023 取代：決策 1 的「不出現 Google 的類型名稱」）

## 背景

目前程式直接呼叫 Google：找附近與搜尋走 `src/lib/fetchCityRestaurants.ts`（裡面已有只含兩個方法的 `PlaceSource`），文字搜尋、顯示名稱、交通時間分別在 `src/lib/placesTextSearch.ts`、`src/lib/placeDisplay.ts`、`src/lib/distanceMatrix.ts`。參數與回傳值都用 Google 的格式：Google 的地點類型名稱、欄位等級、API key。

PLAN-009 為了快速比較，在 `src/lib/googleFetch.ts` 攔截請求，用 OSM 資料假裝成 Google 的回應（`src/lib/experimental/osmGoogleFetch.ts`）。這樣改動最少，但程式會一直依賴 Google 的格式。

使用者的長期目標是逐步把 Google 移除（2026-12-18），所以接入 OSM 的方式要能讓 Google 最後整個刪掉。

## 決策

1. **地點來源介面**：把 `PlaceSource` 擴充成完整的介面，包含找附近、文字搜尋、用編號找地點、地點詳情、城市中心。參數與回傳值用我們自己的詞彙：自己的地點類別、自己的地點型別；不出現 Google 的類型名稱、欄位等級，也不傳 API key。
2. **交通時間另一個介面**：Google 版包 `distanceMatrix.ts`；OSM 版用 `src/lib/transitEstimate.ts` 估算，實際導航給「在 Google 地圖開啟」的連結。
3. **Google 版在自己的實作裡轉換**：Google 類型與我們類別的對照、欄位等級、API key、計費防護都只留在 Google 實作裡。
4. **一份行程只有一種來源**：由 `Itinerary.placeSource`（`google` | `osm`）決定，從請求一路傳到用介面的地方。新行程由開關決定：目的地全在開放的國家、開關有開，才用 OSM。
5. **逐國移除 Google**：一個國家的 OSM 資料通過品質檢查，就加進開關。沒有新行程用 Google、舊的 Google 行程也有了處理方式後，才刪掉 Google 實作；舊行程怎麼處理到時另外決定。
6. 實驗程式的查詢、排序、合併邏輯搬到正式的 `src/lib/osm/`，拿掉假裝成 Google 格式的部分；`googleFetch.ts` 的攔截不帶進正式流程。

## 考慮過的替代方案

- **在 `googleFetch.ts` 攔截，用 OSM 假裝成 Google 的回應**（PLAN-009 的做法）：改動最少，呼叫端都不用動，但 Google 的格式會一直留在核心程式裡，無法移除 Google；OSM 沒有的欄位（評分、評論數）也得造假。
- **OSM 另寫一條生成流程**：兩邊互不影響，但規則引擎、編輯路由、聊天的修改計畫都要維護兩份。
- **只換找附近、搜尋，交通時間仍用 Google**：Google 的交通時間不能放在別家的地圖上（ADR-0020），OSM 行程不能混用。

## 後果

- 呼叫 `placesTextSearch.ts`、`placeDisplay.ts`、`distanceMatrix.ts` 的地方都要改成經過介面，並把來源從請求傳下去。這是 PLAN-010 最大的改動（#475）。
- 規則引擎用到的 Google 欄位（類型、評分、評論數）要改成中性的欄位；OSM 版用 Wikidata 知名度與打包時算好的分數填。正式公式不改，熱門度的差距在 OSM 這邊先算好。
- 要有測試檢查 OSM 行程從生成到所有編輯操作都不送出 Google 請求。
- [ADR-0004](0004-google-maps-content-storage.md)、[ADR-0006](0006-coordinate-expiry.md)、[ADR-0008](0008-no-google-content-in-llm-input.md) 只約束 Google 實作與 Google 來源的行程。
- 開關關閉時行為要跟現在完全相同，所以 Google 實作的請求內容、欄位等級和計費不能因為重構而改變。

## 相關

[ADR-0020](0020-osm-by-country-after-quality-gate.md)、[ADR-0021](0021-osm-places-as-country-files-on-r2.md)、[PLAN-010](../plans/PLAN-010-osm-trip-generation.md)、#470、#471、#475、#477、`src/lib/fetchCityRestaurants.ts`、`src/lib/googleFetch.ts`、`src/lib/experimental/osmGoogleFetch.ts`、`src/lib/transitEstimate.ts`
