# STATUS

更新：2026-12-18

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

聊天助理 v1 結案：[PLAN-004](plans/PLAN-004-itinerary-chat.md)（#367）與 [PLAN-007](plans/PLAN-007-chat-change-plan.md)（#404）都是 `done`。重新規劃只從聊天進入，精靈與它的端點、快取表已刪除（[ADR-0019](adr/0019-remove-restructure-wizard-without-recommendation-tool.md)）。公開範例的示範對話決定不錄（#374 not planned），唯讀檢視的程式保留。

[PLAN-008](plans/PLAN-008-place-source-evaluation.md)（#444，PR #452）結案：評估換掉 Google 地點資料與地圖（#227）。結論是 [ADR-0020](adr/0020-osm-by-country-after-quality-gate.md)：以「依國家整套換成 OpenStreetMap」為方向，通過品質關卡才切換；正式流程現在仍全部用 Google。實驗程式在 `src/lib/experimental/`（正式路徑不得引用，有測試檢查），各項數據在 PR #452 的留言。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)）、`/dev/design` 的行程頁 mockup（PR #403）。圖示要逐檔從 `pulsoicon-react/icons/<檔名>` 匯入，總入口被 lint 擋下（#432）。

## 下一步

1. [PLAN-009](plans/PLAN-009-osm-quality-gate.md) 品質關卡（in-progress，父 issue #454，分支 `plan-009-osm-quality-gate`，草稿 PR #460）：用 OSM 替東京、首爾各排一份 5 天行程，跟 Google 版並排給使用者判斷。景點、餐廳使用者已判斷**通過**（#454 留言），只剩名稱。知名地點的譯名已由使用者自己的程式（`C:\Users\whps4\osm-translate`，Gemini，累計約 US$0.72）翻完並匯入人工確認的 116 筆，`check` 知名地點 100%、0 錯誤（「其他地點 95%」還差很多，品質關卡用不到，之後再決定門檻或改成用到才翻）。比較頁已接上譯名（#459）：`npm run osm-compare` 讀 `eval-results/osm-names/zh/*.csv`（目前放了 `jp`、`kr`、`trip-tokyo`、`trip-seoul` 四份），行程產生後才換名稱，地點跟判斷過的一樣；仍看不懂的地點寫到 `trip-<city>.csv`。行程裡的 19 間餐廳也翻完了（US$0.013），東京、首爾兩份 OSM 行程看不懂的名稱都是 0。**等使用者判斷名稱能不能接受**，通過就寫結論（#459）並結案 PLAN-009。使用者可能想先改的三間首爾餐廳：육회 자매집（譯成「生牛肉姐妹店」，台灣多叫「生拌牛肉姊妹家」）、오다리집（烏達里家）、오세계향（五世界香），改 `osm-translate/output/trip-seoul.csv` 後複製進 `zh/` 再重開頁面。`zh/` 與比較頁目前在 `.claude/worktrees/osm-check`（這個分支的獨立工作目錄，主目錄被其他對話用來做別的分支）；在那裡跑免費版 `npm run osm-compare`（不加 `--google`，Google 欄是假資料，名稱只看 OSM 欄），開 http://127.0.0.1:3120 。翻譯程式的餐廳規則（`gemini_client.py`）使用者還沒請 Antigravity commit。`osm-names check` 只在這個分支上有。靜態地點資料放 R2、使用者與行程放 Neon 的決定，以及換 OpenFreeMap 的調整清單在 #454；分享行程是 #461。再次呼叫 Claude、跑 Google 對照組之前都要先問（R1）。
2. Vercel 用量：只改文件的 push 由 `scripts/vercel-ignore-build.sh` 跳過建置（#439），PR #443 合併時已確認被略過。一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB），仍偏高再查函式打包大小。
3. 聊天：#434（精靈有、聊天沒有的三項功能）先觀察再決定；旅遊知識（#363、#364）等品質關卡（#454）的結果再設計。再跑 `eval-chat` 要先問（R1），帶 `--only` 時從 Git Bash 跑。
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
