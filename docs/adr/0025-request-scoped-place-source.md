# ADR-0025：地點來源由請求範圍決定，不一路當參數傳；OSM 請求裡 `googleFetch` 一律拒絕

日期：2026-12-19
狀態：Accepted

## 背景

[ADR-0022](0022-place-source-interface-for-removing-google.md) 決策 4 寫「來源由行程的 `placeSource` 決定，從請求一路傳到用介面的地方」。#475 已經讓搜尋函式都收一個 `PlaceSource`，但建立來源的地方有 16 處，分散在生成流程的各個步驟（`cityStayDays.ts`、`itineraryCityGen.ts`、`tripPlan.ts`、`fixedEventVenues.ts`、`carRental.ts`、`distanceMatrix.ts` 等），每處都自己用 `googlePlaceSourceFromEnv()` 建 Google 的來源。

全部改成當參數傳，要從 `generate-stream` 的入口一路改幾十個函式的簽章與測試，也容易跟其他人正在改的分支衝突。專案已經有同樣用途的做法：`requestMemo.ts` 與 `usageMeter.ts` 用 `AsyncLocalStorage` 記住「這個請求」的狀態。

## 決策

1. **請求範圍的來源**：`src/lib/requestSourceContext.ts` 用 `AsyncLocalStorage` 存這個請求的地點來源與交通時間來源。決定行程來源的地方（生成的入口、之後編輯 OSM 行程的路由）用 `runWithTripSources()` 包住要做的事。
2. **各處改讀目前的來源**：原本建 Google 來源的地方改用 `requestPlaceSource()`、`requestPlaceSourceAssumingKey()`、`requestTravelTimeSource()`（`src/lib/requestSources.ts`）。請求沒有設定來源時就是 Google，跟原本完全一樣，所以開關關閉時行為不變。
3. **`googleFetch.ts` 在 OSM 請求裡一律拒絕**：丟出 `GoogleRequestInOsmTripError` 並大聲記錄，請求不會送出、不會計費。漏改的地方會在測試裡被抓到，不會在正式環境默默花錢。
4. 這份修正 ADR-0022 決策 4 的「一路傳下去」；「一份行程只有一種來源、由 `Itinerary.placeSource` 與開關決定」不變。已經收 `PlaceSource` 參數的搜尋函式照舊。

## 考慮過的替代方案

- **一路當參數傳**（ADR-0022 原本的寫法）：依賴關係最清楚，但改動量大、衝突多。漏傳一處時預設會變成 Google，一樣需要第 3 點的防護才能發現。

## 後果

- 讀程式時看不出某個函式會用哪個來源，要知道它是在 `runWithTripSources` 裡被呼叫。`requestSources.ts` 的註解說明這點。
- 在 `runWithTripSources` 之外（例如 stream 結束後的背景工作）不會帶著 OSM 來源；這類工作要自己重新包。
- 編輯 OSM 行程的路由（#478）只要在入口依 `Itinerary.placeSource` 包一層，不用改下面的函式。

## 相關

PLAN-010、#477、[ADR-0022](0022-place-source-interface-for-removing-google.md)、[ADR-0024](0024-osm-place-id-marks-its-source.md)、`src/lib/requestSourceContext.ts`、`src/lib/requestSources.ts`、`src/lib/googleFetch.ts`、`src/app/api/v1/generate-stream/route.ts`
