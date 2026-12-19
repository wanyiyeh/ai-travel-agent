# STATUS

更新：2026-12-19

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

聊天助理 v1 結案：[PLAN-004](plans/PLAN-004-itinerary-chat.md)（#367）與 [PLAN-007](plans/PLAN-007-chat-change-plan.md)（#404）都是 `done`。重新規劃只從聊天進入，精靈與它的端點、快取表已刪除（[ADR-0019](adr/0019-remove-restructure-wizard-without-recommendation-tool.md)）。公開範例的示範對話決定不錄（#374 not planned），唯讀檢視的程式保留。

[PLAN-009](plans/PLAN-009-osm-quality-gate.md)（#454，PR #460）結案：東京、首爾的 OpenStreetMap 行程**景點、餐廳、名稱三項都通過**使用者判斷，結論與客觀數字在 #454 的留言。依 [ADR-0020](adr/0020-osm-by-country-after-quality-gate.md) 下一步是另寫實作計畫；正式流程現在仍全部用 Google。實驗程式在 `src/lib/experimental/` 與 `scripts/osm-*.ts`（正式路徑不得引用，有測試檢查）。臨時資料庫 `travel_osm_gate*` 與 `eval-results/osm-names` 已刪除，要重跑比較得重新匯入（做法在 #455、各腳本開頭註解）。譯名的原檔在使用者自己的 `C:\Users\whps4\osm-translate`（Gemini，獨立的 git repo）。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)）、`/dev/design` 的行程頁 mockup（PR #403）。圖示要逐檔從 `pulsoicon-react/icons/<檔名>` 匯入，總入口被 lint 擋下（#432）。

## 下一步

1. [PLAN-010](plans/PLAN-010-osm-trip-generation.md)（in-progress，父 issue #470，分支 `plan-010-osm-generation`，草稿 PR #481）：日韓行程改用 OSM，介面方案 B（`PlaceSource` 用自己的詞彙，逐步移除 Google）。已完成：任務 1（#471，[ADR-0021](adr/0021-osm-places-as-country-files-on-r2.md)、[ADR-0022](adr/0022-place-source-interface-for-removing-google.md)）、打包腳本 `npm run osm-package`（翻譯沒通過 `osm-names check` 就拒絕，`--draft` 可先試）、任務 5（#475，`src/lib/placeSource.ts`，[ADR-0023](adr/0023-keep-place-type-names-as-own-vocabulary.md)；還自己選 Google 的地方列在 #477 的留言）、任務 6（#476，`Itinerary.placeSource` 與 migration；OSM 地點的 `placeId` 用 `toOsmPlaceId()` 產生 `osm:n123`，白名單保留名稱與座標、刪座標跳過，[ADR-0024](adr/0024-osm-place-id-marks-its-source.md)）。打包時同名地點的中文名稱改用最多數的那個（`harmonizeChainNames`，會列出改了哪些）。本機 `travel_osm` 有 2026-12-17 的日韓資料，待翻清單在 `eval-results/osm-names/todo-{jp,kr}.csv`。驗收城市先定東京、首爾、大阪、釜山。
   - **翻譯（使用者在 `C:\Users\whps4\osm-translate` 自己跑，`gemini-3.1-flash-lite`）**：日本跑完大部分，`osm-names check` 知名地點 99.9%、其他 86.9%，只剩 1 個錯誤（`n6433414585`「パン麺 ㋧本屋」譯名留著 ㋧，要補人工譯名）。抽查時發現工具的「同名沿用」會把單一地點的錯誤 `name:zh` 擴散到整個連鎖（サーティワン → 大阪王將 366 家等），已在工具 repo 修正（e0b212f：至少兩家一致才沿用）。日本還剩約 2,222 個名稱（約 US$0.17，`--max-cost 0.2`），等韓國跑完再跑。韓國跑到第 1051/1761 批時預付額度用完（402），已翻 52,731 個名稱（這輪約 US$3.85，進度在工具的 `output/.cache/kr.sqlite`，重跑同一指令會接續）；剩約 3.5 萬個（約 US$2.6）。等使用者決定加值或等 2027-01-16 左右的抵免額。這輪是規則修正前開始的，接續前先用 `purge-cache --dry-run` 看要重翻多少。
   - **預算**：Gemini 帳號的 NT$150 預付（約 US$4.7）已用完加上 Google AI Pro 每月 US$10 抵免額（本月剩 NT$34.63，約 2027-01-16 再發）；之前以為的「US$15」是誤會。翻不完的部分等下個月抵免額再接著跑（快取會接續）。
   - 翻完後：抽查韓國、跑 `npm run osm-names -- check <csv>`、`npm run osm-package -- <country> <csv>` 正式打包，看它列出的連鎖名稱修正是否合理。
   - 任務 7（#477）的程式完成：`OSM_PLACE_COUNTRIES=JP,KR` 加管理者身分、抵達與回程機場都在這些國家時，生成改用 `src/lib/osm/osmPlaceSource.ts` 與估算的交通時間，存成 `placeSource: "osm"`；讀不到地點檔就整份用 Google。來源由請求範圍決定（`runWithTripSources`／`requestPlaceSource`，[ADR-0025](adr/0025-request-scoped-place-source.md)），`googleFetch.ts` 在 OSM 請求裡一律拒絕。地點檔目前讀本機 `.cache/osm/packages/`（`OSM_PLACE_FILE_DRAFTS=1` 才讀 draft），讀 R2 放在 #480。整合測試 `src/lib/generateStreamOsm.integration.test.ts` 用假的日本檔產生東京行程，0 個 Google 請求、每天都有午晚餐。還沒用真的地點檔跑過 `dev:free`（等翻譯完、正式打包後）。
   - 任務 8（#478）的程式完成：換餐廳、換住宿、景點建議、加景點、重算交通、重新規劃、聊天與確認提案的路由，入口依 `Itinerary.placeSource` 載入地點檔（`src/lib/osm/itinerarySources.ts`，用 `enterTripSources`），OSM 行程讀不到地點檔回 503；開關關掉後已存的 OSM 行程仍用 OSM 編輯。OSM 行程只能加入地點檔裡有的城市，所以只有日本檔的行程加不了首爾（比計畫的「只能加日韓」更嚴）。測試 `src/lib/osmItineraryEdits.integration.test.ts`：11 個操作都 0 個 Google 請求。
   - 下一步：#479（畫面：OSM 詳情卡、出處標示、地圖模式的「暫時沒有地圖」、隱私權頁；要先把 `originalName` 從候選帶到行程項目，見 #479 留言）。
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
