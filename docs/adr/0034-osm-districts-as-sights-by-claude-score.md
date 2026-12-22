# ADR-0034：OSM 的街區（仁寺洞、三清洞）由 Claude 評分決定是不是景點

日期：2026-12-21
狀態：Accepted

## 背景

#491：首爾的必去清單漏掉仁寺洞，明洞只靠明洞天主教堂算命中；首爾第 5 天沒有必去景點。2026-12-21 查 Geofabrik 的日韓資料：

- 仁寺洞（`n415153837`，`place=quarter`，Q488678）在 OSM 上是**地名節點**，沒有 `tourism` 標籤，所以匯入（`src/lib/osm/importFeatures.ts` 的 `CATEGORY_TAGS`）不收。
- 首爾明洞只標成行政區邊界（relation `3884091`，`boundary=administrative`、`admin_level=8`，Q484407），沒有 `place` 標籤，這個決策收不到它（#515）。帶 Q484407 的 `n415145396` 在金海附近，是標錯的 wikidata，ADR-0030 的座標檢查會把連結剔除。
- 阿美橫町已經在地點檔裡（`n4496960001`，`tourism=attraction`，7 分），東京漏掉它是排程沒選到，不是資料問題。
- 東大門設計廣場只是 `building=public` 加 wikidata（`r10647068`），也不在地點檔裡，但不是街區，另開 issue。
- 帶 wikidata 的 `place=neighbourhood|quarter` 很多，而且大多是一般行政區：東京 40 km 內 1,075 個（神樂坂、惠比壽，也有朝日ケ丘一丁目）、首爾 123 個（仁寺洞、三清洞，也有방화동）。只看有沒有 wikidata 分不出「去逛一區」和住宅區。

## 決策

使用者 2026-12-22 同意。

1. **匯入**：`place=neighbourhood|quarter` 且有 wikidata 的，匯入成新類別 `districts`；沒有 wikidata 的不匯入（日本有十幾萬筆）。座標用節點，區域用中心點（沿用 `representativePoint`）。
2. **評分名單**：每個評分城市在原本的景點名單（`SHORTLIST_SIZE`）之外，另加離中心 `SHORTLIST_RADIUS_KM` 內、依版本數排前面的一批街區（新常數 `DISTRICT_SHORTLIST_SIZE`，在 `src/lib/osm/sightScores.ts`）。分開算名額，街區不會擠掉原本的景點。提示詞加一句：街區以「值不值得專程去逛」評分，住宅區、一般行政區給 1～3 分。
3. **是不是景點**：街區只有 Claude 給到門檻以上（新常數 `DISTRICT_MIN_SCORE`）才是景點（`placeTypesOf` 加上 `tourist_attraction`）。沒評到的城市（箱根等）和低分的街區都不是景點，不會出現在行程裡。
4. **類型與停留時間**：街區的類型是我們自己的 `district`，不用 Google 的 `neighborhood`，Google 地點的類型對應不會因此改變。評到門檻的街區同時帶 `tourist_attraction`，規則引擎給它 `landmark` 的停留時間（`src/lib/scheduler/mapPlaceTypeToCategory.ts`，沒有改這個檔）。沒有營業時間，排程當成整天可去。
5. **每天最多一個街區**（使用者 2026-12-23 追加）：Claude 給銀座、秋葉原、淺草的分數跟地標一樣高，東京 5 天排進 4 個街區，擠掉了晴空塔和上野公園。分天時（`src/lib/scheduler/partitionCandidatesByDay.ts` 的 `onePerDay`）一天只收一個帶 `district` 類型的地點，裝不下就讓那天少一站，不收第二個。
6. **重新產生地點檔**：用 2026-12-21 的資料重新匯入、翻譯、打包，日韓 35 個城市全部重評（名單變了，分數是同城市相對比較，不能只補新的）。

## 考慮過的替代方案

- **有 wikidata 就當景點**：東京會多出上千個行政區當候選，沒評分的城市會把住宅區排進行程。
- **用 Wikidata 的類別（P31）篩選**：韓國的明洞和방화동都是「大韓民國的洞」，分不出來；還要多查一次 Wikidata。
- **手動維護街區清單**：準確，但每個城市都要人工補，跟其他景點的做法不一致。
- **街區和景點共用 200 個名額**：東京的行政區版本數不少，會擠掉原本名單後段的景點。

## 後果

- 地點檔多一個類別 `districts`，`PLACE_FILE_FORMAT` 不變（舊程式不認得的類別會被 schema 擋下，要先部署新程式再上傳新地點檔）。
- 評分的提示詞變長（每城市多一批街區），費用仍在 ADR-0031 的量級。
- 澀谷十字路口這類沒有 wikidata 的地點仍然不在（#491 的「不做的事」）。
- 只標成行政區邊界的街區（首爾明洞）不在（#515）。
