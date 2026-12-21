# STATUS

更新：2026-12-21

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

分支 `plan-011-osm-opening-hours`，PR #509：[PLAN-011](plans/PLAN-011-osm-opening-hours.md)（父 issue #503，子 issue #504～#508）的程式與文件都已完成，**等使用者說「合併」**。OSM 行程排程讀營業時間：景點不排在公休日、一天內時段外的先換順序再拿掉、三餐不挑沒營業的店（[ADR-0033](adr/0033-osm-opening-hours-own-subset-parser.md)）。沒有 migration。

景點的時段要整段都在營業時間內（使用者 2026-12-21 決定：地點會準時關門，不接受被截短的參觀）。代價是 `osm-must-see` 的東京從 9/14 變 8/14、11 站（上野那天三個地點都 17:00 關門，東京國立博物館被拿掉）；首爾 9/14、12 站不變。使用者提議驗收標準改成「每天都排到 1～2 個必去景點」：東京每天都有（第 4 天只有上野恩賜公園），首爾第 5 天一個都沒有（跟營業時間無關，改動前就這樣），怎麼算還在等使用者決定。

解析器在 2026-12-17 版日韓地點檔看得懂 96.8% 的營業時間。已知限制開了 #510（國定假日、臨時休館）、#511（重新規劃新增的移動日與三餐沒有日期）。

今天稍早合併：#500、#497、#489、#490；依賴套件 #495、#488，新版 `@anthropic-ai/sdk` 1.22 還沒真的呼叫過 Claude，下次生成行程時留意。

[PLAN-010](plans/PLAN-010-osm-trip-generation.md)（#470）已結案，功能說明在 [OpenStreetMap 行程](features/osm-trips.md)。R2 上是日韓的 `2026-12-17` 版；Vercel Production 設了 `R2_*`（唯讀）與 `OSM_PLACE_COUNTRIES=JP,KR`。

## 下一步

1. PR #509：使用者手動用 `dev:free` 試一份東京 7 天行程（`$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`），看週一沒有新宿御苑、午餐沒有晚上才開的店，再決定合併。合併後確認 `main` 的 CI。
2. OSM 的其他後續：#491（要重匯、重新打包、重評部分城市，付費先問）；#510、#511；迪士尼樂園沒被排進行程、「本殿」名稱太籠統（#480 留言）要不要開 issue 由使用者決定。
3. 安全性：#250（CSP 從 Report-Only 改成強制執行）。
4. Vercel 用量：一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB）。
5. 聊天：#434 先觀察；#363、#364 之後再設計。
6. 使用者操作：#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **OSM 本機檔案**：主目錄的 `.cache/osm/` 已從 R2 補回（不再用 worktree，避免 R9）。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
- **OSM 檢查**：`npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（本機已建，見腳本開頭）。
- **OSM 本機環境**：`$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`；`.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`（兩邊現在是同一版）。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
- **譯名**：原檔在使用者自己的 repo `C:\Users\whps4\osm-translate`（Gemini），打包用 `output/{jp,kr}.csv`。重翻的 181 筆已是人工覆寫。翻譯程式從快取重建的檔（`output/rebuilt-{jp,kr}.csv`）跟現在的 `jp.csv` 有 911 列不同（`kr.csv` 49 列，多是連鎖店名），不要拿重建的檔取代。
- OSM 的已知限制：車站名稱有時不帶「站」（#486）、連鎖分店因為品牌的 wikidata 被當成知名地點（#487）、營業時間不知道假日（#510）。
- 本機 npm 10.9 跑 `npm update`／`npm audit fix` 會遇到 arborist 的 `edgesOut` bug，改用 `npx npm@11 update <套件>`。
- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""` 略過人機驗證；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `main` 上有些舊檔案沒照 Prettier 排版，改一行就會整個檔案重排（#416）；動 Pierce（shadcn/ui，ADR-0015）常改的 UI 檔前先看他的分支。#495 改了 `TicketsMockup.tsx` 的 `useFold` 幾行（他的 #403 也動這個檔，#403 本來就有衝突）。本機缺 OSM 地點檔時，OSM 行程的選擇器會顯示「地點資料暫時無法載入」，測編輯功能改用 Google 行程。
- 本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（CI 的 build 通過）。
- 子地點判斷的類型清單只以 8 組實測決定（#272）；重新規劃的已知限制 #295、#378。
