# STATUS

更新：2026-12-22

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

#491（分支 `feat/osm-neighbourhood-sights`）：OSM 的街區（`place=neighbourhood|quarter` 且有 wikidata）匯入成 `districts`，另列一批給 Claude 評分，評到門檻才是景點（[ADR-0034](adr/0034-osm-districts-as-sights-by-claude-score.md)）。程式、測試、文件已 commit；資料還沒重做完。

- 本機 `travel_osm` 已用 2026-12-20 的 Geofabrik 資料重新匯入，Wikidata 也抓完了。
- 只有草稿檔 `.cache/osm/packages/{jp,kr}-2026-12-20-draft.json.br`：新資料的譯名不夠（已知地點 jp 90.5%、kr 94.8%，門檻 99.9%），正式打包過不了。
- 評分試算（草稿檔，不花錢）：35 個城市 35 次請求，約 US$0.08～0.15。首爾的街區名單有仁寺洞。
- 首爾明洞只標成行政區邊界，進不了（使用者 2026-12-22 決定另開 #515，#491 的驗收條件改成仁寺洞、阿美橫町）。

`main` 上沒有其他進行中的工作：#252 已結案（PR #514，補上兩個 fallback prompt 的城市名稱測試），#511（PR #512）已合併。

## 下一步

1. 使用者用 osm-translate 補翻新增地點（`npm run osm-names -- export` 產生清單），之後正式打包：`npm run osm-package -- jp <csv>`、`-- kr <csv>`（PowerShell 會吃掉 `--` 後面的旗標，帶旗標時用 Bash）。
2. 付費評分 `npm run osm-score -- jp --yes`、`-- kr --yes`（先問，R1），再 `npm run osm-must-see`：東京不低於 8/14、首爾不低於 9/14，且首爾第 5 天有必去景點。新上榜的街區要不要補介紹（`osm-describe`，付費）另外問。
3. 把結果寫進 PR，使用者說合併後**先部署程式、再上傳新地點檔**（舊程式的 schema 不認得 `districts`）。
4. OSM 的其他後續：#513（東大門設計廣場）、#515（明洞）、#510；營業時間還沒在 `dev:free` 手動看過。
5. 安全性 #250；聊天 #434、#363、#364；使用者操作 #181、#214 → #215、#261。本機 Anthropic key 2 月 22 日到期；新版 `@anthropic-ai/sdk` 1.22 還沒真的呼叫過 Claude。

## 卡點與待決定

- **OSM 本機檔案**：主目錄的 `.cache/osm/`（不再用 worktree，避免 R9）現在有 2026-12-20 的 `{jp,kr}.osm.pbf`；`probe-*`、`bbox-*` 是調查用的暫存檔，可以刪。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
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
