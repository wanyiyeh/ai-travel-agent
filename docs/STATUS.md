# STATUS

更新：2026-12-21

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

依賴套件已跟上：#495 修好 `eslint-config-next` 16.5 的 hooks 規則（#467），Dependabot 的群組更新 #488（`next` 16.5.3、`react` 19.3.1、`@anthropic-ai/sdk` 1.22 等 19 個）已合併。新版 SDK 還沒真的呼叫過 Claude（CI 用假資料），下次生成行程時留意。

[PLAN-010](plans/PLAN-010-osm-trip-generation.md)（#470）結案：管理者的日韓新行程改用 OpenStreetMap，整份行程不呼叫 Google；其他使用者與其他國家照舊用 Google。功能說明在 [OpenStreetMap 行程](features/osm-trips.md)，決策在 ADR-0021～0032。2026-12-21 在正式環境用首爾行程確認讀到 R2（#480）。

R2 上是日韓的 `2026-12-17` 版。Vercel Production 設了 `R2_*`（唯讀金鑰）與 `OSM_PLACE_COUNTRIES=JP,KR`；Neon 的 `travel`、`travel_mock` 都已套用 `place_source` migration。

驗收結果（PLAN-009 的 5 天設定）：必去清單東京 9/14（PLAN-009 是 7/14）、首爾 7/14（9/14，沒達到計畫的「不低於 PLAN-009」，使用者決定留給 #490）。釜山照現狀驗收。

## 下一步

1. OSM 的後續（做之前先補回本機檔案，見「卡點」）：#489（箱根等町村找不到中心）、#490（首爾站數少）、#491（商圈與街區不在地點檔）、#484（營業時間）；迪士尼樂園沒被排進行程、「本殿」名稱太籠統（#480 留言）要不要開 issue 由使用者決定。
2. 安全性：#250（CSP 從 Report-Only 改成強制執行）。
3. Vercel 用量：一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB）。
4. 聊天：#434 先觀察；#363、#364 之後再設計。
5. 使用者操作：#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **OSM 本機檔案已遺失（2026-12-21）**：PR #481 合併時 `gh pr merge --delete-branch` 連 worktree `.claude/worktrees/osm-check` 一起刪掉（R9），裡面不進 git 的檔案都沒了：地點檔與舊版備份、介紹檔、景點分數快取、檢查腳本、含可寫 R2 金鑰的 `.env`。下次要重新打包或上傳前先補回：開新 worktree（R8），使用者把 `R2_*` 填進 `.env`（可寫金鑰沒存的話到 Cloudflare 重建一把 Object Read & Write），從 R2 下載 `current.json` 指向的地點檔與介紹格子，景點分數快取從地點檔的 `score`／`sameAs` 重建（免費，不用再呼叫 Claude）。舊版備份找不回來。沒受影響：`main` 的程式與文件、Docker 裡的 `travel_osm`（日韓 2026-12-17 的資料）、R2 與正式環境的設定、使用者的 `osm-translate`。
- **OSM 本機環境**：`$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`；`.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
- **譯名**：原檔在使用者自己的 repo `C:\Users\whps4\osm-translate`（Gemini），打包用 `output/{jp,kr}.csv`。重翻的 181 筆已是人工覆寫。翻譯程式從快取重建的檔（`output/rebuilt-{jp,kr}.csv`）跟現在的 `jp.csv` 有 911 列不同（`kr.csv` 49 列，多是連鎖店名），不要拿重建的檔取代。
- OSM 的已知限制：車站名稱有時不帶「站」（#486）、連鎖分店因為品牌的 wikidata 被當成知名地點（#487）、排程不參考營業時間（#484）。
- 本機 npm 10.9 跑 `npm update`／`npm audit fix` 會遇到 arborist 的 `edgesOut` bug，改用 `npx npm@11 update <套件>`。
- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""` 略過人機驗證；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `main` 上有些舊檔案沒照 Prettier 排版，改一行就會整個檔案重排（#416）；動 Pierce（shadcn/ui，ADR-0015）常改的 UI 檔前先看他的分支。#495 改了 `TicketsMockup.tsx` 的 `useFold` 幾行（他的 #403 也動這個檔，#403 本來就有衝突）。本機缺 OSM 地點檔時，OSM 行程的選擇器會顯示「地點資料暫時無法載入」，測編輯功能改用 Google 行程。
- 本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（CI 的 build 通過）。
- 子地點判斷的類型清單只以 8 組實測決定（#272）；重新規劃的已知限制 #295、#378。
