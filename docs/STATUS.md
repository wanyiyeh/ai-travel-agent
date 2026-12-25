# STATUS

更新：2026-12-25

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

PLAN-014（RAG，父 issue #545）在 `plan-014-rag` 分支，任務 1～5 的程式已完成、還沒開 PR：知識檔與 Wikivoyage 抓取（#548）、embedding 介面與向量索引（#549）、檢索（#550）、題組與 `rag-eval`（#546）、ADR-0038 草稿（#547，Proposed）。全部用假資料測過，還沒抓過真的 Wikivoyage、沒跑過真的評估。

## 下一步

1. 使用者確認 ADR-0038（Wikivoyage 當來源、授權與標示）。
2. 在本機跑（雲端連不到 Wikivoyage，也沒有 OSM 地點檔）：`npm run rag-fetch-wikivoyage -- jp`、`-- kr`（免費），再 `npm run rag-eval -- knowledge` 與 `-- places`（免費的 bm25、hash）。輸出會列出「label matches no piece」，依實際章節修題組標註。
3. 使用者同意後跑付費或要下載模型的候選：`--candidates=voyage --yes`（Voyage，要 `VOYAGE_API_KEY`、`VOYAGE_MODEL`）、`--candidates=local`（先 `npm i --no-save @huggingface/transformers`）。用結果寫 embedding 與存放方式的 ADR 草稿（#546），確認後補 #549 的存放、#550 的門檻。
4. #551、#552（改聊天）等使用者本機的聊天 PR 合併後再開工。
5. #544：單一城市行程加新城市沒說位置時，模型把它排在回程城市後面。#534 推薦城市附交通資訊要先寫 ADR 草稿。#529 開放日韓 OSM 給所有使用者，先由使用者決定 issue 裡的四點。
6. 附近找店（要做時再開 issue）；OSM 後續 #513、#515、#510；安全性 #250；聊天 #364、#379；使用者操作 #181、#214 → #215。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **OSM 本機檔案**：主目錄的 `.cache/osm/`（不再用 worktree，避免 R9）現在有 2026-12-20 的 `{jp,kr}.osm.pbf`；`probe-*`、`bbox-*` 是調查用的暫存檔，可以刪。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
- **OSM 檢查**：`npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（本機已建，見腳本開頭），只讀本機 `.cache/osm/packages/`。
- **譯名流程**：osm-translate 讀的是它自己的 `input/todo-{jp,kr}.csv`，`osm-names -- export` 之後要複製過去（舊檔備份在同資料夾 `*.20261219.csv`）。
- **OSM 本機環境**：主目錄 `.env` 已設 `OSM_PLACE_COUNTRIES="JP,KR"`，直接 `npm run dev:free`，用 `ADMIN_EMAILS` 的帳號產生的日韓行程就是 OSM（改了 `.env` 要重開 dev server；行程的來源在產生時決定，舊的 Google 行程不會變）；`.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`（兩邊都是 2026-12-20 版）。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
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
