# ADR-0031：OSM 景點的 Claude 評分在打包後另跑一次、寫進地點檔

日期：2026-12-20
狀態：Proposed

## 背景

PLAN-010 的正式地點檔只用維基百科版本數（`sitelinks`）當景點知名度（`src/lib/osm/ranking.ts` 的 `sightScore`）。#480 驗收時：

- 必去清單東京 6/14、首爾 7/14，低於 PLAN-009 加了 Claude 評分後的 7/14、9/14。
- 釜山排進夜店、建商樣品屋，沒排甘川文化村、海東龍宮寺：沒有 wikidata 的地點一律最低分，跟知名景點的差距太小，乘上離住宿的距離後，近的冷門地點反而贏（#474 的留言）。

PLAN-009 的試做（`src/lib/experimental/osmSightScores.ts`）讓 Claude 替每個城市最知名的一批景點打 1～10 分，並指出同一個參觀地點的兩筆（皇居／江戸城）。PLAN-010 決定評分在打包時做、生成時不呼叫 Claude。

## 決策

使用者 2026-12-20 決定城市清單、重疊時的分數、韓國補名單三項，其餘是建議：

1. **城市清單**：日本 23 個、韓國 12 個，共 35 個（箱根等 #489 修好再補），寫在程式裡（`src/lib/osm/sightScores.ts`）。
2. **短名單**：每個城市中心一定半徑內的景點，先放有 wikidata 的、依版本數排序；**名單不滿時用沒有 wikidata 的景點補滿**，依資料多寡（名稱語言數、營業時間、網站）排序。日韓同一套規則。名單大小與半徑沿用 PLAN-009 的值，參數見 `src/lib/osm/sightScores.ts` 的 `SHORTLIST_SIZE`、`SHORTLIST_RADIUS_KM`。
3. **一個城市呼叫一次**：`claude-haiku-5-5`。提示詞沿用 PLAN-009，「停留 5 天」改成不指定天數，小城市才適用。城市名稱與地點名稱照 R7 放在 user 訊息、用 `wrapUntrusted` 包起來。
4. **同一個景點在多個城市的名單裡**：用離它最近的城市中心給的分數。
5. **另一支腳本，不放進 `osm-package`**：`npm run osm-score -- <國家>` 讀已打包的地點檔，預設只印城市數、筆數與費用估算（免費）；`--yes` 才呼叫 Claude。原始結果存在 `.cache/osm/sight-scores/<國家>-<版本>.json`（不進 git），已評過的城市不再呼叫；再把分數寫回地點檔。`osm-package` 重新打包時（例如重翻譯名後）若有同版本的評分檔就直接套用，不呼叫 Claude，`osm-package` 維持免費。
6. **地點檔加兩個選填欄位**：`score`（Claude 的 1～10）與 `sameAs`（同一參觀地點的另一筆 OSM id）。分數依 OSM id 存，同一個 wikidata 條目的其他筆共用分數。欄位是選填，`PLACE_FILE_FORMAT` 不變：舊的地點檔沒有分數就照現在排序，舊程式讀到新檔會略過不認得的欄位。
7. **排序**：有 `score` 的景點用它換算的知名度（同 PLAN-009 的 `claudeSightScore`，Claude 給低分的地點跟沒資料的一樣低）；沒評到的照舊用版本數。標了 `sameAs` 的那一筆不當候選。規則引擎的公式不變（PLAN-010 的設計）。

#454 列的其他問題：連鎖店重複已由 `ranking.ts` 的「一個連鎖只取一家」處理；同地點重複由 `withoutDuplicates` 加上 `sameAs` 處理；晴空塔、東京國立博物館沒排進，預期由評分解決，實作後用必去清單重驗（#480）。評分穩定度：分數打包時固定，同一版地點檔每次生成結果一樣；重評才會變動，這次不處理。

**費用**：35 次請求、約 3,700 個地點，連思考 token 約 US$0.04～0.1。跑之前印出估算並先問（R1）。

## 考慮過的替代方案

- **評分放進 `osm-package`**：打包會變成要花錢，重翻譯名後重新打包也要再問一次。
- **評分另存檔案、生成時才合併**（像介紹檔）：多一個要上傳、要對版本的檔案；評分只有數字，地點檔只多約 3,700 筆。
- **只評有 wikidata 的景點**：釜山、濟州、慶州、江陵的名單只有 4～29 個，標錯類別的冷門地點照樣跟知名景點分數接近。
- **用規則壓低沒有 wikidata 的地點**（不呼叫 Claude）：免費，但判斷不出哪些冷門地點其實值得去，PLAN-009 的結果也顯示只靠版本數必去清單較低。

## 後果

- 正式路徑不得引用 `src/lib/experimental/`：評分程式搬到 `src/lib/osm/sightScores.ts`，改用 `PackagedPlace`。
- 新的國家版本（新的 OSM 擷取）要重跑一次 `osm-score`；同版本重新打包沿用評分檔。
- 城市清單以外的地方只有版本數排序；要加城市就改清單、重跑（只評新的城市）。
- 更新 OSM 地點檔的步驟（`runbook.md`）多一步 `osm-score`。

## 相關

#474、#480、#454、#489、PLAN-010、[ADR-0021](0021-osm-places-as-country-files-on-r2.md)、`src/lib/osm/ranking.ts`、`src/lib/experimental/osmSightScores.ts`
