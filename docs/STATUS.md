# STATUS

更新：2026-12-18

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

聊天助理 v1 結案：[PLAN-004](plans/PLAN-004-itinerary-chat.md)（#367）與 [PLAN-007](plans/PLAN-007-chat-change-plan.md)（#404）都是 `done`。重新規劃只從聊天進入，精靈與它的端點、快取表已刪除（[ADR-0019](adr/0019-remove-restructure-wizard-without-recommendation-tool.md)）。公開範例的示範對話決定不錄（#374 not planned），唯讀檢視的程式保留。

[PLAN-009](plans/PLAN-009-osm-quality-gate.md)（#454，PR #460）結案：東京、首爾的 OpenStreetMap 行程**景點、餐廳、名稱三項都通過**使用者判斷，結論與客觀數字在 #454 的留言。依 [ADR-0020](adr/0020-osm-by-country-after-quality-gate.md) 下一步是另寫實作計畫；正式流程現在仍全部用 Google。實驗程式在 `src/lib/experimental/` 與 `scripts/osm-*.ts`（正式路徑不得引用，有測試檢查）。臨時資料庫 `travel_osm_gate*` 與 `eval-results/osm-names` 已刪除，要重跑比較得重新匯入（做法在 #455、各腳本開頭註解）。譯名的原檔在使用者自己的 `C:\Users\whps4\osm-translate`（Gemini；餐廳規則 `gemini_client.py` 是否 commit 由使用者決定）。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)）、`/dev/design` 的行程頁 mockup（PR #403）。圖示要逐檔從 `pulsoicon-react/icons/<檔名>` 匯入，總入口被 lint 擋下（#432）。

## 下一步

1. 起草 PLAN-010（OSM 實作計畫，`draft`，確認前不寫程式）：正式匯入與打包（匯入 → 翻譯 → 檢查 → 打包 → 上傳）、靜態地點資料放 R2、使用者與行程放 Neon、每份行程記錄自己的來源、OpenFreeMap 地圖、「© OpenStreetMap contributors」標示、名稱要事先全翻還是排進行程才翻。#454 的留言列了要一起處理的排序問題（晴空塔沒排進、皇居重複、連鎖店重複、Claude 評分穩定度、熱門度差距）與 R2 待確認事項；分享行程是 #461。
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
