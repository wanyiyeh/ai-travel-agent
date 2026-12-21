# STATUS

更新：2026-12-21

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

分支 `plan-011-osm-opening-hours`（已 push，還沒開 PR）：#484 的 [PLAN-011](plans/PLAN-011-osm-opening-hours.md)（OSM 行程排程參考營業時間）是 **draft，等使用者確認**。[ADR-0033](adr/0033-osm-opening-hours-own-subset-parser.md) 已確認（使用者 2026-12-21）：自己寫子集解析器（日韓地點檔 95.2% 的營業時間只用常見寫法，`opening_hours` 套件是 LGPL、4.8 MB）、略過 `PH`、時段外的景點先調順序再拿掉。這個分支還沒有任何程式碼。

今天稍早合併：#500（同分的 Claude 景點用維基百科版本數分高低，`src/lib/osm/ranking.ts` 的 `sightRating`）、#497、#489、#490；依賴套件 #495、#488，新版 `@anthropic-ai/sdk` 1.22 還沒真的呼叫過 Claude，下次生成行程時留意。

[PLAN-010](plans/PLAN-010-osm-trip-generation.md)（#470）結案：管理者的日韓新行程改用 OpenStreetMap，整份行程不呼叫 Google；其他使用者與其他國家照舊用 Google。功能說明在 [OpenStreetMap 行程](features/osm-trips.md)，決策在 ADR-0021～0032。2026-12-21 在正式環境用首爾行程確認讀到 R2（#480）。

R2 上是日韓的 `2026-12-17` 版。Vercel Production 設了 `R2_*`（唯讀金鑰）與 `OSM_PLACE_COUNTRIES=JP,KR`；Neon 的 `travel`、`travel_mock` 都已套用 `place_source` migration。

必去清單（PLAN-009 的 5 天設定，`npm run osm-must-see`）：東京 9/14、首爾 9/14，都是 12 站。清溪川的比對距離放寬到 3 公里（使用者決定，#490 留言）。首爾漏掉的仁寺洞、東大門設計廣場、廣藏市場、國立中央博物館、昌慶宮，是觀光日位子不夠（10 個位子、8 分以上有 15 個）或不在地點檔（#491）；整體拉大分數差距會讓東京掉到 7/14，放寬分天的距離沒有幫助（#500 的 PR 有比較）。

## 下一步

1. PLAN-011：使用者確認後改成 `approved`，建父 issue（label `plan`）與 5 張子 issue、編號寫回計畫檔，再從第 1 張（解析器）開始。驗證全部免費（`npm test`、`test:integration`、`osm-must-see`、`dev:free`）。
2. OSM 的其他後續：#491（要重匯、重新打包、重評部分城市，付費先問）（商圈與街區不在地點檔）；迪士尼樂園沒被排進行程、「本殿」名稱太籠統（#480 留言）要不要開 issue 由使用者決定。
3. 安全性：#250（CSP 從 Report-Only 改成強制執行）。
4. Vercel 用量：一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB）。
5. 聊天：#434 先觀察；#363、#364 之後再設計。
6. 使用者操作：#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **OSM 本機檔案**：主目錄的 `.cache/osm/` 已從 R2 補回（不再用 worktree，避免 R9）。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
- **OSM 檢查**：`npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（本機已建，見腳本開頭）。
- **OSM 本機環境**：`$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`；`.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`（兩邊現在是同一版）。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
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
