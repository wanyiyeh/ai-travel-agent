# STATUS

更新：2026-12-13

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

聊天助理 v1 結案：[PLAN-004](plans/PLAN-004-itinerary-chat.md)（#367）與 [PLAN-007](plans/PLAN-007-chat-change-plan.md)（#404）都是 `done`。重新規劃只從聊天進入，精靈與它的端點、快取表已刪除（[ADR-0019](adr/0019-remove-restructure-wizard-without-recommendation-tool.md)）。公開範例的示範對話決定不錄（#374 not planned），唯讀檢視的程式保留。

[PLAN-008](plans/PLAN-008-place-source-evaluation.md)（in-progress，父 issue #444，分支 `plan-008-place-source-evaluation`，草稿 PR #452）：評估換掉 Google 地點資料與地圖（#227）。範圍：候選池、地圖與交通時間、訂房平台、條款；東京、首爾、台北；先只用 OpenStreetMap。實驗程式在 `src/lib/experimental/`（正式路徑不得引用，有測試檢查）：OpenStreetMap 候選池 `osmPlaceSource.ts`（#445 完成）、Wikidata 熱門度 `wikidataSitelinks.ts`（#446 完成）、比較邏輯 `placeSourceEval.ts` 與腳本 `scripts/eval-place-sources.ts`（#447 進行中）。

#447 目前的結果：OSM 免費模式三個城市都各成功跑過一次（台北是單獨跑的）；`--source=both` 跑過一次（Google 15 次 Nearby Search，約 US$0.5，使用者同意），但那次 OSM 的東京景點、首爾車站、台北餐廳失敗，那幾格的「Google 在 OSM 對到」不能用。初步結論：OSM 景點數量與必去命中率夠用，日韓的中文名（3～7%）與營業時間是最大缺口；Wikidata 熱門度與 Google 評論數相關性偏弱（0.27～0.46）。報告還沒貼到 PR。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)）、`/dev/design` 的行程頁 mockup（PR #403）。圖示要逐檔從 `pulsoicon-react/icons/<檔名>` 匯入，總入口被 lint 擋下（#432）。

## 下一步

1. PLAN-008 #447：Overpass 在 2026-12-13 晚上連不上（curl 也逾時，可能是當天查太多次被暫時擋下），隔幾小時或隔天再跑 `npx tsx scripts/eval-place-sources.ts --city=taipei`（免費）。之後由使用者決定是否用 `--source=both --city=tokyo`、`--city=taipei` 重跑 Google（10 次，約 US$0.35，R1 先問）；完整報告（只有統計數字）貼到 PR #452，再勾 #447 的驗收條件。接著 #448～#450（文件調查）→ #451（ADR）。各任務 commit 到同一分支、同一個 PR #452，計畫全部完成後才請使用者合併。
2. Vercel 用量：只改文件的 push 由 `scripts/vercel-ignore-build.sh` 跳過建置（#439），PR #443 合併時已確認被略過。一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB），仍偏高再查函式打包大小。
3. 聊天：#434（精靈有、聊天沒有的三項功能）先觀察再決定；旅遊知識（#363、#364）等 PLAN-008 的結論再設計。再跑 `eval-chat` 要先問（R1），帶 `--only` 時從 Git Bash 跑。
4. 使用者操作：移除 Vercel 的 `OPENAI_API_KEY` 並撤銷 OpenAI key；#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215 正式公開；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 子地點判斷的公園類、獨立目的地類型清單只以 8 組實測決定（`placeCandidatesToStopCandidates.ts`）；中英文名稱各一筆的重複抓不到（#272）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：`TURNSTILE_SECRET_KEY="" npm run dev:free` 略過人機驗證（PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""`）；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `main` 上有些舊檔案沒照 Prettier 排版，改一行就會整個檔案重排（#416）；動 Pierce 常改的 UI 檔前先看他的分支。
- Dependabot PR #170、#47 還開著。本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（編譯與產生頁面都成功，CI 的 build 與 `npm audit` 通過）。
- 重新規劃時，原本沒有移動日的地方產生的移動日仍有空的餐點（#295，known-limitation）；重新規劃後標題的城市名稱不會跟著改（只改天數，#378）。
