# STATUS

更新：2026-12-25

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

#513 東大門設計廣場已完成並關閉：韓國地點檔 2026-12-24 重新打包上傳到 R2（同版本覆蓋），加入只標成建築、帶 wikidata 的地標，Claude 評到 `DISTRICT_MIN_SCORE` 才是景點（東大門設計廣場 9、崇禮門 9、光化門 8）。首爾 `osm-must-see` 從 10/14 變 9/14：9 分以上的地點變多，五天行程排不下，數字與抽樣在 #513 留言。上傳前的檔備份在 `.cache/osm/packages/kr-2026-12-24.before-landmarks.json.br`（評分快取、介紹也有 `.before-landmarks` 備份），R2 另有 2026-12-20 可退回。

PLAN-014（RAG，父 issue #545）：任務 1～5 已合併（PR #564）。評估選了本機多語模型 `multilingual-e5-small`（ADR-0045），知識來源是英文 Wikivoyage（ADR-0044）；檢索門檻依評估設在 `src/lib/rag/retrieve.ts` 的 `MIN_SIMILARITY`。R2 已有日韓的知識檔與兩種索引（`rag/current.json`）。#562 已在 Vercel 預覽部署實測：函式約 128 MB、冷啟動多約 6 秒、熱的查詢 7～15 ms，決定維持本機模型、用暖機遮住冷啟動（ADR-0045）。

#551（聊天回答旅遊知識、附出處卡）已合併（PR #569），Vercel Production 已設 `RAG_EMBEDDER=local`。日韓行程問小費、溫泉禮儀、交通卡等，會根據 Wikivoyage 段落回答；檢索用分類時順便寫出的英文查詢（ADR-0046，驗收結果也在那裡）。

#553（PR #570）：`MOCK_AI` 時旅遊知識用內建的假知識檔（`src/lib/rag/mockKnowledge.ts`），`eval-chat` 有 10 則旅遊知識案例（`o-knowledge`、`w-*`）。2026-12-25 用真的 Claude 跑，9／10 正確：`w-drinking` 把「頭轉開避開長輩」寫成「轉向長輩」（#571）。語意搜尋地點的假資料與案例跟 #552 一起做。

#571（旅遊知識把原文意思寫反）**還沒解決**：分支 `fix/knowledge-answer-meaning` 把回答那次呼叫的思考程度調到 medium。喝酒禮節寫反從 5 次 3 次降到 5 次 1 次，但東京一日券那則也有一處寫反，沒達到驗收條件。提示加規則沒有效果。接著比較 Haiku high（10 次寫反 1 次）與 Sonnet 5.6 medium（10 次都對，每則約 US$0.009），ADR-0047 草稿建議這次呼叫改用 Sonnet 5.6，等使用者確認後實作與驗收。

## 下一步

1. Production 用管理者帳號產生並編輯東京、大阪、首爾、釜山的行程（換餐廳、換住宿、加景點、聊天修改、問營業時間）。
2. 在 `dev:free` 看營業時間的排法、黃金街排在晚餐後，並試「加京都兩天，想去清水寺」的整個流程（`MOCK_AI` 的假回覆會把新城市排第一個）。#543 是既有城市與 Google 行程的必去景點（已知限制，等需求）。
3. PLAN-014：在正式站打開日本或韓國行程的聊天，問一題（例如「在日本要給小費嗎？」），看有沒有答案與出處卡，順便看暖機要多久（本機約 24 秒，Vercel 沒量過）。接著 #571（回答把原文意思寫反）、#552（要先補地點的文字描述，並加上語意搜尋的假資料與 `eval-chat` 案例）。舊分支 `plan-014-rag`、`claude/great-gauss-nvfp7s` 與 worktree `.claude/worktrees/plan-014-rag` 由使用者決定是否刪除。
4. 附近找店（要做時再開 issue）；日本的地標 #561；聊天可能加不進東京 #568；OSM 後續 #510；安全性 #250；聊天 #364、#379；使用者操作 #181、#214 → #215。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **RAG 在 Windows**：原生 onnxruntime 要新版 Visual C++ 執行環境，舊版直接崩潰（`0xC0000005`）；Node 版沒有 wasm，`RAG_LOCAL_DEVICE` 只有 `cpu`、`dml`、`webgpu`。PowerShell 5.1 的 `npm run x -- 參數` 會吃掉參數，改用 `npx tsx scripts/rag-eval.ts ... "--candidates=..."`。worktree `.claude/worktrees/plan-014-rag` 的輸出指到主目錄 `.cache/rag`（R9）。模型預設下載到 `node_modules` 底下，`npm ci` 之後會重新下載；要保留就設 `RAG_MODEL_CACHE_DIR`。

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
