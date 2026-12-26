---
paths:
  - "src/lib/**/*"
  - "src/app/api/**/*"
  - "scripts/**/*"
---

# Google API 成本防護

背景：2026-07 曾發生 Google API 費用暴增（`plan/google-api-cost-spike-2026-07.md`、`plan/places-api-cost-reduction.md`）。動到任何會查地點、路線、照片的程式碼前先讀這頁。

## 條款限制（ADR-0004，優先於下面的快取做法）

- Google Maps Platform 條款只允許儲存 place ID，以及最多 30 天的座標；名稱、地址、評分、類型、照片名稱、路線時間與距離都不能存。
- 寫入行程、候選紀錄、垃圾桶時，`src/lib/db.ts` 用 `src/lib/placeStorage.ts` 的白名單移除 Google 欄位，沒有開關。**新增自己的欄位要加進白名單**，否則會被丟掉；Google 的欄位一律不加。
- 座標附 `coordsFetchedAt`：寫入時沒有時間的座標會蓋上現在的時間，所以**不可以**把舊座標去掉時間再寫回去。`src/lib/coordsPurge.ts` 刪除超過 30 天的座標（ADR-0006）。
- **不新增任何儲存 Google 內容的快取或欄位**；要省錢就合併同一請求內的重複查詢（`src/lib/requestMemo.ts`）、改用較低的計費等級，或只在需要時才查。

## LLM 的輸入（ADR-0008）

- **Google 回傳的任何欄位（名稱、地址、評分、類型、評論、路線時間）都不放進 LLM 的輸入**，包括當成排除清單或候選清單。要排除重複，在 LLM 回應後用 place ID 或名稱在程式裡過濾。
- Google 地點的文案用模板（`src/lib/skeletonCopy.ts`），三餐與住宿用規則挑（`src/lib/mealLodgingPicks.ts`），不交給 LLM 寫或選。
- 使用者自己輸入的文字、我們自己的資料（城市、偏好、時段）可以放。
- 新增會接觸 Google 地點的 LLM 呼叫點時，在 `src/lib/llmInputGuard.test.ts` 加一個案例（假名稱用 `tests/contracts/googleContent.ts` 的 `googleName`）。

## 出處標示

- 沒有搭配 Google 地圖、卻顯示 Google 地點內容（名稱、地址）的畫面，要放 `src/components/PlaceAttribution.tsx`：Google 行程顯示 `GoogleMapsAttribution.tsx`（官方 Google Maps 標誌，放在內容上方或下方、同一個容器裡），OpenStreetMap 行程顯示「© OpenStreetMap contributors」（#479）。來源由頁面用 `PlaceSourceProvider`（`src/components/PlaceSourceContext.tsx`）依 `Itinerary.placeSource` 設定，沒設定時是 Google。目前放在行程列表（含列印）、生成預覽、三種候選清單、整天編輯、垃圾桶、聊天。**新增這類畫面時要一起加**。
- OSM 行程不載入任何 Google 元件：`PlaceDetailsButton` 不顯示，改成點地點名稱開 Google 地圖（`PlaceTitleLink.tsx`）、地圖模式用 `OsmTripMap`（MapLibre 加 OpenFreeMap，ADR-0049），不可把 OSM 地點放上 `ItineraryMap`，也不可把 Google 地點放上 `OsmTripMap`、「在 Google 地圖開啟」用 `buildItemMapsUrl` 以原文名稱加座標搜尋（不需要 place ID、不呼叫 API）。
- 地圖本身有 Google 的標示，`ItineraryMap` 裡不用另外加；`OsmItineraryMap` 的出處由 MapLibre 依樣式顯示，不可關掉 `attributionControl`。
- 標誌檔在 `public/attribution/`，來自官方 Google_Maps_Attribution_Assets.zip，不可修改。
- 照片：縮圖可以不標作者，因為點縮圖會打開 `src/components/PlaceDetailsDialog.tsx`（Places UI Kit 的 Place Details 元件），裡面內建 Google Maps 標示、照片作者與原始頁面連結。**新增顯示照片的地方要用 `PlacePhotoThumb`**，不要自己畫照片。存好的行程沒有照片名稱，列表上的每個 Google 地點改用 `PlaceDetailsButton`（「照片與詳情」）打開同一個視窗。
- Places UI Kit 每建立一個元件計費一次（Essentials）。2026-10-23 用 `/dev/place-details` 實測：開著時重新渲染不會多計費，只有打開才算。mock 模式的假地點不載入元件。

## 單一出口

- 所有計費的 Google HTTP 呼叫（Text Search、Nearby Search、Routes）都經過 `src/lib/googleFetch.ts`，`MOCK_PLACES` 才能在一個地方把它們換成假資料（`src/lib/mockPlaces.ts`）。照片路由也走 `googleFetch`，key 放在 header；mock 模式在路由裡先回假圖。
- **新增任何 Google API 呼叫點都要走 `googleFetch.ts`**，否則 mock 模式下照樣計費。
- **要查地點時用 `requestPlaceSource()`（`src/lib/requestSources.ts`）取得來源**，不要自己用 `googlePlaceSourceFromEnv()` 建 Google 的：OpenStreetMap 行程的請求裡，目前的來源是 OSM，`googleFetch.ts` 會拒絕任何 Google 請求（ADR-0025）。
- `scripts/*` 還是直接用 `fetch` 呼叫 Google，繞過了這個出口；跑它們一律依 R1 先問。

## 資料進入的路徑

地點與交通時間都經過來源介面（`src/lib/placeSource.ts` 的 `PlaceSource`、`TravelTimeSource`，ADR-0022）：Google 的請求、欄位遮罩與計費等級只在 `src/lib/googlePlaceSource.ts`、`src/lib/googleTravelTimeSource.ts`。呼叫端傳的是 `placeSource`，不是 API key；讀 `GOOGLE_PLACES_API_KEY` 的地方用 `googlePlaceSourceFromEnv()` 建立。地點種類沿用 Google 風格的名稱，當成自己的分類表（ADR-0023）。

- `placesTextSearch.ts`：
  - **`resolvePlace`**：只是要「找到地點」時用這個（補資料、城市中心）。Text Search 只取 `places.id`（Essentials IDs Only，免費），再用 Place Details 取 `location,types,formattedAddress`（Essentials）。已知 place ID、只缺座標時直接用 `fetchPlaceEssentials`。
  - **`searchPlaceText`**：要把名稱顯示給使用者時才用（「加景點」的搜尋框），Pro 等級。
  - 欄位計費等級以官方表為準：developers.google.com/maps/documentation/places/web-service/data-fields。兩者都會合併同時間相同的請求。
- `fetchCityRestaurants.ts`：Nearby Search 與 Text Search，批次取候選，給候選池、`stop-suggestions` 用；同一請求內共用與島嶼過濾在這裡，實際的查詢是 `placeSource.nearby`／`searchText`。`detail`（`basic`／`price`／`kids`／`pets`）決定讀哪些欄位，Google 實作換成計費等級。
- `placeDisplay.ts`：經 `placeSource.display`（Google 是 Place Details），依 place ID 取回名稱、地址與座標（Pro 等級；座標是 Essentials 欄位，不多付錢），給「只存 place ID」的資料補回顯示用的欄位，並補回被清掉的座標；只合併同一次呼叫內的重複，不跨請求保存（ADR-0004、ADR-0006）。
- `placeCache.ts`：`Place`/`PlaceQuery` 快取的唯一入口。只存 place ID（`PlaceQuery`，永久）與座標（附 `coordsFetchedAt`，超過 `COORDS_MAX_AGE_MS` 視為沒有）。**查詢字串（快取的 key）必須是我們自己的文字**（LLM 寫的名稱、使用者輸入），不可用 Google 回傳的名稱當 key。

## 同一請求內共用與「記住沒找到」

- 候選池、城市提示、最近車站、路線（Routes）的結果不能跨請求保存（ADR-0004），只在同一個請求內共用：`runMetered`（`src/lib/usageMeter.ts`）設定請求邊界，`memoizeSuccessInRequest`（`src/lib/requestMemo.ts`）讓重複的查詢只付一次。請求結束就丟掉，所以同城市再生成一次會再付費。
- `*Cache` 資料表只留給 AI 結果與我們自己的資料，**不新增存 Google 內容的快取表**。
- **失敗的查詢不記**，只有「確定找不到」才記，這樣暫時性錯誤下次會重試，不會被釘死。查詢函式失敗時回傳 `undefined`，確定沒有結果時回傳 `[]` 或 `null`。
- 會寫進資料庫的「記住沒找到」只能用我們自己的文字當 key。現有做法：
  - 補資料路由把失敗記在項目上的 `enrichFailure`（以查詢字串為 key，一段時間後才重試，見 `src/lib/enrichFailure.ts`）。
  - `getCityCenter` 把確定沒找到的城市記在 `CityCenterMissCache`。

## 比對錯誤的防護

- `SUSPICIOUS_DISTANCE_KM`（`src/lib/geo.ts`）：地點離預期城市超過這個距離就標記為可疑（`suspicious`），通常是 Google 比對到另一個城市或國家的同名地點，不直接信任。
