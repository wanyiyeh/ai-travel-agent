# STATUS

更新：2026-12-24

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

分支 `plan-012-chat-osm-place-facts`（PR #528 草稿，[PLAN-012](plans/PLAN-012-chat-osm-place-facts.md)，父 issue #523，[ADR-0036](adr/0036-chat-answers-place-facts-from-osm.md) Proposed）：日韓（OSM）行程的聊天用地點檔的資料回答單一地點的事實（介紹、料理、營業時間、行程那天有沒有開）。Google 行程不變；#363 已關閉（wontfix）。分支開在 worktree `.claude/worktrees/plan-012`，主目錄不受影響。

- 完成：#524 `get_place` 工具（`src/lib/chat/placeFacts.ts`）、#525 依 `isOsmRequest()` 切換提示詞與工具，加上 `MOCK_AI` 假回覆。單元與整合測試都通過，CI 通過。
- #526：`scripts/eval-chat.ts` 加了 8 個 `o-*` 案例（東京那份測試行程複製成 OSM 行程，營業時間等欄位是編的），每個案例會印出 ok／FAIL。還沒實跑。

## 下一步

1. 使用者同意後（R1）實跑 `o-*` 案例 2 次：約 50 次 Claude 呼叫、不到 US$0.10。worktree 要先從主目錄複製 `.env`（R8），用 Bash 跑 `npm run eval-chat -- --only=o-hours,...`（PowerShell 會吃掉 `--` 後面的參數）。結果寫進 PR #528。
2. #527 文件遷移：`docs/features/itinerary-chat.md`、`osm-trips.md`；ADR-0036 改成 Accepted，計畫改成 `done`。
3. 之後：開放日韓 OSM 給所有使用者（還沒開 issue）；有空時在 `dev:free` 看東京 OSM 行程的黃金街排法；OSM 後續 #513、#515、#510；安全性 #250；聊天 #434、#364；使用者操作 #181、#214 → #215。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **OSM 本機檔案**：主目錄的 `.cache/osm/`（不再用 worktree，避免 R9）現在有 2026-12-20 的 `{jp,kr}.osm.pbf`；`probe-*`、`bbox-*` 是調查用的暫存檔，可以刪。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
- **OSM 檢查**：`npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（本機已建，見腳本開頭），只讀本機 `.cache/osm/packages/`。
- **譯名流程**：osm-translate 讀的是它自己的 `input/todo-{jp,kr}.csv`，`osm-names -- export` 之後要複製過去（舊檔備份在同資料夾 `*.20261219.csv`）。
- **OSM 本機環境**：`$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`；`.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`（兩邊都是 2026-12-20 版）。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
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
