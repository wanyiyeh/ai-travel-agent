# 架構

## 總覽

Next.js 16 App Router 單體應用，資料存在 PostgreSQL（Prisma；本機 Docker、正式 Neon），行程內容由 Claude（Anthropic）與規則引擎共同產生，真實地點來自 Google Places / Routes。`src/app/api/v1/**` 的路由很薄，邏輯幾乎都在 `src/lib/`。

```mermaid
flowchart LR
  U[瀏覽器] -->|"src/proxy.ts：限流、body 上限"| API[src/app/api/v1]
  API --> AUTH[Auth.js / 訪客 cookie<br/>額度、Turnstile]
  API --> LIB[src/lib 商業邏輯]
  LIB --> SCH[src/lib/scheduler<br/>規則引擎]
  LIB --> LLM[llm.ts] --> CL[Claude API]
  LIB --> GF[googleFetch.ts] --> G[Google Places / Routes]
  LIB --> DB[(PostgreSQL<br/>Itinerary + 快取表)]
  U -->|OSM 行程的地圖| OFM[OpenFreeMap 圖磚]
  U -->|Google 行程的地圖、地點詳情| GM[Google Maps JS]
```

## 使用者與存取

- 只有 Google 登入（`src/auth.ts`，JWT session）。未登入的訪客也能生成，由簽章 cookie 識別、行程會過期；登入時認領訪客行程（`src/lib/auth/guest.ts`）。
- 行程讀寫都檢查擁有權（`src/lib/auth/ownership.ts`）。
- 登入的使用者可以在 `/account` 自行刪除帳號與所有資料（`src/lib/auth/deleteAccount.ts`，見[功能頁](features/account-deletion.md)）。
- `/privacy` 隱私權說明，全站頁尾連結（`src/components/SiteFooter.tsx`）。頁面上的保存天數直接讀執行它的常數（`GUEST_TTL_MS`、`USAGE_RETENTION_MS`、`RATE_LIMIT_WINDOW_RETENTION_MS`、`DEVICE_COOKIE_MAX_AGE_S`、`SESSION_MAX_AGE_S`），改常數就會跟著變；收集的資料或第三方服務有變動時要一起改這頁。資料來源的出處也標在這頁（`#data-sources`，見 [data-sources.md](data-sources.md)）。
- 花錢的操作受三層保護：`src/proxy.ts` 依 IP 與成本等級限流；`src/lib/quota.ts` 依使用者、IP、裝置計算額度，紀錄在 `UsageEvent`（聊天助理另有每日則數與離題上限，只給登入的使用者，見 `QUOTAS.chat`）；生成前要通過 Cloudflare Turnstile。管理者（`ADMIN_EMAILS`）不受額度限制。另有全站每日呼叫上限（`src/lib/dailyBudget.ts`）與每個 IP 同時只能一個生成的鎖。限流、每日上限與生成鎖存在 Postgres，多個伺服器實例共用（`src/lib/sharedState.ts`，#209）；單元測試用記憶體版本（`SHARED_STATE=memory`）。

## 行程生成主流程

`POST /api/v1/generate-stream` 以 SSE 串流回傳進度。

```mermaid
flowchart TD
  A[表單：航班、日期、偏好] --> B["parsePreferenceIntent()<br/>自由文字 → PreferenceIntent"]
  B --> C["planTrip()<br/>LLM 決定城市順序與天數"]
  C --> D[逐城市產生每天內容]
  D --> D1[候選池：fetchNearbyPlaceCandidates 等<br/>Nearby Search，同一請求內共用]
  D1 --> D2["規則引擎：partitionCandidatesByDay<br/>→ selectAndOrderStops → assignTimeSlots"]
  D2 --> D3[規則挑三餐、住宿<br/>文案用模板]
  D3 --> E["assembleItineraryDays()<br/>組成完整 days，含移動日、回程日"]
  E --> F["validateItinerary() / validateGeography()"]
  F -->|通過| G[(存入 Itinerary)]
  F -->|"有想去的地方或選留白，失敗"| I[回報錯誤，不存行程]
  F -->|規則引擎路徑失敗| H["舊流程：一次串流整份行程<br/>prompt 來自 itineraryGen.ts"]
  H --> G
```

- 新路徑由 `src/lib/assembleItineraryDays.ts` 串起來，逐城市的生成在 `src/lib/itineraryCityGen.ts`（`generateDayStops`、`generateTransitDayStops`、`generateMealsAndAccommodation` 等）。
- 規則引擎（`src/lib/scheduler/`）全是純函式：決定每天放哪些景點、順序、時段；三餐與住宿由 `src/lib/mealLodgingPicks.ts` 依規則從候選池挑選；地點文案是模板（`src/lib/skeletonCopy.ts`）。LLM 只負責偏好解析、城市順序與天數、移動日的交通，以及季節亮點、經典一日遊、影劇取景這類自己提出名稱的建議；它的輸入不放任何 Google 內容（ADR-0008）。
- 舊流程寫在 `generate-stream/route.ts` 裡，prompt 由 `src/lib/itineraryGen.ts` 組成（步調、預算、命名規則等），加上模型沒照規則時的事後修補。模型自己提出地點名稱，之後由 `enrich-all-stops` 查 Google。它仍是新路徑失敗時的 fallback，不是死程式碼。例外：OSM 行程有想去的地方或選留白時，失敗（包括地點檔讀不到）只回報錯誤，不改用 Google 或舊流程（[ADR-0056](adr/0056-wanted-places-before-filling.md)）。
- 想去的地方（`preferences.wantedPlaces`，只有 OSM 行程）在 `planTrip()` 之後由 `src/lib/wantedPlaces.ts` 比對名稱，`src/lib/cityStayDays.ts` 先把它們分到各天，再補景點；存檔前對照最後的行程，沒排進去的連同原因存進 `config.unplacedWanted`。
- 留白（`preferences.leaveGaps`，只有 OSM 行程）：觀光日、移動日、返程日只有旅客想去的地方、固定行程與交通，三餐留空；住宿照排。`src/lib/assembleItineraryDays.ts` 透過 `StayContext.leaveGaps` 傳給各天的生成。

## 其他生成入口

- `POST /api/v1/itinerary/[id]/restructure`：聊天助理重新規劃提案卡的套用端點（`src/components/chat/ChatPanel.tsx`）。前端送出最終的城市順序（新／既有、天數、保留哪些天、鎖定的必去景點），後端用 `src/lib/restructureItinerary.ts` 重建整個 `days`（不寫入，聊天的修改計畫也用它），再在一個 transaction 內覆寫，這點跟其他逐步修改的路由不同。移動日和回程日一律保留；既有城市的下一站改變時，它的出發移動日視為過期並重新產生。被丟棄的天寫進 `DeletedDay`。
- 聊天助理（[功能頁](features/itinerary-chat.md)）：`GET`／`POST /api/v1/itinerary/[id]/chat`，邏輯在 `src/lib/chat/conversation.ts`（額度、存對話）；提案卡的確認、取消、回報挑選走 `POST /api/v1/itinerary/[id]/chat/proposals/[proposalId]`（`src/lib/chat/proposals.ts`，規則在 `proposalRules.ts`）：一步完成的修改直接套用，要挑選的打開既有的候選清單；改城市由 `src/lib/chat/restructureProposal.ts` 換成重新規劃的輸入（城市分組與保留哪幾天沿用精靈的 `src/lib/restructureCities.ts`），放在修改計畫裡，確認時在伺服器用 `restructureItinerary` 重建、與其他步驟一次寫入（[ADR-0014](adr/0014-restructure-via-chat.md)、[ADR-0016](adr/0016-chat-change-plan.md)）。`src/lib/chat/assistant.ts` 先分類訊息：行程相關的訊息只再呼叫一次助理（總覽、航班與唯讀工具），回覆可以帶資訊卡與零或一份修改計畫；離題與旅遊知識回固定文字（[ADR-0016](adr/0016-chat-change-plan.md)）。LLM 只看到 `src/lib/chat/context.ts` 組的行程摘要；旅客打的地點名稱先換成「第N天第K站」。公開範例的對話用 `authorizeItineraryRead` 唯讀給其他人看（示範對話），送訊息與確認提案仍只限擁有者。
- 單日編輯：`stops/[stopId]/regenerate`、`days/[dayId]/stop-suggestions`、三餐與住宿的 `regenerate`／`select`。每一批顯示給使用者的候選都寫進 `*CandidateLog`。

## OpenStreetMap 地點檔（PLAN-010、ADR-0040）

日本、韓國、泰國、越南、新加坡、馬來西亞的地點依國家打包成一個檔放 R2，伺服器載入後在記憶體篩選（[ADR-0021](adr/0021-osm-places-as-country-files-on-r2.md)）。生成時 `src/lib/osm/osmTripSources.ts` 決定這份行程用不用 OSM（所有人看 `OSM_PUBLIC_COUNTRIES`，管理者另加 `OSM_PLACE_COUNTRIES`，[ADR-0040](adr/0040-osm-for-everyone-by-env-country-list.md)），載入地點檔（`placeFileStore.ts`，目前讀本機資料夾）後用 `runWithTripSources` 把這個請求的地點來源換成 `osmPlaceSource.ts`、交通時間換成估算（`src/lib/estimateTravelTimeSource.ts`）；各處用 `requestPlaceSource()` 取得目前的來源，`googleFetch.ts` 在 OSM 請求裡一律拒絕（[ADR-0025](adr/0025-request-scoped-place-source.md)）。讀不到地點檔就整份用 Google。編輯已存的 OSM 行程時（換餐廳、換住宿、景點建議、加景點、重算交通、重新規劃、聊天與它的提案），路由入口用 `src/lib/osm/itinerarySources.ts` 依 `Itinerary.placeSource` 載入地點檔並以 `enterTripSources` 設定這個請求的來源，跟開關無關；讀不到地點檔回 503，不退回 Google。OSM 行程只能加入它地點檔裡有的城市（`citiesOutsideOsmTrip`）。打包在本機做：`npm run osm-import` 匯入工作資料庫 `travel_osm` → `osm-names` 抓 Wikidata、匯出待翻清單 → 使用者自己的翻譯程式 → `osm-names check` → `osm-package` 產生檔案。格式與驗證在 `src/lib/osm/placeFile.ts`，匯入的轉換在 `src/lib/osm/importFeatures.ts`。

聊天的旅遊知識（PLAN-014）也打包成檔案：`npm run rag-fetch-wikivoyage` 把英文 Wikivoyage 的日本、韓國、泰國、新加坡、馬來西亞、越南、香港、澳門條目切段成知識檔（[ADR-0044](adr/0044-wikivoyage-as-chat-travel-knowledge-source.md)），`rag-build` 用本機的多語模型算成向量索引，`rag-upload` 放上 R2 的 `rag/`（[ADR-0045](adr/0045-local-multilingual-embedding-and-vector-files.md)）。伺服器用 `src/lib/rag/knowledgeStore.ts` 載入、`retrieve.ts` 在記憶體找最接近的段落；聊天經由 `src/lib/chat/knowledge.ts` 使用（[行程聊天助理](features/itinerary-chat.md)）。地點沒有向量索引：聊天依描述找地點時，`src/lib/chat/requestedPlaces.ts` 直接從地點檔挑（[ADR-0048](adr/0048-claude-picks-nearby-places-for-chat-requests.md)）。

行程頁的地圖依 `Itinerary.placeSource` 分成兩個元件，不混用：Google 行程是 `src/components/ItineraryMap.tsx`，OSM 行程是 `src/components/OsmTripMap.tsx`（MapLibre 加 OpenFreeMap，[ADR-0050](adr/0050-maplibre-openfreemap-for-osm-trip-maps.md)）。兩者共用 `src/lib/mapMarkers.ts` 整理標記與當天順序。

## 資料模型

- `Itinerary.days`、`Itinerary.config` 是 JSON 字串；`src/lib/db.ts` 的 extension 自動 parse/stringify（`scripts/` 不經過它）。`days` 的形狀見 `src/types/itinerary.ts` 的 `Day`。
- `User`（`isGuest`、`disabledAt`）、`UsageEvent`（額度計算）。
- `RateLimitWindow`、`DailyCallCount`、`GenerationLock`：限流、每日呼叫上限、生成鎖。
- 每日清理：Vercel Cron（`vercel.json`）每天呼叫 `src/app/api/cron/daily/route.ts`，刪除過期訪客、舊使用紀錄、限流舊資料與超過 30 天的座標（`src/lib/housekeeping.ts`），以 `CRON_SECRET` 保護。
- `Place`/`PlaceQuery`：查詢字串到地點的快取，唯一入口 `src/lib/placeCache.ts`。
- 行程、候選紀錄、垃圾桶裡的地點座標都附 `coordsFetchedAt`，超過 30 天由 `src/lib/coordsPurge.ts` 刪除，顯示時重新取得（ADR-0006）。
- `Itinerary.placeSource`：行程的地點來源（`google` 或 `osm`），編輯時向同一個來源查詢。OSM 地點的 `placeId` 帶 `osm:` 前綴，保留名稱與座標，不被刪座標（[ADR-0024](adr/0024-osm-place-id-marks-its-source.md)）。
- 機場與國家資料不在資料庫：`src/data/*.generated.json` 由 `npm run build-airports` 從開放資料產生並提交進 git，`src/lib/airportIndex.ts`（只在伺服器端）合併人工清單 `src/lib/airports.ts` 後查詢；首頁選單由靜態路由 `/api/v1/airports` 在打開時載入（ADR-0011，見[功能頁](features/airports.md)）。
- `DeletedStop`/`DeletedDay`：垃圾桶與復原。
- `ChatMessage`/`ChatProposal`：行程聊天助理的對話與提案卡（[PLAN-004](plans/PLAN-004-itinerary-chat.md)、[ADR-0013](adr/0013-chat-server-side-authorization.md)），隨行程連帶刪除；只存使用者的文字、回覆文字與我們自己的參照，不存 Google 內容。
- `*CandidateLog`：每批候選的完整紀錄，供除錯。
- `*Cache`：AI 結果與我們自己的資料（季節亮點、經典一日遊、城市中心沒找到等）的快取，同城市重複生成時不再付費。只記確定的「找不到」，失敗不記（見 `.claude/rules/google-places.md`）。完整欄位以 `prisma/schema.prisma` 為準。
- Google 的候選池、路線、最近車站依條款不能保存（ADR-0004），只在同一請求內共用（`src/lib/requestMemo.ts`），資料庫裡沒有它們的表。`Place` 只有 place ID 與附取得時間的座標。

## 設計原則

- 每個計費的 Google 呼叫都經過 `src/lib/googleFetch.ts`，`MOCK_PLACES` 才能一次換掉。
- 規則與門檻寫成具名常數，放在使用它的模組；文件只引用名稱與路徑。
- 地點比對不直接信任 Google：離城市太遠就標記可疑（`SUSPICIOUS_DISTANCE_KM`，`src/lib/geo.ts`）。
- 驗證分兩層：`validateItinerary.ts` 只看結構、不呼叫外部；`validateGeography.ts` 看座標距離。
