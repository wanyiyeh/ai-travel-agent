---
status: in-progress # draft | approved | in-progress | done
branch: claude/nice-bardeen-yna4bf
issue: 585
created: 2026-12-26
---

# PLAN-015：OSM 行程的地圖（MapLibre + OpenFreeMap）

## 目標

日本、韓國的新行程已經對所有人改用 OpenStreetMap（OSM）的地點（#529），但切到地圖模式只看到「這份行程暫時沒有地圖」（`src/components/ViewContent.tsx`）。這份計畫讓 OSM 行程有自己的地圖：標出每天的景點、三餐、住宿與順序，不呼叫 Google、不需要金鑰、不計費。

方向在 [ADR-0020](../adr/0020-osm-by-country-after-quality-gate.md) 已決定（MapLibre 加 OpenFreeMap，不穩時改自己放 Protomaps 檔案）。實作的選擇見 [ADR-0050 草稿](../adr/0050-maplibre-openfreemap-for-osm-trip-maps.md)。

## 非目標

- **Google 行程的地圖不變**：Google 的地點不能放在別家的地圖上（ADR-0020）。所以 #239（`dev:free` 的 Google 地圖會計費）在 Google 行程上仍然存在
- 真實的道路或大眾運輸路線：跟現在的 Google 地圖一樣畫直線，實際導航開 Google 地圖
- 自己架設圖磚（Protomaps）：只保留可以替換的設計，服務不穩時另開 issue
- 在地圖上編輯行程、搜尋地點、顯示行程以外的店家
- 票券版行程頁的地圖版面（#398）、分享頁的路線圖（#461）、離線地圖
- 深色底圖：第一版深淺色模式都用同一個淺色底圖

## 驗收條件

- OSM 行程切到地圖模式會看到地圖，不再顯示「這份行程暫時沒有地圖」；公開範例（唯讀）也看得到
- 功能與 Google 版相同：全部天數／單日切換、每天的顏色、站序編號、住宿與三餐標記、依當天順序的連線（含拖拉過的餐點，ADR-0010）、自動縮放到看得到所有標記
- 點標記顯示名稱、原文名稱、介紹與「在 Google 地圖開啟」（`buildItemMapsUrl`）；點連線開啟當天的 Google 地圖導航（`buildDirectionsUrl`）
- 地圖上看得到 OpenFreeMap、OpenMapTiles、OpenStreetMap 的出處，手機上也不被遮住
- 底圖的城市與行政區優先顯示繁體中文，沒有時依序退回其他中文、拉丁拼音加當地文字；街道與店家大多沒有中文，照退回的方式顯示（見 ADR-0050 的抽查）
- 開 OSM 行程的地圖時，瀏覽器不向任何 Google 網域送出地圖請求，也不呼叫 `enrich` 路由（瀏覽器檢查）
- 圖磚讀不到時顯示說明，日期按鈕與切回列表仍可用，頁面不壞掉
- 列表模式不下載地圖程式（MapLibre 只在打開地圖時載入）
- CSP 只新增實際用到的主機，設 `CSP_ENFORCE=1` 時地圖正常
- 標記可以用鍵盤操作、有可讀的名稱；手機上可點範圍至少 44×44
- Google 行程的地圖外觀與行為不變

## 邊界情況

- **某一站沒有座標**（例如使用者自訂的項目）：不畫這一站，編號照整天的站序；整天都沒有時顯示「此天尚無座標資料」
- **只有住宿或餐點有座標**：照樣顯示地圖，不當成沒有資料（現在的元件只看景點，日期按鈕會不見）
- **連住幾晚同一間、地點很近**：同一個座標的住宿只畫一個標記；景點重疊時仍然點得到
- **只有一個點**：自動縮放要有上限，不要放到最大
- **跨城市或跨國行程**：「全部天數」縮放到涵蓋所有城市
- **圖磚服務中斷、被擋廣告外掛擋掉、沒有網路、瀏覽器不支援 WebGL**：顯示說明並引導切回列表
- **來回切換列表與地圖**：離開時釋放地圖，不累積 WebGL context
- **列印與下載 PDF**：照舊用列表，不受影響
- **手機**：單指滑動不要讓人卡在地圖裡捲不動頁面（Google 版現在是 `gestureHandling="greedy"`，第一版用 MapLibre 的 cooperative gestures，使用者 2026-12-26 核准，實測後微調）

## 成本

- Google 0 次、Claude 0 次。`npm test`、`npm run dev:free` 都免費
- OpenFreeMap 免費、不需要金鑰，也沒有公布瀏覽次數上限；不保證服務，可能隨時停止
- 自動化測試不連圖磚服務，用假的樣式檔；只有人工檢查時連真的圖磚

## 設計摘要

```mermaid
flowchart LR
  V[ViewContent 地圖模式] -->|placeSource = google| G[ItineraryMap<br/>Google 地圖，含補座標]
  V -->|placeSource = osm| O[OsmItineraryMap<br/>用到時才載入]
  G --> S[共用：標記資料、當天順序、日期按鈕、顏色]
  O --> S
  O --> T[OpenFreeMap<br/>樣式、圖磚、字型]
```

- **兩個地圖元件，共用資料整理**：把 `src/components/ItineraryMap.tsx` 裡「從 `days` 收集標記」「用 `buildDayTimeline` 排當天順序」抽成純函式並加測試，日期按鈕抽成共用元件。Google 版保留補座標（`enrich`）的流程；OSM 版的座標永久保存（ADR-0024），所以沒有這一段。
- **不做「地圖供應商」抽象層**：兩邊的標記、彈出視窗、連線 API 差很多，而且 Google 版最後會刪掉。只共用與地圖無關的部分。
- **圖磚位址集中在一個檔**（例如 `src/lib/osm/mapStyle.ts`）：樣式網址、出處、語言順序都在這裡，CSP 也從這裡讀主機。之後換成 Protomaps 只改這個檔。
- **中文地名**：載入樣式後，把文字圖層的 `text-field` 改成依序取 `name:zh-Hant`、`name:zh`、樣式原本的「拉丁拼音加當地文字」。`name:zh` 可能是簡體，或像「东京都/東京都」這樣混寫。行程自己的標記用地點檔的中文譯名，不受底圖影響。
- **畫面**：新元件照 `.claude/rules/ui.md`，放 `src/components/itinerary/`，用語意 token 與 `ui/` 元件。每天的顏色要能傳給 MapLibre 的連線，新增的 token 照規則登記。
- **隱私**：瀏覽器直接向 OpenFreeMap 要圖磚，對方會看到 IP 與正在看的地區。`Referrer-Policy` 已經只送網域，不會送出行程編號。`src/app/privacy/page.tsx` 補上說明與出處。
- **合併方式**：地圖是看得見的新功能，但只取代一段「沒有地圖」的說明，不加開關；完成任務 4 才接上 `ViewContent`，之前的 PR 使用者看不到變化。

## 任務拆解

1. 技術驗證：在 Next.js 16（Turbopack）載入 MapLibre 與它的 worker，`npm run build` 通過；確認東京與首爾的顯示效果（含中文地名）與增加的下載量。結果補進 ADR-0050，使用者確認後才繼續（#586）
2. 抽出共用的標記資料、當天順序與日期按鈕，Google 版改用它們，行為不變，補單元測試（#587）
3. `OsmItineraryMap`：底圖、標記、連線、自動縮放、點標記的資訊、出處；加 `/dev/design` 文件頁（假座標）（#588）
4. 接上 `ViewContent`；錯誤與沒有座標的狀態、手機手勢、鍵盤操作、CSP（#589）
5. 驗證：`dev:free` 的東京、首爾、多城市行程，桌面與手機、深淺色、圖磚中斷、Google 行程沒有變；檢查沒有 Google 請求（#590）
6. 文件遷移（#591）

## 完成後遷移清單

- [ ] 功能頁：`docs/features/osm-trips.md`（畫面那一列）、`docs/features/mobile-layout.md`（若手勢行為不同）
- [ ] ADR：ADR-0050 改成 Accepted
- [ ] `.claude/rules/google-places.md`：「地圖模式顯示『這份行程暫時沒有地圖』」那一段
- [ ] `docs/data-sources.md`、`/privacy#data-sources`：OpenFreeMap、OpenMapTiles
- [ ] `docs/architecture.md`、`README.md`：技術棧的地圖
- [ ] `docs/runbook.md`：圖磚服務中斷時怎麼處理
- [ ] glossary 新詞：圖磚、底圖樣式（若程式碼有對應的識別字）
