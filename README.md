# AI Travel Agent

以機票為核心的 AI 旅遊行程規劃工具。輸入去回程航班與偏好，產生每天的景點、住宿與三餐；產生後可以拖拉排序、編輯、重新生成單一景點，或直接跟行程助理說要怎麼改。

> 個人作品集專案。目前低調上線中，正式公開前不放網址。

## 功能

- **從航班開始規劃**：輸入去回程機場與時間，自動算出抵達日、離開日可用的時間，多城市行程會安排移動日的交通。首頁可用代碼、中文、英文搜尋全球約 3,200 個中大型機場（[功能頁](docs/features/airports.md)）。
- **自由文字偏好**：「想看櫻花、不吃牛、帶長輩」這類描述會被解析成結構化偏好，影響景點類型、步調與餐廳篩選。
- **串流生成**：生成過程以 SSE 回傳進度，使用者看得到每個城市的進展。
- **行程編輯**：地圖與列表兩種檢視；景點與午餐、點心、晚餐可在當天拖拉（[功能頁](docs/features/meal-positions.md)）；單一景點換掉、重新挑住宿或餐廳；刪除的東西進垃圾桶，可以復原。
- **行程助理**：在行程頁用自然語言問這趟行程，或請助理刪除、換掉、加入景點與餐廳；每個修改都先變成提案卡，按「確認」才套用。日本、韓國、泰國、新加坡、馬來西亞、越南、香港、澳門的行程還能問當地的旅遊知識（小費、禮儀、交通卡），回答附 Wikivoyage 出處；也能用描述找地點，例如「加一個下雨也能去的景點」。不相關的問題會被擋下，也有每日則數上限（[功能頁](docs/features/itinerary-chat.md)）。
- **重新規劃城市**：透過聊天助理插入、移除或調整城市與天數，保留想留的天，其餘重新產生（[功能頁](docs/features/transit-days.md)）。
- **帳號與訪客**：Google 登入；未登入也能生成一次，登入時把訪客行程接過來。使用者可自行刪除帳號與所有資料（[功能頁](docs/features/account-deletion.md)）。
- **手機版**：響應式排版，手機上可以完成生成、拖拉與編輯（[功能頁](docs/features/mobile-layout.md)）。

## 設計重點

這個專案大部分的工夫花在「讓 LLM 只做它擅長的事」與「控制外部 API 的成本與條款風險」。

- **規則引擎 + LLM 混合生成**：每天放哪些景點、順序、時段由純函式的規則引擎決定（[`src/lib/scheduler/`](src/lib/scheduler/)），三餐與住宿也由規則從候選池挑選。LLM 只負責解析偏好、決定城市順序與天數、移動日的交通，以及季節亮點、經典一日遊等需要「知識」的建議。結果更穩定、可測試，生成成本也大幅下降。規則引擎失敗時退回舊的「LLM 一次產生整份行程」流程。
- **遵守 Google Maps 服務條款**：資料庫只保存 place ID 與附取得時間的座標，過期自動刪除；送給 LLM 的輸入不放任何 Google 內容，地點文案改用模板（[ADR-0004](docs/adr/0004-google-maps-content-storage.md)、[ADR-0006](docs/adr/0006-coordinate-expiry.md)、[ADR-0008](docs/adr/0008-no-google-content-in-llm-input.md)）。
- **成本防護**：所有計費的 Google 呼叫都經過同一個出口（`src/lib/googleFetch.ts`），可一次換成假資料；花錢的操作有 IP 限流、使用者／裝置額度、全站每日上限、同一 IP 同時只能一個生成，以及 Cloudflare Turnstile 人機驗證。量測方式與實測花費見 [runbook](docs/runbook.md)。
- **聊天不直接改資料**：伺服器先分類訊息，每一類只給 LLM 一種輸出格式，修改只能從白名單動作產生提案；權限與「行程是否已經變了」都在伺服器確認，不交給 LLM 判斷（[ADR-0013](docs/adr/0013-chat-server-side-authorization.md)）。
- **先評估再選型的 RAG**：旅遊知識先用人工標註的題組比較檢索方案，再決定用本機多語模型與檔案式的向量索引，不加向量資料庫（[ADR-0045](docs/adr/0045-local-multilingual-embedding-and-vector-files.md)）；找地點實測後，向量搜尋不如讓 LLM 從附近候選挑，所以沒有採用（[ADR-0048](docs/adr/0048-claude-picks-nearby-places-for-chat-requests.md)）。
- **提示注入防護**：請求帶來的任何值都只放在 user 訊息並標記為不可信，系統提示只有我們自己的文字（`src/lib/llm.ts`、`src/lib/untrustedInput.ts`）。
- **可免費開發與測試**：`npm run dev:free` 把 Google 與 Claude 都換成假資料；整合測試跑在真的 Postgres 上、不呼叫任何付費 API。

每個「選 A 不選 B」的取捨都記在 [決策紀錄（ADR）](docs/adr/README.md)，例如 [LLM 從 OpenAI 換成 Claude](docs/adr/0012-llm-provider-claude.md)、[機場資料改用開放資料產生](docs/adr/0011-airport-data-from-open-sources.md)。

## 架構

```mermaid
flowchart LR
  U[瀏覽器] -->|"src/proxy.ts：限流、body 上限"| API[src/app/api/v1]
  API --> AUTH[Auth.js / 訪客 cookie<br/>額度、Turnstile]
  API --> LIB[src/lib 商業邏輯]
  LIB --> SCH[src/lib/scheduler<br/>規則引擎]
  LIB --> LLM[llm.ts] --> CL[Claude API]
  LIB --> GF[googleFetch.ts] --> G[Google Places / Routes]
  LIB --> DB[(PostgreSQL)]
```

生成主流程、資料模型與存取控制見 [docs/architecture.md](docs/architecture.md)。

## 技術棧

| 類別       | 使用                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 框架       | Next.js 16（App Router）、React 19、TypeScript                                                                                |
| UI         | Tailwind CSS、`@dnd-kit`（拖拉）、`@vis.gl/react-google-maps`（Google 行程的地圖）、MapLibre 加 OpenFreeMap（OSM 行程的地圖） |
| AI         | Claude API（Anthropic），模型見 `src/lib/llm.ts`，可用 `LLM_MODEL` 切換                                                       |
| 地點與路線 | Google Places API (New)、Routes API、Places UI Kit                                                                            |
| 資料庫     | PostgreSQL + Prisma（本機 Docker、正式環境 Neon）                                                                             |
| 驗證與安全 | Auth.js（Google 登入）、Zod、Cloudflare Turnstile                                                                             |
| 測試       | Vitest（單元測試 + 真 Postgres 的整合測試）                                                                                   |
| 部署       | Vercel（含每日清理的 Cron）、Neon                                                                                             |
| CI         | GitHub Actions：`npm audit`、lint、單元測試、整合測試、build                                                                  |

外部資料（OurAirports、Wikidata、世界銀行、Open-Meteo、ExchangeRate-API）的用途與出處見 [docs/data-sources.md](docs/data-sources.md)。

## 快速開始

1. 安裝依賴
   ```bash
   npm install
   ```
2. 設定環境變數：把 `.env.example` 複製成 `.env` 後填入自己的值（見下表；Prisma 指令只讀 `.env`）
3. 啟動本機 Postgres（需要先開 Docker Desktop），並套用 migration
   ```bash
   npm run db:up
   npx prisma migrate deploy
   ```
   `docker-compose.yml` 建立三個資料庫：`travel`（`npm run dev`）、`travel_mock`（`dev:mock`、`dev:free`）、`travel_test`（整合測試）。資料存在 Docker volume，`docker compose down -v` 會刪掉。
4. 啟動開發伺服器。想先完全免費地試，用假資料模式：
   ```bash
   npm run dev:free
   ```
   要用真實的 Google 與 Claude（會產生費用）則用 `npm run dev`。開啟 [http://localhost:3000](http://localhost:3000)。

## 環境變數

把 `.env.example` 複製成 `.env` 後填入。「必填」欄：**開發** 是用 `npm run dev` 跑完整功能時要有，**正式** 是部署時才必填。

| 變數                                                                     | 必填 | 說明                                                                                                                                        |
| ------------------------------------------------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                           | 開發 | Postgres 連線字串，本機為 `postgresql://travel:travel@localhost:5432/travel`                                                                |
| `ANTHROPIC_API_KEY`                                                      | 開發 | Claude API 金鑰（Claude Console 建立）                                                                                                      |
| `LLM_MODEL`                                                              | 否   | 換模型用，預設見 `src/lib/llm.ts` 的 `DEFAULT_LLM_MODEL`                                                                                    |
| `GOOGLE_PLACES_API_KEY`                                                  | 開發 | 後端用的 Google 金鑰（Places、Routes）                                                                                                      |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`                                        | 開發 | 前端用的 Google 金鑰（地圖）                                                                                                                |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`                                         | 否   | 自訂地圖樣式用的 Map ID                                                                                                                     |
| `AUTH_SECRET`                                                            | 開發 | 簽署登入 session 的隨機字串，產生方式見下方                                                                                                 |
| `AUTH_GOOGLE_ID`                                                         | 開發 | Google OAuth 用戶端 ID，設定方式見下方                                                                                                      |
| `AUTH_GOOGLE_SECRET`                                                     | 開發 | Google OAuth 用戶端密碼                                                                                                                     |
| `ADMIN_EMAILS`                                                           | 否   | 管理者的 Google email，逗號分隔，不受使用額度限制                                                                                           |
| `MOCK_AI`                                                                | 否   | Claude 改用假資料，值見下方                                                                                                                 |
| `MOCK_PLACES`                                                            | 否   | Google 改用假資料；`dev:mock`、`dev:free` 會自動設定                                                                                        |
| `MOCK_DATABASE_URL`                                                      | 否   | 假資料模式用的資料庫，名稱必須含 `mock`                                                                                                     |
| `OSM_PUBLIC_COUNTRIES`                                                   | 否   | 所有人（含訪客）都用 OpenStreetMap 產生行程的國家，例如 `JP,KR`（ADR-0040）                                                                 |
| `OSM_PLACE_COUNTRIES`                                                    | 否   | 只有管理者先試用 OpenStreetMap 的國家，加在 `OSM_PUBLIC_COUNTRIES` 之外，例如 `JP,KR`（PLAN-010）                                           |
| `OSM_PLACE_FILE_DIR`                                                     | 否   | 地點檔的資料夾，預設 `.cache/osm/packages`（`npm run osm-package` 的輸出）                                                                  |
| `OSM_PLACE_FILE_DRAFTS`                                                  | 否   | `1` 時也讀翻譯還沒完成的 `*-draft` 地點檔，只在本機試用                                                                                     |
| `OSM_DESCRIPTION_DIR`                                                    | 否   | 地點介紹檔的資料夾，預設 `.cache/osm/descriptions`（`npm run osm-describe` 的輸出）                                                         |
| `R2_ACCOUNT_ID`、`R2_BUCKET`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY` | 否   | Cloudflare R2；四個都設才從 R2 讀地點檔與介紹檔（ADR-0029）。本機放可寫的金鑰給 `osm-upload`，Vercel 只放唯讀的（`docs/deploy.md` 第 6 節） |
| `RAG_EMBEDDER`                                                           | 否   | PLAN-014 聊天檢索的 embedding：`hash`（預設）、`local`（ADR-0045）或 `voyage`；`MOCK_AI` 時是 `hash`                                        |
| `VOYAGE_API_KEY`、`VOYAGE_MODEL`、`VOYAGE_DIMS`                          | 否   | `RAG_EMBEDDER=voyage` 或 RAG 腳本用 Voyage 時必填前兩個（付費，R1）                                                                         |
| `RAG_CACHE_DIR`、`RAG_LOCAL_*`、`RAG_MODEL_CACHE_DIR`                    | 否   | RAG 的資料夾（預設 `.cache/rag`）、local 模型的設定與下載位置；Windows 要裝新版 Visual C++ 執行環境                                         |
| `WIKIMEDIA_USER_AGENT`                                                   | 否   | 抓 Wikivoyage 的 User-Agent                                                                                                                 |
| `CSP_ENFORCE`                                                            | 否   | `1` 時 CSP 改成強制執行（預設只回報，#250）                                                                                                 |
| `CRON_SECRET`                                                            | 正式 | 每日清理路由（`/api/cron/daily`）的密碼，16 個字元以上；沒設定時一律拒絕                                                                    |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`                                         | 正式 | Cloudflare Turnstile 的 site key（生成前的人機驗證）                                                                                        |
| `TURNSTILE_SECRET_KEY`                                                   | 正式 | Cloudflare Turnstile 的 secret key                                                                                                          |

補充說明：

- **`AUTH_SECRET`**：32 bytes 以上的隨機字串，可用下面的指令產生：
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ```
- **`AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`**：在 Google Auth Platform → 用戶端 → 建立「網頁應用程式」，重新導向 URI 填 `http://localhost:3000/api/auth/callback/google`。
- **`MOCK_AI`**：`1` 立即回傳假資料、`slow` 模擬 3.5 秒延遲、`error` 模擬失敗。涵蓋整個行程生成流程，沒有 mock 的 Claude 呼叫會被擋下而不是計費（`src/lib/mockAi.ts`）。聊天的旅遊知識用內建的假知識檔；設了 `RAG_CACHE_DIR` 才讀那個資料夾裡的真檔。完全不花錢的開發直接用 `npm run dev:free`。
- **`MOCK_PLACES` / `MOCK_DATABASE_URL`**：不要在正式環境設定。
- **Turnstile**：開發環境沒設定時會略過驗證；正式環境沒設定則一律拒絕生成。
- **`OSM_PUBLIC_COUNTRIES` / `OSM_PLACE_COUNTRIES`**：抵達與回程的機場都在開啟的國家時（所有人看 `OSM_PUBLIC_COUNTRIES`，管理者另外加上 `OSM_PLACE_COUNTRIES`），地點改從地點檔找、交通時間用估算，整份不呼叫 Google。`OSM_PUBLIC_COUNTRIES` 有設時，其他國家不能產生國外行程；沒設時用 Google。讀不到地點檔就照舊用 Google。本機試用：先 `npm run osm-package` 產生檔案（翻譯沒完成時加 `--draft` 並設 `OSM_PLACE_FILE_DRAFTS=1`），再用 `npm run dev:free` 以 `ADMIN_EMAILS` 裡的帳號登入。
- **兩組 Google key 請分開**：前端的 `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` 會被打包進瀏覽器、人人看得到，只開 Maps JavaScript API 與 Places UI Kit，並限制網域；後端的 `GOOGLE_PLACES_API_KEY` 只開 Places API (New) 與 Routes API。
- Google 與 Claude 都有實際費用，量測與排查方式見 [docs/runbook.md](docs/runbook.md)。

## 可用指令

| 指令                                     | 說明                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                            | 開發伺服器（真實 Google 與 Claude，會產生費用）                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run dev:mock`                       | 開發伺服器，Google 全部用假資料（`MOCK_PLACES`、`travel_mock` 資料庫），Claude 仍是真的                                                                                                                                                                                                                                                                                                                                                                                         |
| `npm run dev:free`                       | 開發伺服器，Google 與 Claude 都用假資料，完全不花錢                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `npm run db:up`                          | 啟動本機 Postgres（Docker）                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run build` / `npm run start`        | 建置正式版 / 啟動已建置的正式版                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run lint`                           | ESLint 檢查                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm test`                               | 單元測試（不碰資料庫）                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm run test:integration`               | 整合測試（真 Postgres `travel_test`、假 AI；不可平行跑、不可指向開發資料庫）                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run seed`                           | 灌入測試資料（會呼叫 Claude 與 Google Places，會產生費用）                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run build-airports`                 | 從 OurAirports、Wikidata、世界銀行重新產生 `src/data/` 的機場與國家資料並印出抽查報告（免費；每年一次，見 ADR-0011）                                                                                                                                                                                                                                                                                                                                                            |
| `npm run cleanup-expired-guests`         | 手動執行每日清理中的過期訪客、舊使用紀錄與限流資料部分（正式環境由 Vercel Cron 每天執行）                                                                                                                                                                                                                                                                                                                                                                                       |
| `npm run purge-expired-coords`           | 刪除過期的 Google 座標（不呼叫任何 API，見 `docs/runbook.md`）                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npm run audit-google-content`           | 檢查資料庫裡還有沒有不能保存的 Google 內容，有就以狀態碼 1 結束（不改任何資料）                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run cleanup-google-content`         | 移除舊資料裡的 Google 內容；不加 `-- --yes` 只列出會移除什麼（不可逆，先備份，見 `docs/runbook.md`）                                                                                                                                                                                                                                                                                                                                                                            |
| `npm run copy-sqlite-to-postgres`        | 把舊的 SQLite 檔（`prisma/dev.db`、`mock.db`）搬進 `DATABASE_URL` 的 Postgres；不加 `-- <檔案> --yes` 只預覽，可重複執行（見 `docs/runbook.md`）                                                                                                                                                                                                                                                                                                                                |
| `npm run claim-demo-itineraries`         | 一次性：把舊示範使用者的行程轉給第一個 `ADMIN_EMAILS` 帳號，可重複執行                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm run eval-visitor-access`            | PLAN-020：用 `scripts/visitor-access-eval/` 的日本地點，測 Claude 分不分得出一般旅客到不到得了；預設只印請求內容（免費），`-- --yes` 才呼叫 Claude（付費，1 次），`--seed=2` 換清單順序                                                                                                                                                                                                                                                                                         |
| `npm run eval-place-sources`             | PLAN-008：比較東京、首爾、台北的 OpenStreetMap 與 Google 候選池；預設免費，`-- --source=both` 加 Google（付費）                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run osm-quality-gate`               | PLAN-009：用匯入本機的 OpenStreetMap 資料排出東京、首爾的完整行程；免費（Claude 用假回應，不呼叫 Google），需要的臨時資料庫見腳本開頭註解                                                                                                                                                                                                                                                                                                                                       |
| `npm run osm-compare`                    | PLAN-009：在 `http://127.0.0.1:3120` 並排 OpenStreetMap 版與 Google 版行程；預設 Google 是假資料（免費），`-- --google` 才呼叫真的 Google（付費，只留在記憶體，關掉就消失）                                                                                                                                                                                                                                                                                                     |
| `npm run osm-sight-scores`               | PLAN-009：請 Claude 替東京、首爾的知名景點評分，供 `osm-quality-gate -- --claude-scores` 使用；預設只預覽，`-- --yes` 才呼叫 Claude（付費，每城市 1 次）                                                                                                                                                                                                                                                                                                                        |
| `npm run osm-names -- <指令>`            | PLAN-009、010：`wikidata` 抓熱門度與中文名、`export` 匯出待翻清單、`check <檔案>` 檢查翻譯檔；PLAN-016：`batches <國家>`（`--city=曼谷` 只做一個城市）把熱門城市的知名地點分批匯出給 Claude Code session 寫中文名、`import <資料夾>` 檢查後併入 `.cache/osm/names/<國家>.csv`；免費                                                                                                                                                                                             |
| `npm run osm-import -- jp kr`            | PLAN-010：下載 Geofabrik 的國家檔（日本 `jp`、韓國 `kr`、泰國 `th`、越南 `vn`、新加坡 `sg`、馬來西亞 `my`、香港 `hk`、澳門 `mo`、台灣 `tw`、義大利 `it`、英國 `gb`、瑞士 `ch`；核對 md5，存 `.cache/osm/`），用 Docker 裡的 osmium-tool 篩選後匯入本機 `travel_osm`；`--local` 用已下載的檔案、不檢查新版；`-- stats` 印各類別筆數；免費，需要 Docker                                                                                                                           |
| `npm run osm-package -- <國家> <翻譯檔>` | PLAN-010：把一個國家的地點和譯名打包成 `.cache/osm/packages/<國家>-<資料日期>.json.br`（ADR-0021）；翻譯沒通過 `osm-names check` 就拒絕，`--draft` 略過並在檔名加 `-draft`；免費，不上傳                                                                                                                                                                                                                                                                                        |
| `npm run osm-describe -- <國家>`         | PLAN-010：替打包好的地點寫介紹（ADR-0026），存到 `.cache/osm/descriptions/`；預設只印要寫幾筆與估算（免費），`--sample=40 --yes` 送一次真的請求看品質與用量、`--submit --yes` 用 Message Batches 全部送出（付費）、`--collect` 收結果寫檔；`--near=緯度,經度,公里` 只處理某個範圍；`--export` 把待寫的地點分批匯出到 `eval-results/osm-descriptions/` 給 Claude Code session 寫、`--import=<資料夾>` 檢查後寫檔（都免費），`--export --rewrite --near=…` 連已有介紹的地點也匯出 |
| `npm run osm-score -- <國家>`            | PLAN-010：請 Claude 替清單裡的城市的景點評分並寫進打包好的地點檔（ADR-0031），結果存到 `.cache/osm/sight-scores/`；預設只印名單與估算（免費），`--show=<城市>` 印出那個城市的請求，`--yes` 才呼叫 Claude（付費，每城市 1 次，評過的不再呼叫）                                                                                                                                                                                                                                   |
| `npm run osm-access -- <國家>`           | PLAN-020：請 Claude 判斷評分城市附近的瀑布、湖泊等高風險地點一般旅客到不到得了、哪幾個月不開放，寫進打包好的地點檔（ADR-0065），結果與抽查名單存到 `.cache/osm/visitor-access/`；預設只印名單大小與估算（免費），`--show=<城市>` 印出那個城市的請求，`--draft` 用草稿檔，`--yes` 才呼叫 Claude（付費，每城市 1 次，問過的不再問）                                                                                                                                               |
| `npm run osm-part-of -- <國家>`          | #656：用 `osm-import` 匯出的範圍，把「在另一個景點裡面」寫進已打包的地點檔，不用重新打包；預設只列出結果，`--write` 才寫入，`--export-dir=<資料夾>` 指定 `<國家>.geojsonseq` 的位置；免費，不上傳。`osm-package` 與 `osm-score` 會自動做同一件事                                                                                                                                                                                                                                |
| `npm run osm-upload -- <國家>`           | PLAN-010：把打包好的地點檔與介紹檔上傳到 R2，最後才把 `current.json` 換成這一版（ADR-0029）；預設只列出要傳什麼與版本變化，`--yes` 才上傳；需要可寫的 R2 金鑰，在免費額度內                                                                                                                                                                                                                                                                                                     |
| `npm run osm-download -- [國家]`         | #497：把 R2 上目前上線的地點檔與介紹檔下載回 `.cache/osm/`，並用地點檔的分數重建景點分數快取（重新打包不用再請 Claude 評分）；不指定國家就下載 `current.json` 裡的全部；本機已有的檔案不覆蓋，`--force` 才覆蓋；唯讀的 R2 金鑰就夠，在免費額度內                                                                                                                                                                                                                                |
| `npm run osm-must-see`                   | #490：用本機的地點檔走正式的 OSM 生成路徑，排出東京、首爾各一份 5 天行程（PLAN-009 的設定），印每天的站與必去清單命中數；`-- --city=seoul` 只跑一個城市；免費（Claude 用假回應、不讀 R2、不呼叫 Google），需要的臨時資料庫見腳本開頭註解                                                                                                                                                                                                                                        |
| `npm run osm-lunches`                    | #597：用本機的地點檔排出 53 個評分城市共 477 份 OSM 行程，印午餐離前後景點的距離（換之前與之後的中位數）、附近找不到店的天、重複的店；`-- --city=東京都` 只跑一個城市；免費，條件與臨時資料庫同 `osm-must-see`                                                                                                                                                                                                                                                                  |
| `npm run rag-fetch-wikivoyage`           | PLAN-014：`-- <國家>` 抓英文 Wikivoyage 的國家與城市條目，切段存成 `.cache/rag/knowledge/` 的知識檔；`--from-cache` 用存好的頁面重建；免費                                                                                                                                                                                                                                                                                                                                      |
| `npm run rag-build -- <國家>`            | PLAN-014：把最新的知識檔算成向量索引（`.cache/rag/index/`）；預設 `hash`，`--embedder=local` 用本機模型（免費），`voyage` 要加 `--yes`（付費）                                                                                                                                                                                                                                                                                                                                  |
| `npm run rag-eval -- <題組>`             | PLAN-014：`knowledge` 或 `places`，用 `scripts/rag-eval/` 的題組比較檢索方案，結果存 `eval-results/`；預設只跑免費的 `bm25`、`hash`，用法見腳本開頭註解                                                                                                                                                                                                                                                                                                                         |
| `npm run rag-eval-queries`               | PLAN-014：請真的 Claude（聊天的分類器）替 `knowledge` 題組每題寫一句英文查詢，存回題組，之後 `rag-eval` 可以免費重跑；預設只列出題數，`-- --yes` 才呼叫（付費，每題一次）                                                                                                                                                                                                                                                                                                       |
| `npm run rag-upload -- <國家>`           | PLAN-014：把最新的知識檔與它的索引上傳到 R2，最後才換 `rag/current.json`；預設只列出要傳什麼，`--yes` 才上傳                                                                                                                                                                                                                                                                                                                                                                    |

`scripts/vercel-ignore-build.sh` 不是 npm 指令：Vercel 部署前執行它，只改文件時跳過建置（見 `docs/runbook.md`）。

評估用的付費腳本（`shadow-compare`、`validate-preference-intent`、`batch-test-rule-engine`、`eval-form-fidelity`、`eval-chat`、`eval-visitor-access`）會呼叫真實的 Claude 或 Google，用途寫在各自 `scripts/*.ts` 的開頭註解。

## 專案結構

```
src/
├── app/
│   ├── page.tsx            # 首頁表單（航班 + 偏好）
│   ├── itineraries/        # 已儲存的行程列表
│   ├── view/[id]/          # 行程頁（地圖 / 列表、編輯、垃圾桶）
│   ├── account/、privacy/  # 帳號管理、隱私權說明
│   └── api/
│       ├── v1/             # API 路由（薄薄一層，邏輯在 src/lib/）
│       ├── auth/           # Auth.js
│       └── cron/           # Vercel Cron 每日清理
├── lib/                    # 商業邏輯：生成、Places、快取、驗證、額度
│   ├── scheduler/          # 規則引擎（純函式）
│   └── auth/               # 使用者、訪客、擁有權
├── components/、hooks/     # 前端元件與 React hooks
├── data/                   # 產生出來的機場與國家資料（不手動編輯）
├── types/                  # 共用型別
├── auth.ts                 # Auth.js 設定
└── proxy.ts                # API 限流與 body 大小上限
prisma/                     # schema 與 migrations
scripts/                    # 一次性或批次腳本
tests/                      # 整合測試的 setup 與 mock
docs/                       # 專案文件
```

## 文件

從 [docs/index.md](docs/index.md) 開始：

- [架構](docs/architecture.md) — 系統總覽、生成流程、資料模型
- [功能總覽](docs/features/index.md) — 每個功能現在怎麼運作
- [決策紀錄（ADR）](docs/adr/README.md) — 為什麼選 A 不選 B
- [計畫](docs/plans/README.md) — 各階段功能的規格與任務拆解
- [詞彙表](docs/glossary.md) — 領域詞彙與程式碼識別字的對應
- [Runbook](docs/runbook.md) / [部署](docs/deploy.md) / [資料來源](docs/data-sources.md)

待辦與優先序在 GitHub Issues。

## 開發流程

這個專案和 Claude Code 協作開發：每個功能先寫計畫（`docs/plans/`）、拆成 issue，在獨立分支實作後開 PR，CI 通過才合併。協作規則寫在 [CLAUDE.md](CLAUDE.md) 與 [`.claude/rules/`](.claude/rules/)。
