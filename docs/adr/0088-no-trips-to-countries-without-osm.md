# ADR-0088：還沒有 OSM 的國家不能產生新行程，不再退回 Google

日期：2027-01-02
狀態：Accepted

## 背景

[ADR-0040](0040-osm-for-everyone-by-env-country-list.md) 規定，抵達或回程的城市不在開啟的國家時，整份行程用 Google 產生。任何人選一個還沒做 OSM 的國家，就會產生 Google 費用，只有每日次數上限擋著。Google 行程本來就是過渡做法，會隨國家逐一換成 OSM 而移除。使用者 2027-01-02 決定先不讓這些國家送出行程。

## 決策

1. `OSM_PUBLIC_COUNTRIES` 有設時，抵達與回程的城市都要在這個使用者開啟的國家，否則不能產生。管理者一樣，只是多了 `OSM_PLACE_COUNTRIES`。
2. 表單選完城市就說明哪個國家還沒開放、目前可以選哪些，並停用送出。伺服器用同一個判斷再擋一次，在扣額度與呼叫付費 API 之前回 403。
3. `OSM_PUBLIC_COUNTRIES` 沒設時照舊用 Google：本機的 `dev:free` 與 preview 沒有地點檔，靠 Google 的假資料運作。
4. 已存的 Google 行程照常查看與編輯。

這取代 ADR-0040「否則整份用 Google」的部分，其餘不變。

## 考慮過的替代方案

- **只在表單擋**：直接呼叫 API 仍會產生費用。
- **調低每日 Google 上限**：用完後，已存的 Google 行程也不能編輯，而且使用者要等到產生失敗才知道。
- **另外加一個開關**：多一個要記得設定的變數；「有沒有開放任何國家」已經能分出正式站與假資料環境。

## 後果

- 還沒開放的國家暫時不能產生行程，包括台灣國內行程，直到台灣加進 `OSM_PUBLIC_COUNTRIES`。
- 清空 `OSM_PUBLIC_COUNTRIES` 會讓所有國家回到 Google 並計費。
- 仍會用到 Google 的情況：開啟的國家讀不到地點檔、台灣開放後帶寵物的國內行程、編輯已存的 Google 行程。

## 相關

功能頁：[osm-trips.md](../features/osm-trips.md) ／ `src/lib/osm/osmTripSources.ts` 的 `countryNotOpenMessage`
