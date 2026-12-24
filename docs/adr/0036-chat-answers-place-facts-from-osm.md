# ADR-0036：OSM 行程的聊天助理用地點檔的資料回答地點事實，不接 Google 地圖工具

日期：2026-12-24
狀態：Proposed

## 背景

聊天助理看不到任何地點資料（[ADR-0008](0008-no-google-content-in-llm-input.md)）。旅客問營業時間、門票、是什麼店時，提示詞要它別猜，改請旅客點「照片與詳情」（`src/lib/chat/assistant.ts` 的 `REPLY_SYSTEM`）。原本的計畫是 v1.5 接 Google 的 Maps 工具（#363）：要讀條款、回覆不能保存、每 1,000 次約 US$7。

日韓行程已經改用 OSM（[ADR-0020](0020-osm-by-country-after-quality-gate.md)、PLAN-010），長期方向是逐國移除 Google。OSM 行程沒有「照片與詳情」。已存的景點、三餐、住宿本身就帶著地點檔的欄位：原文名稱、營業時間、網站、料理種類（`src/lib/placeStorage.ts` 的 `OSM_FIELDS`），以及打包時寫好的介紹（`description`，[ADR-0026](0026-llm-place-descriptions-for-osm-trips.md)）。ODbL 允許把這些資料交給 LLM 並保存，只需要標示出處。

限制：

- **資料很少**：沒有地址、電話、評價、門票價格。不到一半的餐廳有料理種類，營業時間不是每家都有，也不知道國定假日（#510）。
- **營業時間的格式**：OSM 的 `opening_hours` 是一套語法，模型自己解讀容易算錯星期。我們已經有自己的解析器（`src/lib/osm/openingHours.ts`，[ADR-0033](0033-osm-opening-hours-own-subset-parser.md)）。
- **R7**：地點檔的文字來自第三方，送給模型前要用 `wrapUntrusted` 包住。

## 決策

1. **OSM 行程多一個唯讀工具，查單一地點**：`get_place` 用「第 N 天第 K 站」，或第 N 天的某一餐、住宿，查那個項目已存的 OSM 欄位與介紹，跟 `get_day` 一樣只讀記憶體裡的行程，不讀地點檔、不連外。Google 行程不給這個工具，行為不變。
2. **營業時間由程式算**：工具回傳可讀的營業時間（`openingHoursLines`），也回傳程式算好的「那一天（行程日期）有沒有開」（`isClosedOn`）。解析不了時，只附原文，並註明「看不懂，以現場為準」。模型不自己推算星期。
3. **沒有的資料就說沒有**：工具只回傳有值的欄位。提示詞要模型對沒有的項目（地址、價格、評價、電話）回「地點資料沒有這項」，不猜，也不請旅客點不存在的按鈕。營業時間一律附「國定假日可能不同」。
4. **稱呼方式不變**：行程裡的地點仍用「第 N 天第 K 站」稱呼，畫面會補上名稱。工具回傳的內容不帶名稱，避免名稱比對（`replaceShownNames`）以外又多一條讓名稱進出提示詞的路。
5. **不給網站網址**：工具不回傳 `website`，模型的回覆就不會出現網址；畫面上原本就有外部連結。
6. **Google 的 Maps 工具不做**：#363 關閉並標 `wontfix`，理由是改用 OSM，Google 行程維持現狀，等那些國家換成 OSM。（待使用者決定，見 PLAN-012）

## 考慮過的替代方案

- **接 Google 的 Maps 工具（#363）**：資料最完整，但每次查詢要付費、回覆不能保存、條款要另外確認，跟移除 Google 的方向相反。
- **每次查詢重新讀地點檔**：可能讀到比行程存檔時更新的營業時間，但會多一次讀檔的時間，還可能跟畫面上顯示的不一樣。存檔時的欄位就是畫面顯示的內容，兩者一致比較重要。
- **把所有地點的資料放進行程總覽**：不用多一輪工具，但每則訊息都會送出整趟行程的營業時間與介紹，token 增加好幾倍，而且大部分問題用不到。
- **讓模型自己讀 `opening_hours` 原文**：做法最簡單，但星期、跨午夜、`PH off` 這些規則很容易算錯，而我們已經有測過的解析器。

## 後果

- 問地點事實的訊息會多一輪工具，也就是多呼叫一次 Claude，計入每日上限與用量（[ADR-0016](0016-chat-change-plan.md)）。
- 聊天的系統提示依行程來源有兩個版本，測試要兩種都涵蓋。
- 回答的品質受限於地點檔：沒有營業時間的店，助理只能說不知道。
- 之後每換一個國家，那個國家的行程自動有這項功能，不用另外做。

## 相關

- 計畫：[PLAN-012](../plans/PLAN-012-chat-osm-place-facts.md)
- 功能頁：[行程聊天助理](../features/itinerary-chat.md)、[OSM 行程](../features/osm-trips.md)
- issue：#363、#510
- 程式碼：`src/lib/chat/tools.ts`、`src/lib/chat/assistant.ts`、`src/lib/osm/placeDetails.ts`、`src/lib/osm/openingHours.ts`
