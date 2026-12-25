# ADR-0041：韓國帶 wikidata 的行政洞邊界（admin_level 8）也匯入成街區，日本不收

日期：2026-12-25
狀態：Proposed

## 背景

[ADR-0034](0034-osm-districts-as-sights-by-claude-score.md) 只匯入 `place=neighbourhood|quarter` 且有 wikidata 的地名，首爾明洞只標成行政區邊界（relation `3884091`，`boundary=administrative`、`admin_level=8`，Q484407），所以不在地點檔裡，必去清單的「明洞」只能靠明洞天主教堂算命中（#515）。使用者決定開放日韓 OSM 給所有人之前要先修好（#529）。

2026-12-25 用 2026-12-20 的 Geofabrik 資料統計帶 wikidata 的 `boundary=administrative` relation，「評分城市」指 `SCORED_CITIES` 中心 `SHORTLIST_RADIUS_KM` 內：

| 國家 | `admin_level`   | 帶 wikidata | 在評分城市內 | 其中已經是街區（同一個 wikidata） | 例子                               |
| ---- | --------------- | ----------- | ------------ | --------------------------------- | ---------------------------------- |
| 韓國 | 8（洞）         | 928         | 744          | 21                                | 明洞、삼성동，也有사당1동、상도4동 |
| 韓國 | 10（里）        | 13          | 12           | 0                                 | 全州附近的里                       |
| 日本 | 8（政令市的區） | 172         | 143          | 0                                 | 花見川区、安佐南区                 |
| 日本 | 9（町、大字）   | 2,696       | 2,238        | 1,034                             | 水江町、上柏尾町                   |
| 日本 | 10（丁目）      | 1,068       | 548          | 277                               | 上麻生六丁目                       |

韓國的觀光街區常常只有行政洞的邊界，沒有地名節點。日本的町與丁目有一半已經有同一個 wikidata 的地名節點，ADR-0034 收過了；還沒收的多是住宅區的町與丁目，政令市的區太大，不是「去逛一區」的範圍。

## 決策

1. **匯入**：韓國的 `boundary=administrative`、`admin_level=8` relation，有 wikidata 的匯入成 `districts`，座標用邊界的中心點（沿用 `representativePoint`）。日本與其他層級不收。
2. **去重複**：同一個 wikidata 已經有地名節點或其他地點時，只留原本那筆，不收邊界。
3. **評分**：跟 ADR-0034 的街區共用名額（`DISTRICT_SHORTLIST_SIZE`），依版本數排；評到 `DISTRICT_MIN_SCORE` 才是景點，其餘規則（每天最多一個街區、夜間街區）不變。
4. **重新產生韓國地點檔**：重新匯入、抓 wikidata、翻譯新增的名稱、打包，韓國的評分城市全部重評（名單變了，分數是同城市相對比較）。重評前用 `npm run osm-score -- kr` 先估價（R1）。日本地點檔不變。

## 考慮過的替代方案

- **日韓都收 `admin_level` 8～10**：日本多出約 1,600 個候選，大多是住宅區的町與丁目，要重評日本 23 個城市，換到的知名街區很少。
- **只把明洞加進白名單**：最快，但下一個只有邊界的街區又要手動加，跟其他街區的做法不一致。
- **在 OSM 上替明洞補 `place=quarter`**：要靠社群編輯，不在本專案範圍；金海那個標錯 wikidata 的點也一樣，由使用者決定要不要去修。
- **邊界另外開名額**：首爾的街區名單不會被擠動，但每個城市的提示詞再變長；先看共用名額時明洞排不排得進名單，排不進再考慮。

## 後果

- 韓國的街區候選從約 120 多到約 840，評分名單仍是每城市 `DISTRICT_SHORTLIST_SIZE` 個，版本數高的行政洞可能擠掉原本名單後段的街區；重評後用 `npm run osm-must-see` 確認首爾、東京不低於 #491 合併後的結果。
- 匯入要多過濾一種 relation，osmium 的 `tags-filter` 加上 `r/admin_level=8`，程式裡再檢查 `boundary=administrative` 與國家。
- `PLACE_FILE_FORMAT` 與類別不變，舊程式也讀得懂新的韓國地點檔。

## 相關

功能頁：[osm-trips.md](../features/osm-trips.md) ／ #515、#529、#491 ／ `src/lib/osm/importFeatures.ts`、`scripts/osm-import.ts`、`src/lib/osm/sightScores.ts`
