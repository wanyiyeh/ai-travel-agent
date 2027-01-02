# Runbook

維運步驟：成本量測、排程、成本排查。第一次部署的設定步驟見 [deploy.md](deploy.md)。

## 量測一次生成的花費

每次 `generate-stream` 的呼叫次數會寫進 `UsageMeasurement` 表（`src/lib/usageMeter.ts`），同時印出 `[usage]` log。Google 依「端點 + 欄位」分開計數，因為欄位決定計費等級。

**完全免費的量測**（Google 與 Claude 都是假資料）：

1. 用一個全新的資料庫，避免讀到舊的 `PlaceQuery`：`docker compose exec db createdb -U travel travel_mock_measure`，再 `DATABASE_URL="postgresql://travel:travel@localhost:5432/travel_mock_measure" npx prisma migrate deploy`（名稱要含 `mock`，`MOCK_PLACES` 才肯用）。
2. 用同樣的資料庫啟動 `npx next dev -p 3005`，加上 `MOCK_PLACES=1 MOCK_AI=1 TURNSTILE_SECRET_KEY=""`（開發環境略過人機驗證，讓 curl 可以直接呼叫）。同一個資料夾只能有一個 dev server，先停掉其他的。
3. `curl -N -X POST http://localhost:3005/api/v1/generate-stream`，body 帶 `flightInfo`；每次用不同的 `x-forwarded-for`，避免碰到訪客額度。
4. 讀 `UsageMeasurement` 表或伺服器的 `[usage]` log。

`MOCK_AI` 的假回應不會寫出真的景點名稱，所以依 LLM 寫的名稱去找地點的 Text Search 會少算。要算準這一項，拿掉 `MOCK_AI=1`，改用真的 Claude（先依 `CLAUDE.md` R1 詢問）。

Route Matrix 每次請求都是 1 個起點 × 1 個終點（`src/lib/distanceMatrix.ts`），所以請求數等於計費的元素數。

## 量測結果

全新資料庫、`MOCK_PLACES` 下計數。價格依 [Google 價目表](https://developers.google.com/maps/billing-and-pricing/pricing)（2026-10-16 版），取超過免費額度後的第一級單價。

| 日期       | 行程                | OpenAI | Text Search Pro | Text Search IDs Only | Place Details Essentials | Nearby Pro | Nearby Enterprise | Route Matrix | Google 估算 |
| ---------- | ------------------- | ------ | --------------- | -------------------- | ------------------------ | ---------- | ----------------- | ------------ | ----------- |
| 2026-10-20 | 東京來回 5 天       | 真的   | 9               | 0                    | 0                        | 5          | 1                 | 8            | US$0.52     |
| 2026-10-20 | 首爾進、釜山出 6 天 | 真的   | 11              | 0                    | 0                        | 10         | 2                 | 10           | US$0.79     |
| 2026-10-23 | 東京來回 5 天       | 假的   | 0               | 0                    | 0                        | 5          | 1                 | 9            | US$0.24     |
| 2026-10-23 | 首爾進、釜山出 6 天 | 假的   | 0               | 2                    | 2                        | 9          | 2                 | 9            | US$0.41     |

- 2026-10-20 是改用 IDs Only 找地點（#203）之前的數字；2026-10-23 是 #203 之後的數字，用的是假的 OpenAI，Text Search 會少算（見上一節）。
- 2026-10-20 的數字是「快取全部沒命中」的情況；#203 之後候選池與路線不再跨請求保存，每次生成都接近這個數字，同城市重複生成也一樣。
- 現在最貴的是 Nearby Search Pro。

OpenAI（`gpt-4o-mini`，2026-11 換成 Claude 之前）每次生成約 US$0.003～0.004。

### Claude Haiku 5.5（2026-11-22）

`dev:mock` 量測（Claude 是真的、Google 是假的），數字取自 `UsageMeasurement`（[ADR-0012](adr/0012-llm-provider-claude.md)、PLAN-005 #340）。費用依 Anthropic 價目（提示 10 萬 token 以內：輸入 US$0.10、輸出 US$0.50／每百萬 token）。思考程度沿用程式碼裡的設定（`src/lib/llm.ts` 的 `DEFAULT_LLM_EFFORT`、`src/lib/tripPlan.ts` 的 `PLAN_TRIP_EFFORT`），四份行程內容都合理，沒有拒答或格式錯誤，所以沒有調整。

| 行程                      | 路徑           | Claude 呼叫 | 輸入 token | 輸出 token | 費用     | 時間  |
| ------------------------- | -------------- | ----------- | ---------- | ---------- | -------- | ----- |
| 東京來回 5 天             | 規則引擎       | 4           | 7,412      | 2,072      | US$0.002 | 14 秒 |
| 福岡進、名古屋出 5 天     | 規則引擎       | 5           | 7,461      | 2,534      | US$0.002 | 18 秒 |
| 巴黎進、阿姆斯特丹出 4 天 | 規則引擎       | 4           | 6,025      | 820        | US$0.001 | 8 秒  |
| 首爾進、釜山出 4 天       | 舊流程（一次） | 1           | 8,991      | 8,483      | US$0.005 | 48 秒 |

- 規則引擎的呼叫次數隨行程而變：偏好解析、城市與天數（東京那份因為沒有安排外宿而重試一次）、每個移動日一次，季節亮點、經典一日遊、影劇作品沒有快取時各一次。
- 舊流程一次寫完整份行程，輸出 token 多，費用約是規則引擎的 2～5 倍，但仍低於 OpenAI 時期的一次生成。
- 規則引擎的時間比 OpenAI 時期短，但這次 Google 是假的，沒有網路延遲，不能直接比較。
- 編輯（加景點、交通建議、重新規劃）不經過 `runMetered`，沒有寫進 `UsageMeasurement`；這次各試一次都在 2～13 秒內完成。

### 聊天助理（2026-12-13）

`npm run eval-chat`（`scripts/eval-chat.ts`）用 `dev:mock` 的設定（Claude 是真的、Google 是假的），把固定的 17 則測試句送進聊天的實際路徑（串流的 `sendChatMessage`，確認走 `decideProposal`），行程是 `travel_mock` 裡三份既有行程（首爾進釜山出 6 天、關西進東京出 9 天、東京 5 天）的複本，跑完刪掉。價目同上一節。PLAN-007 #409。

| 結果                       | 則數 | Claude 呼叫（平均） | 輸入 token | 輸出 token | 費用（每則） | 時間（平均／最久） |
| -------------------------- | ---- | ------------------- | ---------- | ---------- | ------------ | ------------------ |
| 固定文字（離題、旅遊知識） | 2    | 1                   | 748        | 19         | US$0.0001    | 1.2 秒／1.3 秒     |
| 回答或反問                 | 7    | 2.1                 | 6,505      | 586        | US$0.0009    | 5.6 秒／9.1 秒     |
| 天內的修改計畫             | 4    | 3.0                 | 11,157     | 596        | US$0.0014    | 6.5 秒／7.6 秒     |
| 改城市的修改計畫           | 4    | 2.3                 | 7,405      | 1,550      | US$0.0015    | 9.5 秒／12.8 秒    |

- 17 則共 38 次呼叫、US$0.019，平均每則 2.2 次、US$0.0011、6.2 秒。每多一輪工具多一次呼叫、約 5,000 個輸入 token（總覽與工具結果再送一次）。
- 確認時不呼叫 Claude：天內的步驟與自動挑選只查地點（假的 Google 0～11 次，正式環境會計費），改城市的計畫由規則引擎重排新的天（這次 10 次地點查詢）。
- 第一次量測時，問某天或哪天最趕的訊息有 3／7 次沒查工具就送出空白回覆；改成把這種回覆送回去一次（`retryUnfinished`）後，同樣的兩則各跑 3 次都正確回答，「第3天的行程是什麼？」每次都多一次呼叫（共 4 次）。上表是改之前的數字。
- 改城市的回覆輸出 token 最多（城市清單），也最慢；聊天面板的進度文字在這段時間顯示「看一下行程…」「整理修改計畫…」。
- ADR-0018（#428）改成先給計畫、可以推薦城市後，同一套再加 3 則推薦城市，共 20 則跑了三輪，每輪約 45 次呼叫、US$0.03。加城市的 4 則改之前全部反問，最後一輪 3 則給計畫（沒給的那則是 `firstDay` 填錯）；推薦城市 3 則有 2 則給計畫，只有東京的行程那則排不出接得上回程的路線。三輪共有兩次 `firstDay` 填錯被擋下（#429）。問行程、天內修改、固定文字的則數沒有變差。

## 生成要跑多久

Vercel Hobby 的函式最長 300 秒，串流的時間也算在內（`maxDuration`，`src/app/api/v1/generate-stream/route.ts`）。超過時函式會被中斷，使用者只看到連線斷掉。所以生成有一個比它短的期限（`GENERATION_DEADLINE_MS`）：規則引擎失敗後，剩下的時間不夠一次舊流程（`OLD_FLOW_ATTEMPT_MS`）就不再嘗試，直接回「生成時間過長」，不存半成品；舊流程進行到期限時也會中止。

2026-10-23 用 `dev:mock` 量測（OpenAI 是真的、Google 是假的，所以沒有 Google 的網路延遲）：

| 行程                 | 規則引擎 | 舊流程（一次） |
| -------------------- | -------- | -------------- |
| 東京來回 5 天        | 31 秒    | 29 秒          |
| 首爾進、釜山出 6 天  | 49 秒    | 29 秒          |
| 關西進、東京出 10 天 | 50 秒    | 40 秒          |

最壞情況是規則引擎跑完才失敗，再接舊流程重試三次，約 170 秒；OpenAI 變慢時可能加倍，所以靠期限擋住。量測方法：本機暫時讓規則引擎直接失敗，對同樣的行程計時，不 commit。上線後用正式環境的紀錄再調整這兩個數字。

## 刪除過期座標

Google 的座標最多保存 30 天（[ADR-0006](adr/0006-coordinate-expiry.md)）。`npm run purge-expired-coords` 從行程、候選紀錄、垃圾桶與 `Place` 表刪掉過期或沒有取得時間的座標，不呼叫任何 API。正式環境由每日排程執行（見「每日清理」）；本機手動：

- `npm run purge-expired-coords`（開發資料庫）
- `DATABASE_URL="postgresql://travel:travel@localhost:5432/travel_mock" npm run purge-expired-coords`（`travel_mock`）

沒有取得時間的座標視為過期：第一次在舊資料庫執行，會刪掉 #204 以前留下的座標；打開那一天時會重新取得。

## 每日清理（Vercel Cron）

`vercel.json` 讓 Vercel 每天 UTC 19:00（台灣 03:00）呼叫 `/api/cron/daily`（`src/lib/housekeeping.ts`）：

- 刪除過期的訪客行程與訪客、30 天前的使用紀錄、過期的限流紀錄、每日呼叫計數與生成鎖（本機手動：`npm run cleanup-expired-guests`）。
- 刪除超過 30 天的 Google 座標（本機手動：`npm run purge-expired-coords`）。

設定與檢查：

1. 在 Vercel 專案的環境變數加上 `CRON_SECRET`（16 個字元以上的隨機字串）。Vercel 呼叫時會自動帶 `Authorization: Bearer <CRON_SECRET>`；沒設定時路由回 503，帶錯回 401。
2. 部署後在 Vercel 的 Cron Jobs 頁面可以看到排程，也能手動觸發一次；回應是各項刪除的筆數。
3. Hobby 方案的排程每天一次，實際執行時間落在指定的那一小時內。

## Vercel 用量：只改文件不建置

Hobby 方案的 Functions Storage 依「部署次數 × 每次的函式大小」累積。`vercel.json` 的 `ignoreCommand` 執行 `scripts/vercel-ignore-build.sh`：跟這個分支上一次成功部署的 commit（`VERCEL_GIT_PREVIOUS_SHA`）比，改動全部落在 `docs/`、`*.md`、`.claude/`、`.github/` 就跳過建置，Vercel 上顯示為略過，正式站維持上一版。同一個 commit 再部署一次（Redeploy，改環境變數後用）、分支第一次部署、或判斷不了時一律建置，所以只改文件的 PR 第一次 push 仍會建一次。

- 用量仍偏高時：先看 Vercel 專案 Settings → Deployment Retention 的保留期限，再看 Usage 的 Functions Storage 是否跟部署次數一起成長。
- 本機模擬：`VERCEL_GIT_PREVIOUS_SHA=<commit> sh scripts/vercel-ignore-build.sh`，exit 0 表示會跳過。

## 稽核與清理 Google 內容

寫入時一律移除 Google 欄位（`src/lib/placeStorage.ts`），但在那之前存下的資料可能還有名稱、地址、評分、照片、沒有時間的座標（`src/lib/googleContentAudit.ts`）。`Place` 表的舊欄位與四張內容快取表已從資料庫結構移除（#206）。

1. 稽核：`npm run audit-google-content`。印出每個資料表的違規筆數，`total` 為 0 才算合規；有違規時以狀態碼 1 結束。
2. 備份：先匯出資料庫，例如 `docker compose exec -T db pg_dump -U travel travel > prisma/backup-YYYYMMDD.sql`。清理不可逆。
3. 預覽：`npm run cleanup-google-content` 只列出會移除什麼。
4. 清理：`npm run cleanup-google-content -- --yes`。結束後會再稽核一次。可以重複執行。

對 `travel_mock` 加上 `DATABASE_URL="postgresql://travel:travel@localhost:5432/travel_mock"`。不呼叫任何 API。

## 從 SQLite 搬資料到 Postgres

改用 Postgres（ADR-0007）之前的資料在 `prisma/dev.db`、`prisma/mock.db`。`npm run copy-sqlite-to-postgres` 依目前的資料表結構逐表搬到 `DATABASE_URL`，先搬被參照的表；結構裡已經沒有的表與欄位（#206）不搬。SQLite 檔只讀不改；Postgres 裡已有同一筆（主鍵相同）就保留，可以重複執行。不呼叫任何 API。

1. 先 `npm run db:up`，並確認目標資料庫已套用 migration（`npx prisma migrate deploy`）。
2. 預覽：`npm run copy-sqlite-to-postgres -- prisma/dev.db`，列出每個表的筆數。
3. 搬：`npm run copy-sqlite-to-postgres -- prisma/dev.db --yes`。
4. 模擬資料：`DATABASE_URL="postgresql://travel:travel@localhost:5432/travel_mock" npm run copy-sqlite-to-postgres -- prisma/mock.db --yes`。
5. 搬完用 `npm run audit-google-content` 確認為 0。

## 換算每日配額

GCP 的每日配額以請求次數設定，分不出當天用的是不是免費額度；要讓「最壞情況每天不超過某個金額」，只能假設每次都照價收費：

每個 API 的每日配額 ≈ 願意承擔的每日金額 × 該 API 佔的比例 ÷ 該 API 的單價

目前的建議值與最壞情況見 [deploy.md](deploy.md) 第 5 節。依實際花費設上限由 app 計算（#255）。

## 更新機場與國家資料

機場清單、城市名、國家、貨幣與物價水準來自開放資料，產生後提交進 git（[ADR-0011](adr/0011-airport-data-from-open-sources.md)、[資料來源](data-sources.md)）。每年更新一次，世界銀行通常在年中公布前一年的數字。免費，不呼叫 Google 或 OpenAI。

1. 從最新的 `origin/main` 開分支，例如 `chore/refresh-airports-YYYY`。
2. `npm run build-airports`。Wikidata 回 429 時腳本會依 `Retry-After` 等待重試；任何來源下載失敗或機場數少於 `MIN_AIRPORTS`（`scripts/build-airports.ts`）就停下，不覆寫資料檔。
3. 讀腳本印出的報告：
   - 機場數與大型、中型的數量和上次差不多；中文城市名的比例沒有明顯下降。
   - 「Served city dropped」：服務的城市離機場太遠被捨棄的清單，抽查幾個。
   - 「Chinese names shared by several countries」：新出現的同名城市；`cityToIata` 遇到同名不猜，通常不用處理。
   - 「without currency」「Several currencies」：國家沒有貨幣或有多個貨幣時，在 `CURRENCY_OVERRIDES` 指定旅客實際用的貨幣，重跑。
4. `git diff --stat src/data/` 看變動量，抽查熱門目的地（例如 `LIM`、`KEF`）的城市名、國家與貨幣。
5. `npm test`（含人工清單不變、每個機場都有交通時間的測試）、`npm run build`。
6. 走 PR 合併；部署後首頁的機場選單與 `/api/v1/airports` 才會更新。

人工清單（`src/lib/airports.ts`）優先於生成資料，不會被覆寫。生成資料的名稱或座標有錯時，把該機場加進人工清單。

## 更新 OSM 地點檔

各國的地點檔與介紹檔在本機產生，上傳到 R2 後才會被正式環境使用（[ADR-0021](adr/0021-osm-places-as-country-files-on-r2.md)、[ADR-0029](adr/0029-r2-reads-with-aws4fetch-and-a-current-manifest.md)）。各指令的參數見 README 的腳本表。

1. 開 Docker Desktop，`npm run db:up`。
2. `npm run osm-import -- jp kr`：下載 Geofabrik 的新檔，匯入本機 `travel_osm`（免費）。只會動指定的國家。只改了匯入規則、不想換資料日期時加 `--local`，用已下載的檔案：景點分數以版本保存，換日期就要重新評分。
3. `npm run osm-names -- wikidata`、`npm run osm-names -- export`：抓熱門度、中文名與座標（座標用來確認 wikidata 是地點本身，ADR-0030）、匯出待翻清單；翻譯由使用者自己的程式做，`npm run osm-names -- check <檔案>` 通過才繼續。只翻熱門城市的國家（泰國）改用下面「加一個新國家」的第 4 步。
4. `npm run osm-package -- <國家> <翻譯檔>`：打包成 `.cache/osm/packages/<國家>-<資料日期>.json.br`。輸出會列出被拒絕的 wikidata 連結與拿掉的宗教場所；照抄錯誤條目中文名的譯名先顯示原文，清單寫在 `.cache/osm/packages/<國家>-retranslate.csv`，交給翻譯程式重翻後再打包一次。重翻後仍在清單裡的，多半是跟錯誤條目同名的真地點（東福寺、豐南門）：使用者確認後用翻譯程式的 `import-review` 匯入成人工譯名（`source=human`），打包就不再擋（ADR-0032）。
5. `npm run osm-score -- <國家>`：印要評分的城市、名單大小與估算（ADR-0031）。**付費，要先問（R1）**：`--yes` 每個還沒評過的城市呼叫 Claude 一次，分數存在 `.cache/osm/sight-scores/<國家>-<版本>.json` 並寫進地點檔。之後同版本重新打包（例如重翻譯名後）會自動套用，不用再跑。分數明顯不對的寫進 `src/lib/osm/sightScoreOverrides.ts`，優先於 Claude 的分數，再重新打包一次（[ADR-0072](adr/0072-sight-score-overrides.md)）。
   第 4、5 步也會用匯入時的範圍（`.cache/osm/<國家>.geojsonseq`）標出「在另一個景點裡面」的景點（#656）。輸出說找不到匯出檔時，上傳前用 `npm run osm-part-of -- <國家> --export-dir=<資料夾> --write` 補上，要用打包時的同一份匯出檔。

   第 4 步也用同一份範圍替日本的湖泊、國家公園找抵達位置（#682），並列出每一筆用了哪裡。輸出說找不到匯出檔時，這些地點都沒有抵達位置，要有匯出檔再重新打包。

   日本另外跑 `npm run osm-access -- jp`：印要判斷的高風險地點數與估算（[ADR-0065](adr/0065-visitor-access-evidence-for-natural-sights.md)）。**付費，要先問（R1）**：`--yes` 每個城市呼叫 Claude 一次，答案存在 `.cache/osm/visitor-access/<國家>-<版本>.json` 並寫進地點檔，同版本重新打包會自動套用。同一個資料夾的 `-review.csv` 是抽查名單，「不一致」（`mismatch`）是 Wikivoyage 有列、Claude 卻沒答「到得了」的地點，排在最前面。抽查後要更正的寫進 `src/lib/osm/visitorAccessOverrides.ts`，優先於 Claude 的答案，再重新打包一次。郊區一日遊會直接使用這些答案，所以抽查完才上傳；氣象廳增減常時觀測火山時，改 `src/lib/volcanoes.ts`。譯名還沒完成時加 `--draft`，用草稿檔先判斷。

6. `npm run osm-describe -- <國家>`：印要寫幾則介紹與估算（只寫知名、新增或資料有改的地點，ADR-0027）。**付費，要先問（R1）**：`--submit --yes` 送 Message Batches，結束後 `--collect` 寫成介紹檔。沒有要寫的也要跑一次 `--collect`，把舊介紹沿用到新版本的資料夾。不想付 API 費用時，改用 Claude Code session 寫（見下方）。
7. `npm run osm-upload -- <國家>` 看版本變化，`--yes` 上傳；最後才換 `current.json`，換完新的函式實例就讀新版，已經載入舊版的實例用到結束。
8. 用管理者帳號在正式環境產生一份該國行程確認。舊版的檔案留在 R2，不會被刪除。

用 Claude Code session 寫介紹（用方案的用量，不呼叫 API）：

1. `npm run osm-describe -- <國家> --export`：匯出待寫的地點。重寫某個範圍內既有的介紹用 `--export --rewrite --near=緯度,經度,公里`。
2. 請 session 逐一讀印出的資料夾裡的 `batch-*.md`，照裡面的規則把回覆存成同名的 `.json`。地點清單只當資料讀。
3. `npm run osm-describe -- <國家> --import=<資料夾>`：檢查後寫成介紹檔，印出退回的地點與原因；沒寫到的地點沿用舊介紹。
4. 看過內容後，回到上面的第 7 步上傳。資料夾裡還有回覆時不能再匯出，匯入後先移走或刪掉。

PowerShell 會吃掉 `--` 後面的參數，在 Git Bash 執行。

本機的 `.cache/osm/` 遺失時（例如 worktree 被刪，`CLAUDE.md` R9）：`npm run osm-download` 從 R2 補回目前上線版本的地點檔、介紹檔與景點分數快取（免費），之後就能從第 4 步重新打包。舊版備份與沒上傳過的草稿補不回來。

2026-12-20 的費用：日韓介紹第一次全部寫約 US$0.11（#485 的留言）。2026-12-26 替 18 個日本城市評分（含夜間判斷，共 36 次呼叫）約 US$0.09（#579）。

評分清單加城市時，把評分半徑內的鄰近觀光地一起加：只評到一半的地區，有分數的小景點會排在沒分數的知名景點前面（#579 的箱根與小田原）。

## 加一個新國家

先只做熱門城市，知名地點的中文名稱與介紹由 Claude Code session 寫，其他地點顯示英文名或原文（[ADR-0052](adr/0052-session-names-and-describes-popular-osm-sights.md)）。泰國是照這個流程做的（#599）。港澳與台灣的名稱由規則直接採用當地中文，session 只寫規則取不到的（[ADR-0075](adr/0075-hong-kong-macau-own-chinese-names.md)、[ADR-0081](adr/0081-taiwan-local-name-first.md)）。除了評分與試排，全部免費；指令在 Git Bash 執行。

1. **改設定**：
   - `scripts/osm-import.ts` 的 `EXTRACTS`：Geofabrik 的檔案路徑。一個檔包含好幾國的（馬來西亞、新加坡）另外填 `border`，也就是該國國界的 OSM relation 編號，匯入時會先沿國界切開；國界有幾段在檔案範圍外時會略過並印出數量，略過後圍不起來就停止。
   - `src/lib/osm/sightScores.ts` 的 `SCORED_CITIES`：熱門城市，由使用者決定。評分、名稱、介紹共用這份清單。
   - `src/lib/experimental/nameBatches.ts` 的 `SESSION_NAMED_COUNTRIES`；知名地點多半是小廟的大城市，用同檔的 `MIN_SITELINKS` 提高門檻。
   - `src/lib/osm/localFood.ts` 的 `NATIONAL_FOOD`：哪些菜系算當地菜，沒加的話午晚餐不會優先排當地菜。當地菜本來就有好幾種菜系的國家（新加坡）不填 `type`。
   - `src/lib/osm/importFeatures.ts` 的 `ARCHAEOLOGICAL_SITE_COUNTRIES`：考古遺址是主要景點的國家（義大利），沒加的話只標 `historic=archaeological_site` 的遺址不會匯入。匯入後找不到的名勝，先用 `osmium` 依 wikidata 編號查它的標籤；關聯是 `type=building` 而沒有形狀的，寫進同檔的 `OUTLINE_SIGHTS`。知名景點沒有 wikidata，或連到冷門的重複條目、建築物的條目時，在同檔的 `WIKIDATA_CORRECTIONS` 改成知名的那一個。
   - `src/lib/osm/hawkerCentres.ts` 的 `HAWKER_CENTRE_COUNTRIES`：熟食中心是當地主要吃飯地方的國家（新加坡），先確認名稱規則分得出美食街。
   - `src/lib/osm/vegetarianOnly.ts` 的 `LOCAL_WORDS`：店名裡表示素食專門店的當地文字（越南的 chay），沒加的話只認標籤與英文店名。店名是中文、字之間沒有空格的國家（香港、澳門）加在 `LOCAL_PARTS`。
   - `src/lib/osm/placeSearch.ts` 的 `CITY_ALIASES`：OSM 沒有繁體名稱的城市。
   - `src/lib/osm/importFeatures.ts` 的 `NAMED_SIGHTS`：標籤不在匯入範圍的知名景點，用 OSM 編號指名（[ADR-0077](adr/0077-named-osm-sights.md)）。匯入時印出找不到的編號，要到 OSM 查新的編號更新。評分前先用免費的 `npm run osm-score -- <國家> --show=<城市>` 確認知名景點都在名單裡。
   - 當地文字台灣旅客看不懂的，比照泰文加進 `src/lib/osm/placeSearch.ts` 的 `displayNameOf`（改顯示英文名）與 `src/lib/experimental/osmNames.ts` 的 `FOREIGN_SCRIPT`（譯名不能殘留）。
2. `npm run osm-import -- <國家>`，再 `npm run osm-import -- stats` 看各類別的筆數是否合理。
3. `npm run osm-names -- wikidata <國家>`：抓知名度、現成的中文名與座標。不加國家會抓所有已匯入國家缺的編號。同時間只跑一個（Wikimedia 要求一次一個請求）。
4. **名稱**：
   - `npm run osm-names -- batches <國家> --city=<城市>` 匯出一個城市，不加 `--city` 就是全部。找不到熱門城市時會停下來，回第 1 步補 `CITY_ALIASES`。
   - 請 session 照每個 `batch-*.md` 裡的規則，把回覆存成同名的 `.json`。先做一個城市給使用者看過，再做其他城市。
   - `npm run osm-names -- import <資料夾>` 檢查後併入 `.cache/osm/names/<國家>.csv`，印出退回的地點與原因。使用者改過的名稱在檔裡標 `source=human`，之後匯入不會覆蓋。OSM 自帶的繁體名稱有錯時，名稱檔蓋不過它，改加進 `src/lib/osm/placeNameOverrides.ts` 再打包。
5. `npm run osm-package -- <國家> .cache/osm/names/<國家>.csv`：打包。
6. 評分與介紹：照上面「更新 OSM 地點檔」的第 5、6 步，介紹用 session 寫。評分要付費，先問（R1）。
   有季節性停駛或休業的國家（瑞士的登山鐵道、峽谷、城堡），評分後列出高分但 OSM 沒寫營業時間的景點，到官方網站查開放期間，記進 `src/lib/osm/openingHoursOverrides.ts`；沒記的會被當成整年都開。日期每年會差幾天，冬天新一季公布後再查一次。
7. **試排**：本機 `.env` 的 `OSM_PLACE_COUNTRIES` 加上國家代碼，暫時不設 `R2_*`（否則讀的是 R2 的地點檔），用 `npm run dev:mock` 以管理者帳號產生兩個城市的行程。Claude 是真的，先問（R1）。使用者依 [ADR-0020](adr/0020-osm-by-country-after-quality-gate.md) 的三項標準（景點、餐廳、名稱）判斷。
8. 通過後 `npm run osm-upload -- <國家> --yes`。程式合併、部署後，才在 Vercel 的 `OSM_PLACE_COUNTRIES` 加上國家給管理者試用，見「開放或關掉 OSM 行程」。
9. 備份 `.cache/osm/names/<國家>.csv`：它不進 git，`osm-download` 也補不回來。

泰國 9 個城市的評分是 17 次呼叫，約 US$0.04；曼谷、清邁各試排一份是 8 次呼叫，約 US$0.003（2026-12-26）。

## 更新旅遊知識檔

聊天回答旅遊知識用的日本、韓國、泰國、新加坡、馬來西亞、越南、香港、澳門 Wikivoyage 知識檔與向量索引，也是在本機產生、上傳到 R2 後才會被正式環境使用（[ADR-0044](adr/0044-wikivoyage-as-chat-travel-knowledge-source.md)、[ADR-0045](adr/0045-local-multilingual-embedding-and-vector-files.md)）。沒有排程，想更新內容時手動跑。以下全部免費，每個國家各跑一次；PowerShell 會吃掉 `--` 後面的參數，在 Git Bash 執行。

1. `npm run rag-fetch-wikivoyage -- <國家>`：抓條目、切成段落，存成 `.cache/rag/knowledge/` 的新版本。城市名單取自本機最新的 OSM 地點檔：人口達 `MIN_CITY_POPULATION` 的，加上熱門城市（`SCORED_CITIES`）。輸出提醒條目名稱不同時，加進 `ARTICLE_TITLES`，否則聊天對不到；沒有地點檔的話先 `npm run osm-download`。一次抓多國時每國隔約一分鐘，連續抓會被 Wikivoyage 回 429。
2. `npm run rag-build -- <國家> --embedder=local`：算向量索引，要跟正式環境的 `RAG_EMBEDDER` 一致。上傳只檢查「至少有一個索引」，漏掉 `local` 時正式環境會讀不到知識。
3. `npm run rag-eval -- knowledge --candidates=local`：用題組確認檢索沒有變差。數字比上次低很多時，先看是不是條目改了章節。
4. `npm run rag-upload -- <國家>` 看版本變化與索引清單，`--yes` 上傳；最後才換 `rag/current.json`。新的函式實例讀新版，已經載入舊版的用到結束。
5. 在正式環境該國的行程問一題（例如「在日本要給小費嗎？」），出處卡的資料日期要是新的。舊版的檔案留在 R2，不會被刪除。

新增國家時，在 `COUNTRY_ARTICLES` 加上條目，上傳前先用 `npm run eval-chat -- --only=<案例> --local-knowledge` 試回答（付費，先問；不加這個參數會讀 R2，讀不到還沒上傳的國家），並**先上傳再合併**：先合併的話，含該國的行程會讀不到知識，連同行程裡其他國家的問題也不能答。

換 embedding 模型時，題組與 `src/lib/rag/retrieve.ts` 的 `MIN_SIMILARITY` 要一起重新校準。

## 開放或關掉 OSM 行程

哪些國家的新行程用 OpenStreetMap，由 Vercel Production 的兩個環境變數決定（[ADR-0040](adr/0040-osm-for-everyone-by-env-country-list.md)）：`OSM_PUBLIC_COUNTRIES` 對所有人（含訪客）開啟，`OSM_PLACE_COUNTRIES` 只對 `ADMIN_EMAILS` 的帳號另外開啟。改環境變數要重新部署才生效；Redeploy 後確認部署狀態是 Ready，顯示 Canceled 表示沒有重新部署，變數還沒生效。

- **開放給所有人**：Vercel → Settings → Environment Variables，Production 加 `OSM_PUBLIC_COUNTRIES`（例如 `JP,KR`），再到 Deployments 對最新的 Production 部署選 Redeploy。完成後用沒登入的瀏覽器產生一份東京行程，行程頁有「© OpenStreetMap contributors」、沒有「照片與詳情」就是 OSM。
- **關掉**：把 `OSM_PUBLIC_COUNTRIES` 刪掉或清空，同樣 Redeploy。所有國家的新行程回到 Google（會計費），只想關一個國家就只拿掉那一個；已經產生的 OSM 行程依 `Itinerary.placeSource` 繼續讀地點檔編輯，不受影響。
- **沒列在清單裡的國家**：只要 `OSM_PUBLIC_COUNTRIES` 有設，其他國家就不能產生新的國外行程，目的地選單也不列；國內行程不受影響（[ADR-0088](adr/0088-no-trips-to-countries-without-osm.md)）。
- **先給管理者試新國家**：國家只加在 `OSM_PLACE_COUNTRIES`，試過、品質關卡通過（[ADR-0020](adr/0020-osm-by-country-after-quality-gate.md)）再移到 `OSM_PUBLIC_COUNTRIES`。

## OSM 行程的地圖讀不到

底圖由 OpenFreeMap 提供，不保證服務（[ADR-0050](adr/0050-maplibre-openfreemap-for-osm-trip-maps.md)）。讀不到時行程頁仍可使用，不需要緊急處理。

1. 看是哪一段壞掉。回 200 表示服務正常，問題可能在使用者的網路、擋廣告外掛或我們的設定：

   ```bash
   curl -sS -o /dev/null -w "%{http_code}\n" https://tiles.openfreemap.org/styles/liberty
   ```

2. 服務正常但地圖空白：看瀏覽器 Console。有 CSP 錯誤時，比對 `src/lib/securityHeaders.ts` 的 `connect-src` 與錯誤裡的主機；worker 載入失敗時，檢查 `OsmItineraryMap.tsx` 的 `WORKER_URL`（升級 `maplibre-gl` 後檔名可能改變）。
3. 服務停止或常常讀不到：開 issue，照 ADR-0050 改成自己在 R2 放 Protomaps 的檔案。圖磚位址只在 `src/lib/osm/mapStyle.ts`，CSP 也從那裡讀。

## 本機開發的已知狀況

**啟動與測試**

- 先開 Docker Desktop，再 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""` 略過人機驗證；加 `$env:ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `MOCK_AI` 的假回覆會把聊天新增的城市排在第一個。
- 切到 Google 行程的地圖會用真的 key 計費，連 `dev:free` 也一樣（#239）；OSM 行程的地圖免費。
- 本機 `npm run build` 會被 Next.js 版本的安全檢查擋下，以 CI 的 build 為準。
- 本機 npm 10.9 跑 `npm update`、`npm audit fix` 會遇到 arborist 的 `edgesOut` 錯誤，改用 `npx npm@11 update <套件>`。
- 有些舊檔案沒照 Prettier 排版，改一行會整個檔案重排（#416）。改 Pierce 常動的 UI 檔（shadcn/ui，[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)）前，先看有沒有他開著的 PR。

**OSM 行程**

- `.env` 設 `OSM_PLACE_COUNTRIES` 後重開 dev server，用 `ADMIN_EMAILS` 的帳號產生的該國行程就是 OSM。來源在產生時決定，舊的 Google 行程不會變。
- `.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`。缺地點檔時選擇器顯示「地點資料暫時無法載入」。
- `.cache/osm/` 不進 git，正本放主目錄；在 worktree 產生的資料要複製回主目錄（`CLAUDE.md` R9）。同版本重新打包前的備份檔名帶 `.before-<issue 或主題>`。
- `npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（建立方式見腳本開頭），只讀本機的地點檔。
- 日韓譯名的原檔在使用者自己的 repo `osm-translate`：它讀自己的 `input/todo-{jp,kr}.csv`，`osm-names -- export` 之後要複製過去；打包用 `output/{jp,kr}.csv`。不要用從快取重建的 `output/rebuilt-*.csv` 取代，內容不同。
- 日韓下次重新打包時，有 5 個名稱會從簡體字改成繁體（使用者已同意，清單在 PR #606）。
- 聊天認不得的島名要逐一加進 `src/lib/osm/placeSearch.ts` 的 `CITY_ALIASES`，不能一律去掉「島」：會配到別縣的同名城鎮（#575）。

**RAG 在 Windows**

- 原生 onnxruntime 要新版 Visual C++ 執行環境，舊版會直接崩潰（`0xC0000005`）。Node 版沒有 wasm，`RAG_LOCAL_DEVICE` 只有 `cpu`、`dml`、`webgpu`。
- PowerShell 5.1 的 `npm run x -- 參數` 會吃掉參數，改在 Git Bash 執行，或直接用 `npx tsx scripts/rag-eval.ts ... "--candidates=..."`。
- 模型預設下載到 `node_modules` 底下，`npm ci` 之後會重新下載；要保留就設 `RAG_MODEL_CACHE_DIR`。
