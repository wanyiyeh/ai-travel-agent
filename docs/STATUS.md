# STATUS

更新：2026-12-23

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

#491（PR #516，分支 `feat/osm-neighbourhood-sights`）：OSM 的街區（`place=neighbourhood|quarter` 且有 wikidata）匯入成 `districts`，另列一批給 Claude 評分，評到門檻才是景點，每天最多排一個（[ADR-0034](adr/0034-osm-districts-as-sights-by-claude-score.md)）。程式、測試、文件與資料都做完，CI 通過後等使用者說合併。

- 本機 `.cache/osm/packages/` 有正式的 `{jp,kr}-2026-12-20.json.br`（已含 35 個城市的 Claude 分數，花了約 US$0.18），**還沒上傳 R2**；R2 和 Production 仍是 2026-12-17 版。
- `osm-must-see`：東京 7/14、首爾 11/14。東京的驗收條件由使用者 2026-12-23 同意從 8/14 改成 7/14（晴空塔被銀座、秋葉原、阿美橫町取代）。
- 譯名：日本 71 筆知名地點 Gemini 沒把握，Claude 依台灣慣例填了 49 筆、用 osm-translate 的 `import-review` 匯入（標成 `source=human`，使用者沒有逐筆看過），其餘 22 筆留空顯示原文。
- 首爾明洞只標成行政區邊界，進不了（#515）。

## 下一步

1. 使用者說合併後：等 Production 部署好新程式，**再**上傳新地點檔（`npm run osm-upload`；舊程式的 schema 不認得 `districts`，順序反了 OSM 行程會讀不到地點檔）。
2. 新上榜的街區（銀座、秋葉原、仁寺洞等）還沒有介紹：要不要跑 `osm-describe`（付費，先用不加 `--yes` 的試算估價再問）。
3. 街區沒有營業時間：新宿黃金街（晚上才熱鬧）會排在下午，要不要開 issue 由使用者決定。
4. OSM 的其他後續：#513（東大門設計廣場）、#515（明洞）、#510；營業時間還沒在 `dev:free` 手動看過。
5. 安全性 #250；聊天 #434、#363、#364；使用者操作 #181、#214 → #215、#261。本機 Anthropic key 2 月 22 日到期；新版 `@anthropic-ai/sdk` 1.22 還沒真的呼叫過 Claude。

## 卡點與待決定

- **OSM 本機檔案**：主目錄的 `.cache/osm/`（不再用 worktree，避免 R9）現在有 2026-12-20 的 `{jp,kr}.osm.pbf`；`probe-*`、`bbox-*` 是調查用的暫存檔，可以刪。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
- **OSM 檢查**：`npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（本機已建，見腳本開頭），只讀本機 `.cache/osm/packages/`。
- **譯名流程**：osm-translate 讀的是它自己的 `input/todo-{jp,kr}.csv`，`osm-names -- export` 之後要複製過去（舊檔備份在同資料夾 `*.20261219.csv`）。
- **OSM 本機環境**：`$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`；`.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`（本機是 2026-12-20 版，R2 還是 2026-12-17 版）。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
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
