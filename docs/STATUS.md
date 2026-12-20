# STATUS

更新：2026-12-21

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

[PLAN-010](plans/PLAN-010-osm-trip-generation.md)（in-progress，父 issue #470，分支 `plan-010-osm-generation`，草稿 PR #481，CI 通過）：日本、韓國的新行程改用 OpenStreetMap，用 `OSM_PLACE_COUNTRIES` 加管理者身分開啟，整份行程不呼叫 Google。功能說明在 [OpenStreetMap 行程](features/osm-trips.md)，決策在 ADR-0021～0031。

| 任務                          | 狀態                                            |
| ----------------------------- | ----------------------------------------------- |
| 1 載入成本 #471               | 完成（PR 合併時關閉）                           |
| 2 匯入與打包 #472             | 完成，issue 還開著                              |
| 3 名稱翻譯 #473               | 完成；錯誤 wikidata 譯名的重翻做完（#480 留言） |
| 4 景點排序 #474               | 關閉（Claude 景點評分，ADR-0031）               |
| 5 地點來源介面 #475           | 完成（PR 合併時關閉）                           |
| 6 資料模型 #476               | 完成，issue 還開著                              |
| 7 生成 #477、8 編輯 #478      | 程式完成，issue 還開著                          |
| 9 畫面 #479、11 地點介紹 #485 | 關閉                                            |
| 10 上傳與驗收 #480            | 進行中：重翻後的日韓 `2026-12-17` 版已上傳 R2   |

PR #481 合併時會關閉 #471～#473、#475～#478；#480 還有剩下的工作，沒有列進去。

驗收結果（PLAN-009 的 5 天設定）：必去清單東京 9/14（PLAN-009 是 7/14）、首爾 7/14（PLAN-009 是 9/14）。首爾偏低是因為站數太少（#490）。釜山的景點品質差，使用者決定照現狀驗收。

## 下一步

1. #480 還剩：
   - 使用者在 Vercel Production 設定 R2 唯讀金鑰與 `OSM_PLACE_COUNTRIES`（`docs/deploy.md` 第 6 節）。
   - 驗收時看迪士尼海洋裡的設施會不會被排成獨立的一站。
2. #492 程式完成（[ADR-0032](adr/0032-human-confirmed-translations-skip-wikidata-label-check.md)，`source=human` 的譯名不做標籤比對）：重翻的 181 筆已用 `import-review` 匯入翻譯程式的人工覆寫（かつ庵譯名空白，沒匯入；快取備份 `output/.cache/{jp,kr}.before-human-20261221.sqlite`），`output/{jp,kr}.csv` 同步標成 `human`。本機重新打包後重翻清單為 0、保留 jp 35／kr 11 筆，**還沒上傳 R2**（要先問）。翻譯程式從快取重建的檔（`output/rebuilt-{jp,kr}.csv`）跟現在的 `jp.csv` 有 911 列不同（`kr.csv` 49 列，多是連鎖店名），不要拿重建的檔取代。
3. 決定 #490（首爾站數少）、#491（商圈與街區不在地點檔）、#489（箱根等町村找不到中心）要放進 PLAN-010 還是之後再做，然後把 PR #481 轉成 ready 再合併。
4. 依賴套件：#413 卡在 #467（`eslint-config-next` 16.5 的 hooks 規則），目前的 Dependabot 群組 PR 是 #488。下一張是 #250（CSP 強制執行）。
5. Vercel 用量：一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB）。
6. 聊天：#434 先觀察；#363、#364 之後再設計。
7. 使用者操作：#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **OSM 本機環境**：在 worktree `.claude/worktrees/osm-check` 開發（有自己的 `node_modules`、Prisma client、`.env`，見 R8）。`$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`；`.env` 有 `R2_*`，所以會讀 R2。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
- **OSM 本機檔案（不進 git）**：地點檔 `.cache/osm/packages/`（ADR-0030 之前的備份在 `packages-before-adr30/`，重翻之前的在 `packages-before-retranslate/`）、介紹 `.cache/osm/descriptions/`、景點分數 `.cache/osm/sight-scores/`；檢查腳本 `.cache/trip-check.ts`、`gate-osm.ts`、`gate-meals.ts`、`top-scores.ts`、`find-place.ts`。譯名的原檔在使用者自己的 repo `C:\Users\whps4\osm-translate`（Gemini）。
- OSM 的已知限制：車站名稱有時不帶「站」（#486）、連鎖分店因為品牌的 wikidata 被當成知名地點（#487）、排程不參考營業時間（#484）。
- 本機 npm 10.9 跑 `npm update`／`npm audit fix` 會遇到 arborist 的 `edgesOut` bug，改用 `npx npm@11 update <套件>`。
- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""` 略過人機驗證；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `main` 上有些舊檔案沒照 Prettier 排版，改一行就會整個檔案重排（#416）；動 Pierce（shadcn/ui，ADR-0015）常改的 UI 檔前先看他的分支。
- 本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（CI 的 build 通過）。
- 子地點判斷的類型清單只以 8 組實測決定（#272）；重新規劃的已知限制 #295、#378。
