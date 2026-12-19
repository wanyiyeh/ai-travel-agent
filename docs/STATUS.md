# STATUS

更新：2026-12-19

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

聊天助理 v1 結案：[PLAN-004](plans/PLAN-004-itinerary-chat.md)（#367）與 [PLAN-007](plans/PLAN-007-chat-change-plan.md)（#404）都是 `done`。重新規劃只從聊天進入，精靈與它的端點、快取表已刪除（[ADR-0019](adr/0019-remove-restructure-wizard-without-recommendation-tool.md)）。公開範例的示範對話決定不錄（#374 not planned），唯讀檢視的程式保留。

[PLAN-009](plans/PLAN-009-osm-quality-gate.md)（#454，PR #460）結案：東京、首爾的 OpenStreetMap 行程**景點、餐廳、名稱三項都通過**使用者判斷，結論與客觀數字在 #454 的留言。依 [ADR-0020](adr/0020-osm-by-country-after-quality-gate.md) 下一步是另寫實作計畫；正式流程現在仍全部用 Google。實驗程式在 `src/lib/experimental/` 與 `scripts/osm-*.ts`（正式路徑不得引用，有測試檢查）。臨時資料庫 `travel_osm_gate*` 與 `eval-results/osm-names` 已刪除，要重跑比較得重新匯入（做法在 #455、各腳本開頭註解）。譯名的原檔在使用者自己的 `C:\Users\whps4\osm-translate`（Gemini，獨立的 git repo）。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)）、`/dev/design` 的行程頁 mockup（PR #403）。圖示要逐檔從 `pulsoicon-react/icons/<檔名>` 匯入，總入口被 lint 擋下（#432）。

## 下一步

1. [PLAN-010](plans/PLAN-010-osm-trip-generation.md)（in-progress，父 issue #470，分支 `plan-010-osm-generation`，草稿 PR #481）：日韓行程改用 OSM，介面方案 B（`PlaceSource` 用自己的詞彙，逐步移除 Google）。任務 2（#472）進行中：`npm run osm-import -- jp kr` 已把 2026-12-17 的 Geofabrik 檔匯入本機 `travel_osm`（日本 385,619、韓國 136,728 筆；下載檔在 `.cache/osm/`，不進 git），Wikidata 也抓完。使用者同意 10 類全部打包；翻譯預算只有 Gemini 儲值的 US$15，所以 `npm run osm-names -- export` 依優先順序匯出（`src/lib/osm/translationPriority.ts`），清單在 `.claude/worktrees/osm-check/eval-results/osm-names/todo-{jp,kr}.csv`。估價後選 `gemini-3.1-flash-lite`（全部約 US$16，flash 要 $37～66）；試翻 $0.2 的品質可用，但同名連鎖店會被加上某一家分店名，已在 `osm-translate` 修正（同名項目不送分店英文名與座標、分店名對不上就重翻、`purge-cache` 清掉修正前的 312 筆）。**等使用者執行正式翻譯**：日本 `--max-cost 8.5`、韓國 `--max-cost 5`（約 3.5 小時，兩個視窗可同時跑），跑完再查連鎖店分店名、抽查品質、`npm run osm-names -- check`。任務 1（#471）的量測與兩份 ADR 已定案（[ADR-0021](adr/0021-osm-places-as-country-files-on-r2.md) 日韓各打包成一個檔放 R2；[ADR-0022](adr/0022-place-source-interface-for-removing-google.md) 地點來源介面），#471 隨 PR #481 關閉。任務 2（#472）的打包腳本 `npm run osm-package` 已完成（翻譯沒通過 `osm-names check` 就拒絕，`--draft` 可先試）；韓國草稿 3.05 MB，載入含格式驗證約 0.9 秒（本機）。等翻譯跑完再正式打包。任務 5（#475）地點來源介面已完成：`src/lib/placeSource.ts`（`PlaceSource`、`TravelTimeSource`），Google 實作在 `googlePlaceSource.ts`、`googleTravelTimeSource.ts`，呼叫端一路傳 `placeSource`；地點種類沿用現有名稱（[ADR-0023](adr/0023-keep-place-type-names-as-own-vocabulary.md)）。還自己選 Google 的地方列在 #477 的留言。翻譯：日本 2026-12-19 跑到約 US$5.2（上限合計 8.5），韓國還沒開始（`--max-cost 5`）。驗收城市先定東京、首爾、大阪、釜山。
2. #393（Dependabot 安全性警告）：`vitest` 與 `typescript-eslint` 的修正在 PR #468，合併後 `npm audit` 為 0。本機 npm 10.9 跑 `npm update`／`npm audit fix` 會遇到 arborist 的 `edgesOut` bug，改用 `npx npm@11 update <套件>`。#413（minor/patch 群組）卡在 `eslint-config-next` 16.5 的 React hooks 新規則，見 #467。下一張是 #250（CSP 強制執行）。
3. Vercel 用量：只改文件的 push 由 `scripts/vercel-ignore-build.sh` 跳過建置（#439）。一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB），仍偏高再查函式打包大小。
4. 聊天：#434（精靈有、聊天沒有的三項功能）先觀察再決定；旅遊知識（#363、#364）可以依品質關卡通過的結果設計。再跑 `eval-chat` 要先問（R1），帶 `--only` 時從 Git Bash 跑。
5. 使用者操作：移除 Vercel 的 `OPENAI_API_KEY` 並撤銷 OpenAI key；#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215 正式公開；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 子地點判斷的公園類、獨立目的地類型清單只以 8 組實測決定（`placeCandidatesToStopCandidates.ts`）；中英文名稱各一筆的重複抓不到（#272）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：`TURNSTILE_SECRET_KEY="" npm run dev:free` 略過人機驗證（PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""`）；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `main` 上有些舊檔案沒照 Prettier 排版，改一行就會整個檔案重排（#416）；動 Pierce 常改的 UI 檔前先看他的分支。
- 本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（編譯與產生頁面都成功，CI 的 build 與 `npm audit` 通過）。
- 重新規劃時，原本沒有移動日的地方產生的移動日仍有空的餐點（#295，known-limitation）；重新規劃後標題的城市名稱不會跟著改（只改天數，#378）。
