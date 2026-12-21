# ADR-0028：沒有介紹的 OSM 三餐與住宿，名稱下方用程式組一行種類與料理

日期：2026-12-20
狀態：Accepted

## 背景

[ADR-0027](0027-describe-only-known-osm-places.md) 之後只有知名地點有 Claude 寫的介紹。使用者用 `dev:free` 看東京行程，景點都有介紹，三餐幾乎都沒有，覺得「有的空的、有的有描述不太好」。約 73% 的地點只有種類；餐廳有料理種類的約四成。

## 決策

使用者 2026-12-20 決定：餐廳、速食、咖啡廳、酒吧、住宿沒有介紹時，用程式依 OSM 的種類與料理組一行，例如「餐廳・拉麵、日本料理」「咖啡廳」「民宿」。

- 由 `src/lib/osm/kindLine.ts` 的 `kindLineOf` 組，適用的類別與料理數上限見同檔的 `KIND_LINE_CATEGORIES`、`KIND_LINE_MAX_CUISINES`。
- 只寫我們有中文名稱的料理（`src/lib/osm/placeDetails.ts` 的 `knownCuisineLabels`），不認識的不顯示原文。
- 有 Claude 介紹的知名店仍用介紹。景點不加這行，沒有介紹時照舊用模板短句。
- 在 OSM 地點來源產生候選時放進 `placeDescription`，跟介紹走同一條路寫進項目的 `description`；不呼叫任何 API。

## 考慮過的替代方案

- **種類加營業時間**：資料有的店才有時間，同一天的三餐長短不一；營業時間也會過期。
- **三餐、住宿一律不顯示**：版面一致，但知名店的介紹也要拿掉。
- **Claude 寫有料理或營業時間的店**（約 13.5 萬個、約 US$4–5）：只有種類的仍是空的，沒解決「有的有、有的沒有」。

## 後果

- 每個 OSM 餐廳與住宿名稱下方都有一行；新的料理值沒有中文名稱時只顯示種類，要補就加進 `CUISINE_LABELS`。
- `CUISINE_LABELS` 也是給 Claude 的料理資料（`descriptionInput`），補名稱會讓帶那些料理的知名地點下次打包時重寫介紹。
- 只影響新產生或新換的項目；已存的行程不回頭補。

## 相關

#485、[ADR-0026](0026-llm-place-descriptions-for-osm-trips.md)、[ADR-0027](0027-describe-only-known-osm-places.md)、`src/lib/osm/kindLine.ts`、`src/lib/osm/osmPlaceSource.ts`
