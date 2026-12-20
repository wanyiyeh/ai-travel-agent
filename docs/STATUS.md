# STATUS

更新：2026-12-20

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

聊天助理 v1 結案：[PLAN-004](plans/PLAN-004-itinerary-chat.md)（#367）與 [PLAN-007](plans/PLAN-007-chat-change-plan.md)（#404）都是 `done`。重新規劃只從聊天進入，精靈與它的端點、快取表已刪除（[ADR-0019](adr/0019-remove-restructure-wizard-without-recommendation-tool.md)）。公開範例的示範對話決定不錄（#374 not planned），唯讀檢視的程式保留。

[PLAN-009](plans/PLAN-009-osm-quality-gate.md)（#454，PR #460）結案：東京、首爾的 OpenStreetMap 行程**景點、餐廳、名稱三項都通過**使用者判斷，結論與客觀數字在 #454 的留言。依 [ADR-0020](adr/0020-osm-by-country-after-quality-gate.md) 下一步是另寫實作計畫；正式流程現在仍全部用 Google。實驗程式在 `src/lib/experimental/` 與 `scripts/osm-*.ts`（正式路徑不得引用，有測試檢查）。臨時資料庫 `travel_osm_gate*` 與 `eval-results/osm-names` 已刪除，要重跑比較得重新匯入（做法在 #455、各腳本開頭註解）。譯名的原檔在使用者自己的 `C:\Users\whps4\osm-translate`（Gemini，獨立的 git repo）。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)）、`/dev/design` 的行程頁 mockup（PR #403）。圖示要逐檔從 `pulsoicon-react/icons/<檔名>` 匯入，總入口被 lint 擋下（#432）。

## 下一步

1. [PLAN-010](plans/PLAN-010-osm-trip-generation.md)（in-progress，父 issue #470，分支 `plan-010-osm-generation`，草稿 PR #481）：日韓行程改用 OSM，介面方案 B（`PlaceSource` 用自己的詞彙，逐步移除 Google）。已完成：任務 1（#471，[ADR-0021](adr/0021-osm-places-as-country-files-on-r2.md)、[ADR-0022](adr/0022-place-source-interface-for-removing-google.md)）、打包腳本 `npm run osm-package`（翻譯沒通過 `osm-names check` 就拒絕，`--draft` 可先試）、任務 5（#475，`src/lib/placeSource.ts`，[ADR-0023](adr/0023-keep-place-type-names-as-own-vocabulary.md)；還自己選 Google 的地方列在 #477 的留言）、任務 6（#476，`Itinerary.placeSource` 與 migration；OSM 地點的 `placeId` 用 `toOsmPlaceId()` 產生 `osm:n123`，白名單保留名稱與座標、刪座標跳過，[ADR-0024](adr/0024-osm-place-id-marks-its-source.md)）。打包時同名地點的中文名稱改用最多數的那個（`harmonizeChainNames`，會列出改了哪些）。本機 `travel_osm` 有 2026-12-17 的日韓資料，待翻清單在 `eval-results/osm-names/todo-{jp,kr}.csv`。驗收城市先定東京、首爾、大阪、釜山。
   - **翻譯與打包完成（2026-12-19）**：使用者在 `C:\Users\whps4\osm-translate` 用 `gemini-3.1-flash-lite` 翻完日韓（`output/jp.csv`、`kr.csv`；改 `jp.csv` 前的備份是 `jp.before-manual-20261219.csv`，「パン麺 ㋧本屋」`n6433414585` 的譯名清空、顯示原名）。模型沒把握的名稱標 `confident=no`、打包不採用，所以門檻改成實際做得到的值（`src/lib/experimental/osmNames.ts` 的 `REQUIRED_COVERAGE`，使用者同意）；日本有 16 家知名的小餐廳顯示原名。連鎖店名只在同類地點之間統一（`placeFile.ts` 的 `chainKey`）。本機已正式打包 `.cache/osm/packages/{jp,kr}-2026-12-17.json.br`。同一車站有的叫「東萊站」有的叫「東萊」，統一結果不一定帶「站」，還沒處理。
   - 任務 7（#477）的程式完成：`OSM_PLACE_COUNTRIES=JP,KR` 加管理者身分、抵達與回程機場都在這些國家時，生成改用 `src/lib/osm/osmPlaceSource.ts` 與估算的交通時間，存成 `placeSource: "osm"`；讀不到地點檔就整份用 Google。來源由請求範圍決定（`runWithTripSources`／`requestPlaceSource`，[ADR-0025](adr/0025-request-scoped-place-source.md)），`googleFetch.ts` 在 OSM 請求裡一律拒絕。地點檔目前讀本機 `.cache/osm/packages/`（`OSM_PLACE_FILE_DRAFTS=1` 才讀 draft），讀 R2 放在 #480。整合測試 `src/lib/generateStreamOsm.integration.test.ts` 用假的日本檔產生東京行程，0 個 Google 請求、每天都有午晚餐。還沒用真的地點檔跑過 `dev:free`（等翻譯完、正式打包後）。
   - 任務 8（#478）的程式完成：換餐廳、換住宿、景點建議、加景點、重算交通、重新規劃、聊天與確認提案的路由，入口依 `Itinerary.placeSource` 載入地點檔（`src/lib/osm/itinerarySources.ts`，用 `enterTripSources`），OSM 行程讀不到地點檔回 503；開關關掉後已存的 OSM 行程仍用 OSM 編輯。OSM 行程只能加入地點檔裡有的城市，所以只有日本檔的行程加不了首爾（比計畫的「只能加日韓」更嚴）。測試 `src/lib/osmItineraryEdits.integration.test.ts`：11 個操作都 0 個 Google 請求。
   - 任務 9（#479）完成：OSM 候選帶 `openingHours`、`website`（只收 http(s)）、`cuisine`，與 `originalName` 一起由 `osmFieldsOf()`（`placeStorage.ts`）複製到景點、三餐、住宿。畫面由 `PlaceSourceProvider`（`src/components/PlaceSourceContext.tsx`）決定：`PlaceAttribution` 顯示「© OpenStreetMap contributors」、地圖模式顯示「這份行程暫時沒有地圖」、隱私權頁加了 OSM 與機器翻譯的說明。使用者看過畫面後改版面（2026-12-20 確認）：OSM 行程沒有「詳情」按鈕，點景點、三餐、住宿的名稱就用原文加座標開 Google 地圖（`PlaceTitleLink.tsx`、`buildItemMapsUrl`），名稱下方放 description；Google 行程維持「照片與詳情」。詳情卡已刪除，`src/lib/osm/placeDetails.ts` 的料理種類、營業時間轉換留給 #485。本機 `travel_mock` 有東京 OSM 行程 `5299dd19-e1b6-497e-9173-1afb1d84acae` 可看畫面。
   - 新增任務 11（#485）：OSM 行程讓 LLM 寫地點介紹（現在 description 幾乎是空的）。PLAN-010 的非目標改成只保留「不讓 LLM 挑選」，驗收條件加了介紹。下一步是 ADR 草稿與費用估算（生成時寫還是打包時預寫），確認前不呼叫 Claude（R1、R7）。
   - 看行程時發現排程不參考營業時間（排到公休日、午餐排到 17:00 才開的店），已開 #484。
   - #482 修好：OSM 景點的知名度改放 `PlaceCandidate.fame`（不再當 `rating`），規則引擎拿它代替評分，排序不變；候選卡片不再顯示星等，換成知名景點也不會被 0～5 的限制擋下。
   - #485 的 [ADR-0026](adr/0026-llm-place-descriptions-for-osm-trips.md) 已確認（2026-12-20）：介紹在**打包時**用 Message Batches 預寫（第一次日韓全部約 US$12，之後只寫資料有改的地點），另存依城市切分的介紹檔，生成與編輯只查表、不變慢；不知名地點只根據資料寫、不寫評價。在那之前，OSM 行程沒有介紹的地點顯示一段固定文字預覽版面（`src/components/PlaceDescription.tsx` 的 `OSM_DESCRIPTION_PLACEHOLDER`），#485 完成時拿掉。
   - #485 的程式完成（還沒呼叫過 Claude）：`npm run osm-describe -- <國家>` 預設只印估算（免費）；`--sample=40 --yes` 送一次真的請求看品質與實際用量；`--submit --yes` 用 Message Batches 全部送出，`--collect` 收結果寫成 `.cache/osm/descriptions/<國家>-<版本>/<格子>.json.br`。資料沒變的地點沿用舊介紹（雜湊加 `DESCRIPTION_PROMPT_VERSION`）。生成與編輯由 `placeDescriptionLookup` 只讀用到的格子，`osmFieldsOf` 把候選的 `placeDescription` 寫進 `description`。免費估算：日本 37.6 萬筆約 US$10.4、韓國 13.5 萬筆約 US$3.8（Batch，粗估）。
   - 2026-12-20 跑過一次 `--sample=40 --yes`（使用者同意，1 次請求，3,517 輸入＋5,621 輸出 tokens，約 US$0.003），40/40 通過檢查。問題：樣本依「知名優先」排序，40 個全是知名景點，沒看到不知名的餐廳；只印前 10 則。知名景點的介紹事實大致正確、不熟的寫得空泛但沒亂編；幾乎每則都有「適合安排…」，是提示詞要求「說明適合怎麼安排」造成的。實際每地點輸出約 140 tokens，重估日本約 US$14.9、韓國約 US$5.4（合計約 US$20，ADR-0026 寫的是約 US$12）。
   - #485 關閉（2026-12-20，使用者看過畫面）：只替知名地點寫介紹（[ADR-0027](adr/0027-describe-only-known-osm-places.md)，日韓合計約 US$0.11），沒有介紹的餐廳與住宿顯示程式組的種類與料理（[ADR-0028](adr/0028-kind-line-for-undescribed-osm-meals.md)）。介紹檔在本機 `.cache/osm/descriptions/{jp,kr}-2026-12-17/`（不進 git）。小問題：連鎖品牌有 wikidata 的分店也算知名，介紹寫的是品牌。
   - #480 進行中：R2 讀寫的程式完成（[ADR-0029](adr/0029-r2-reads-with-aws4fetch-and-a-current-manifest.md)：`aws4fetch`、R2 上的 `current.json` 決定版本、設了 `R2_*` 才讀 R2，否則讀本機），上傳腳本 `npm run osm-upload -- <國家>`（預設只列出，`--yes` 才傳），R2 設定步驟在 `docs/deploy.md` 第 6 節、更新流程在 `runbook.md`「更新 OSM 地點檔」。CI 通過。R2 已設定（2026-12-20）：bucket `osm-places`（Automatic，Asia Pacific，Standard，不公開），worktree 的 `.env` 已有可寫的金鑰，唯讀金鑰由使用者自己保管（給 Vercel 用），Billing Dashboard 建議設預算提醒。`npm run osm-upload -- jp`、`kr` 的試跑通過（日本地點檔 9,296 KB＋348 個介紹格子、韓國 3,404 KB＋68 個，`current.json` 目前沒有）。功能頁 [OpenStreetMap 行程](features/osm-trips.md) 與 `data-sources.md` 已寫（2026-12-20）；功能頁的已知限制開了 #486（車站名稱有時不帶「站」）、#487（連鎖分店因品牌 wikidata 算知名）。**已上傳 R2（2026-12-20，使用者同意）**：`current.json` 提供 jp、kr 的 `2026-12-17` 版（日本地點檔 9,296 KB＋348 個介紹格子、韓國 3,404 KB＋68 個）。worktree 的 `.env` 有 `R2_*`，所以 `dev:free` 現在讀 R2。驗收時大阪行程排進「奧姆真理教」（`w674035080` アレフ大阪道場，OSM 的 `wikidata` 指向組織 Q217408）：[ADR-0030](adr/0030-verify-wikidata-is-the-place-and-allow-listed-religions.md) 已確認並實作，**重新打包並上傳 R2（2026-12-20）**：Wikidata 座標已抓完（`osm_wikidata_coords`，30,785 個條目），門檻維持 5 km（距離分布：日本 28,919 筆在 0.5 km 內，超過 5 km 的大多是同名別處、迪士尼設施連到美國原版）。日本拒絕 572 個連結（509 個沒座標）、宗教場所拿掉 708 筆，韓國拒絕 110 個、拿掉 43 筆；Aleph 道場已不在地點檔。介紹不用重寫（日本 1,588、韓國 207 則沿用，沒呼叫 Claude）。順手修了 `osm-describe --collect`：舊批次的結果只給目前要介紹、雜湊相符的地點，沒有介紹了的格子寫成空的蓋掉 R2 上的舊檔。版本沒變（仍是 `2026-12-17`，同版覆蓋）。要重翻的譯名：`.cache/osm/packages/jp-retranslate.csv`（152 筆）、`kr-retranslate.csv`（30 筆），重翻前顯示原文。舊地點檔備份在 `.cache/osm/packages-before-adr30/`。**驗收第一輪（2026-12-20，`dev:free`，`travel_mock`）**：東京 7 天、首爾 4 天、大阪 7 天、釜山 7 天都是 OSM 來源，留空的餐點都是 0，沒有不在白名單的宗教場所。必去清單（只有東京、首爾有）：東京 8/14、首爾 7/14；PLAN-009 是 5 天的 7/14、9/14，天數不同不能直接比，要各用 5 天重做一份。釜山第一次生成失敗：城市中心選到行政區界（中心在海上），找不到住宿；已修（`findCity` 先選節點，日本約 50 個城市同樣受影響）。釜山景點品質差（排了夜店、樣品屋，沒排甘川文化村、海東龍宮寺），原因是知名度差距小乘上離住宿的距離，記在 #474 的留言；**使用者決定釜山照現狀驗收、排序留給 #474**（2026-12-20，記在 #480 留言）。#480 還剩：東京、首爾各用 5 天重做比必去清單；Vercel 設唯讀金鑰與 `OSM_PLACE_COUNTRIES`；重翻 `{jp,kr}-retranslate.csv` 後重新打包上傳。檢查腳本在 `.cache/trip-check.ts`（不進 git，`npx tsx .cache/trip-check.ts <行程 id…>`）。本機 Postgres 現在是主目錄的 `ai-travel-agent-db-1`；使用者在 Vercel Production 設唯讀金鑰與 `OSM_PLACE_COUNTRIES`（`docs/deploy.md` 第 6 節）。
   - 本機環境：OSM 的 worktree（`.claude/worktrees/osm-check`）已有自己的 `node_modules`、Prisma client 與 `.env`，可直接在那裡 `$env:OSM_PLACE_COUNTRIES="JP,KR"; npm run dev:free`。做法是 R8（PR #483 已合併）；那個 PR 用的 worktree `.claude/worktrees/rule-r8` 可移除。
2. #393 已完成（PR #468），`npm audit` 為 0。本機 npm 10.9 跑 `npm update`／`npm audit fix` 會遇到 arborist 的 `edgesOut` bug，改用 `npx npm@11 update <套件>`。#413（minor/patch 群組）卡在 `eslint-config-next` 16.5 的 React hooks 新規則，見 #467。下一張是 #250（CSP 強制執行）。
3. Vercel 用量：只改文件的 push 由 `scripts/vercel-ignore-build.sh` 跳過建置（#439）。一兩週後看 Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB），仍偏高再查函式打包大小。
4. 聊天：#434（精靈有、聊天沒有的三項功能）先觀察再決定；旅遊知識（#363、#364）可以依品質關卡通過的結果設計。再跑 `eval-chat` 要先問（R1），帶 `--only` 時從 Git Bash 跑。
5. 使用者操作：#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215 正式公開；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 子地點判斷的公園類、獨立目的地類型清單只以 8 組實測決定（`placeCandidatesToStopCandidates.ts`）；中英文名稱各一筆的重複抓不到（#272）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：`TURNSTILE_SECRET_KEY="" npm run dev:free` 略過人機驗證（PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""`）；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `main` 上有些舊檔案沒照 Prettier 排版，改一行就會整個檔案重排（#416）；動 Pierce 常改的 UI 檔前先看他的分支。
- 本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（編譯與產生頁面都成功，CI 的 build 與 `npm audit` 通過）。
- 重新規劃時，原本沒有移動日的地方產生的移動日仍有空的餐點（#295，known-limitation）；重新規劃後標題的城市名稱不會跟著改（只改天數，#378）。
