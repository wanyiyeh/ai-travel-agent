# STATUS

更新：2026-12-25

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

PLAN-014（RAG，父 issue #545）在 `plan-014-rag` 分支，還沒開 PR。使用者在本機抓了日韓 Wikivoyage、跑完評估：本機多語模型 `multilingual-e5-small` 遠勝 bm25 與 hash，Voyage 沒跑，ADR-0039（本機模型、向量檔放 R2）已確認。#549 已完成：`localEmbedder`、`knowledgeStore.ts`（R2 的 `rag/current.json` 或本機 `.cache/rag`）、`rag-build --embedder=local`、`rag-upload`。#550 的檢索程式已完成，只差本機模型的門檻：`rag-eval knowledge` 現在多了 10 題回答不了的題目，會印出建議門檻。

## 下一步

1. 使用者在 worktree 跑（免費）：`npx tsx scripts/rag-eval.ts knowledge "--candidates=local"`，把 `threshold local-…` 那行貼回來，把建議值寫進 `src/lib/rag/retrieve.ts` 的 `MIN_SIMILARITY`（#550）。
2. 使用者在本機 `npx tsx scripts/rag-build.ts jp --embedder=local`、`kr` 各一次；要放上 R2 時 `npx tsx scripts/rag-upload.ts jp`（先看清單，`--yes` 才上傳，需要可寫的 R2 金鑰）。
3. #562：在 Vercel 預覽部署確認本機模型的大小、冷啟動與記憶體，#551 之前要有結論；不行就改 Voyage 並另寫 ADR。
4. 使用者確認 ADR-0038（Proposed）。開 PR（任務 1～5）的時機待定。
5. #551、#552（改聊天）等使用者本機的聊天 PR 合併後再開工；#552 要先補地點的文字描述（評估顯示地點品質受限於資料）。
6. #544；#534 推薦城市附交通資訊要先寫 ADR 草稿；#529 開放日韓 OSM 給所有使用者，先由使用者決定 issue 裡的四點。OSM 後續 #513、#515、#510；安全性 #250；聊天 #364、#379；使用者操作 #181、#214 → #215。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **RAG 在 Windows**：原生 onnxruntime 要新版 Visual C++ 執行環境，舊版直接崩潰（`0xC0000005`）；Node 版沒有 wasm，`RAG_LOCAL_DEVICE` 只有 `cpu`、`dml`、`webgpu`。PowerShell 5.1 的 `npm run x -- 參數` 會吃掉參數，改用 `npx tsx scripts/rag-eval.ts ... "--candidates=..."`。worktree `.claude/worktrees/plan-014-rag` 的輸出指到主目錄 `.cache/rag`（R9）。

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
