# ADR-0064：新加坡的熟食中心依名稱匯入，當成當地餐廳

日期：2026-12-27
狀態：Accepted

## 背景

熟食中心是旅客在新加坡吃飯的主要選擇，在 OSM 標成 `amenity=food_court`，不在 `CATEGORY_TAGS` 裡，所以沒有匯入。同一個標籤也用在商場美食街、咖啡店與學校餐廳：2026-12-26 的資料有 703 個有名稱的 food_court，只有約 100 個是熟食中心，標籤本身分不出來。

## 決策

1. 只有新加坡匯入熟食中心。國家清單是 `HAWKER_CENTRE_COUNTRIES`（`src/lib/osm/hawkerCentres.ts`）。
2. 用名稱判斷（Hawker Centre、Food Centre、Market），或有 Wikidata 條目；同檔另有排除的連鎖店，與名稱看不出來的知名地點（Satay by the Bay 等）。
3. 匯入時種類改成自己的值 `amenity=hawker_centre`，當成可吃午晚餐的當地餐廳，畫面顯示「熟食中心」。同一天的午晚餐盡量不都排熟食中心。
4. 熟食中心大多沒有 Wikidata 條目，仍全部由 session 寫中文名稱（ADR-0052 的範圍外加）。

## 考慮過的替代方案

- **匯入全部 food_court**：美食街是熟食中心的六倍，午晚餐很容易排到商場美食街。
- **所有國家都匯入**：其他國家的地點檔會改變，要重新檢查，目前沒有這個需求。
- **種類沿用 `food_court`**：日本、泰國有幾個因為其他標籤匯入的 food_court，會跟著變成餐廳。

## 後果

- 日本、韓國、泰國、越南的匯入結果不變。
- 名稱不合規則的熟食中心會漏掉，發現時加進 `KNOWN_HAWKER_NAMES`。
- 做馬來西亞時，先看當地的命名再決定要不要加進清單。

## 相關

#687、#675、[ADR-0052](0052-session-names-and-describes-popular-osm-sights.md)、[ADR-0059](0059-osm-meals-prefer-local-food.md)、`src/lib/osm/importFeatures.ts`
