# ADR-0054：越南有 Wikidata 條目的宗教用地算宗教場所

日期：2026-12-26
狀態：Accepted

## 背景

河內文廟（Văn Miếu - Quốc Tử Giám）在 OSM 只標 `landuse=religious`，沒有 `amenity=place_of_worship`、`tourism` 或 `historic`，不符合 `CATEGORY_TAGS`，所以沒有匯入。越南約有 1,000 處宗教用地，多數是教堂或村廟的範圍；有 Wikidata 條目、又沒有其他標籤可用的約 10 處，都是真的景點（文廟、順化南郊壇、南定陳廟等）。

## 決策

1. 越南的宗教用地有 Wikidata 條目、又沒有其他類別時，匯入成 `worship`。國家清單是 `RELIGIOUS_LAND_COUNTRIES`（`src/lib/osm/importFeatures.ts`）。
2. 匯入時補上 `amenity=place_of_worship`，之後的打包、排序與介紹照一般宗教場所處理，包括 ADR-0030 的宗教與 Wikidata 檢查。
3. `vietnamese_folk` 加進 `WORSHIP_RELIGIONS`（ADR-0030 預留的做法），玉山祠、白馬殿這類祠廟才會留在地點檔。

## 考慮過的替代方案

- **所有國家都放寬**：日韓泰的地點檔會改變，要重新檢查，目前也沒有發現缺漏。
- **只替文廟補一筆**：最小，但其他同樣標法的景點還是會漏。
- **不要求 Wikidata 條目**：會多出近千筆教堂與村廟的用地，多數跟已有的地點重複。

## 後果

- 日本、韓國、泰國的匯入結果不變。
- 越南多約 1,100 個民間信仰的祠廟，多數沒有知名度，排序時在後面。
- 其他國家發現同樣的缺漏時，加進 `RELIGIOUS_LAND_COUNTRIES` 並重新匯入。

## 相關

#612、[ADR-0030](0030-verify-wikidata-is-the-place-and-allow-listed-religions.md)、[ADR-0052](0052-session-names-and-describes-popular-osm-sights.md)、`src/lib/osm/placeFile.ts`
