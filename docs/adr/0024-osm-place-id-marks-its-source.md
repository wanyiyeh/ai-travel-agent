# ADR-0024：OSM 地點的 place ID 帶 `osm:` 前綴，存檔與刪座標看地點本身判斷來源

日期：2026-12-19
狀態：Accepted

## 背景

PLAN-010 要讓日韓行程用 OpenStreetMap（OSM）的地點。OSM 的資料可以保存，所以 OSM 地點要留下名稱與座標，不受 Google 條款的限制（[ADR-0004](0004-google-maps-content-storage.md)、[ADR-0006](0006-coordinate-expiry.md)）。

計畫原本寫「白名單依行程來源切換」。動工時發現：白名單在 `src/lib/db.ts` 的 Prisma extension 裡執行，更新行程、寫進垃圾桶或候選紀錄時，它只拿得到要寫入的 JSON，不知道這份行程的來源。`src/lib/coordsPurge.ts` 與 `src/lib/googleContentAudit.ts` 也是逐項看 JSON，垃圾桶與候選紀錄要再用 `itineraryId` 對回行程才知道來源。

## 決策

1. **OSM 地點的 `placeId` 存成 `osm:` 加 OSM 元素編號**（例如 `osm:n123`、`osm:w45`），由 `toOsmPlaceId()` 產生、`isOsmPlaceId()` 判斷（`src/lib/placeStorage.ts`）。只有格式正確的才算 OSM，`osm:ChIJ…` 這種不算。
2. **白名單看地點本身**：OSM 地點保留 `name`、`originalName`（當地原文）與座標，不加 `coordsFetchedAt`；其餘地點照舊。
3. **30 天刪座標跳過 OSM 地點**（`dropExpiredCoords`），稽核走同一套函式，自動涵蓋。
4. **`Itinerary.placeSource`（`google` | `osm`，預設 `google`）仍然加上**，用來決定編輯時向哪個來源查詢；補資料路由（`stops/[stopId]/enrich`、`days/[dayId]/accommodation/enrich`、`enrich-all-stops`）看到 OSM 行程就直接返回，不查 Google。

## 考慮過的替代方案

- **依行程欄位判斷**（計畫原本的寫法）：每次寫入行程、垃圾桶、候選紀錄前都要多查一次行程的來源，刪座標與稽核也要對回行程。查詢變多，而且新增一個寫入地點的地方就可能漏掉，結果是刪掉不該刪的 OSM 座標，或留下 Google 名稱。

## 後果

- 任何存下來的地點自己說明來源，不必知道它屬於哪份行程。
- 產生 OSM 候選的程式（#477）要用 `toOsmPlaceId()` 給 ID，不可直接用 OSM 編號。
- OSM 地點要新增可保存的欄位（例如詳情卡的營業時間，#479），加進 `placeStorage.ts` 的 OSM 欄位清單。

## 相關

PLAN-010、#476、[ADR-0021](0021-osm-places-as-country-files-on-r2.md)、[ADR-0022](0022-place-source-interface-for-removing-google.md)、`src/lib/placeStorage.ts`、`src/lib/coordsPurge.ts`、`prisma/schema.prisma`
