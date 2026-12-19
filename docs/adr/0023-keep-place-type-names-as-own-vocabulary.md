# ADR-0023：地點種類沿用現有的分類名稱，當成自己的分類表；介面只拿掉真正綁著 Google 的部分

日期：2026-12-19
狀態：Accepted

## 背景

[ADR-0022](0022-place-source-interface-for-removing-google.md) 決定地點來源介面用自己的詞彙，「不出現 Google 的類型名稱」。

動工前盤點：分辨地點種類的名稱（`restaurant`、`fast_food_restaurant`、`tourist_attraction` 等）照 Google Places 的分類命名，至少 17 個檔案用到。規則引擎靠它們決定停留時間、時段與分類（`src/lib/scheduler/mapPlaceTypeToCategory.ts`），三餐、住宿、酒吧、咖啡的搜尋清單也用它們（例如 `CAFE_MEAL_TYPES`、`getLodgingTypes`）。

全部改名要動上百處，包括規則引擎的判斷，很難保證「開關關閉時行為完全不變」。這些名稱本身只是文字標籤，刪掉 Google 的程式後照樣能用。

## 決策

1. **地點種類沿用現有的名稱**，當成我們自己的分類表；只是剛好跟 Google Places 的類型同名。新增的種類照同樣的命名方式（小寫加底線）。
2. **介面拿掉真正綁著 Google 的部分**：
   - API key：只留在 Google 實作裡
   - 計費等級（欄位遮罩）：介面改說「需要哪些資料」（例如價位、是否適合兒童、是否可帶寵物），Google 實作自己換成欄位等級
   - Google 的回應格式：介面只回傳我們的地點型別
3. **OSM 實作把 OSM 的標籤對應到同一套名稱**，對照表從 `src/lib/experimental/osmGoogleFetch.ts` 搬到 `src/lib/osm/`。
4. 這份修正 ADR-0022 決策 1 的「不出現 Google 的類型名稱」；ADR-0022 的其他決定不變。

## 考慮過的替代方案

- **全部換成自己取的名稱**（ADR-0022 原本的寫法）：名稱看起來跟 Google 無關，但要改上百處、包括規則引擎，容易改壞現有行程的排法，沒有實質功能上的好處。

## 後果

- 讀程式的人會看到 Google 風格的名稱；在介面的註解說明這是刻意的。
- OSM 沒有對應的種類（例如 Google 特有的細分類）就不填，規則引擎照現在處理未知種類的方式退回預設值。
- 移除 Google 時不用改這些名稱。

## 相關

[ADR-0022](0022-place-source-interface-for-removing-google.md)、#475、`src/lib/fetchCityRestaurants.ts`、`src/lib/scheduler/mapPlaceTypeToCategory.ts`、`src/lib/experimental/osmGoogleFetch.ts`
