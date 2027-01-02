# ADR-0040：開放 OSM 行程給所有使用者，範圍由環境變數 `OSM_PUBLIC_COUNTRIES` 的國家清單決定

日期：2026-12-25
狀態：Accepted（「否則整份用 Google」部分被 [ADR-0088](0088-no-trips-to-countries-without-osm.md) 取代）

## 背景

PLAN-010 讓日韓行程可以完全不用 Google 產生，但只開給 `ADMIN_EMAILS` 的帳號試用（`src/lib/osm/osmTripSources.ts` 的 `osmCountriesFor`）。一般使用者與訪客的日韓行程仍用 Google，每次生成都要付費，每日 Google 上限只夠幾次生成（#213、#255）。

試用了一段時間之後，使用者決定日韓開放給所有人，包括訪客（#529）。條件是：

- 沒有地圖可以接受（OSM 行程的地圖模式顯示「這份行程暫時沒有地圖」）。
- 首爾的明洞（#515）與東大門設計廣場（#513）要先修好，Production 也要先手動測過，才真的開放。程式可以先合併，但合併時不能改變一般使用者的行為。
- 開放後出問題時，要能很快關掉。

## 決策

新增環境變數 `OSM_PUBLIC_COUNTRIES`（例如 `JP,KR`），列在裡面的國家所有人都用 OSM：

- 一般帳號與訪客：只看 `OSM_PUBLIC_COUNTRIES`。
- 管理員：看 `OSM_PUBLIC_COUNTRIES` 加上 `OSM_PLACE_COUNTRIES`。`OSM_PLACE_COUNTRIES` 留給管理員先試新的國家（新國家仍要先過品質關卡，[ADR-0020](0020-osm-by-country-after-quality-gate.md)）。
- 判斷規則不變：抵達與回程的每個城市都在清單裡才用 OSM，否則整份用 Google；讀不到地點檔也照舊整份退回 Google。
- `OSM_PUBLIC_COUNTRIES` 沒設時行為跟現在完全相同。要關掉就把它清空，在 Vercel 重新部署（改環境變數要重新部署才生效）；已經產生的 OSM 行程依 `Itinerary.placeSource` 載入地點檔，不受影響。

## 考慮過的替代方案

- **拿掉 `isAdmin` 判斷，直接沿用 `OSM_PLACE_COUNTRIES`**：程式最少，但管理員就不能先在 Production 試新國家，試新國家等於直接開放給所有人。
- **寫死在程式裡（例如常數 `PUBLIC_OSM_COUNTRIES`）**：開關跟著程式走，出問題要改程式、開 PR、等 CI 才能關，比改環境變數慢。
- **依比例或依帳號逐步開放**：要記錄誰被分到哪一組，訪客沒有穩定的身分；目前使用量小，看不出比例開放的好處。

## 後果

- 開放範圍有兩個清單，部署文件與 runbook 要寫清楚各自給誰用、怎麼關。
- 開放後，一般使用者的日韓新行程不呼叫 Google，聊天、編輯與重新規劃用地點檔（OSM 行程原本的行為，見功能頁）。
- 真正開放的時間由使用者在 Vercel 設定決定，不在程式合併時。

## 相關

功能頁：[osm-trips.md](../features/osm-trips.md) ／ PLAN-010 ／ #529、#513、#515 ／ `src/lib/osm/osmTripSources.ts`、`src/app/api/v1/generate-stream/route.ts`
