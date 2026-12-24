# ADR-0035：晚上才熱鬧的街區由 Claude 標記，排成晚餐後的固定行程

日期：2026-12-24
狀態：Accepted

## 背景

#518：ADR-0034 讓評分到門檻的街區成為景點，並且「沒有營業時間，排程當成整天可去」。新宿黃金街是酒吧街，下午幾乎沒有店開，現在卻可能排在下午。

- 街區（`place=neighbourhood|quarter`）在 OSM 幾乎都沒有 `opening_hours`，ADR-0033 的營業時間規則用不上。
- 酒吧街不一定標成街區：新宿黃金街在 OSM 是 `tourism=attraction`，思い出横丁是 `place=locality` 加 `tourism=attraction`，兩者都是一般景點，也沒有營業時間。第一次只問街區時，這兩個都沒問到。
- 一天的景點只排到傍晚：參數見 `src/lib/itineraryCityGen.ts` 的 `SIGHTSEEING_DAY_END_MINUTE`（帶小孩或長輩時是 `KIDS_DAY_END_MINUTE`）。之後是晚餐。所以就算排程知道「傍晚以後才開」，`swapIntoOpenHours` 也找不到可以換的位置，只會把它拿掉。
- 已經有同樣情況的做法：季節亮點由 Claude 標 `night`（點燈），`nightHighlightEvent`（`src/lib/seasonalHighlights.ts`）把它變成晚上的固定行程，跟預訂的表演一樣，一天最多一個（`src/lib/cityStayDays.ts`）。
- 選了「酒」的旅客，晚餐後已經有一站「小酌」（`src/lib/mealLodgingPicks.ts` 的 `nightcap`）。

## 決策

使用者 2026-12-24 同意。

1. **資料：Claude 標記，獨立於分數**。`osm-score` 加一個步驟，問每個評分城市的「夜間候選」主要是不是晚上去（新的 reply schema，欄位 `night`），結果寫進地點檔的新選填欄位 `night`。夜間候選有兩種（`src/lib/osm/placeTypes.ts` 的 `isNightCandidate`）：評到 `DISTRICT_MIN_SCORE` 以上的街區，以及只標了 `tourism=attraction`（可以另有 `place`）、同樣評到 `DISTRICT_MIN_SCORE` 以上的景點。晚上這一站是當天的重點，冷門的不值得；第二次實跑時，Claude 標成夜間的低分景點是紅燈區（飛田新地 2 分、吉原 3 分）。博物館、寺廟、公園這類有自己標籤的景點不問。原本的分數不重評，所以 `osm-must-see` 的結果不會因此變動。判斷標準寫進提示詞：一小片以酒吧、居酒屋為主，白天大多沒開的才算（黃金街、思い出橫丁）；大型轉運站周邊與整個鬧區（池袋、新宿）、白天散步或購物的街區（神樂坂、銀座、仁寺洞）不算。
2. **排程：晚上的固定行程**。標了 `night` 的地點不進白天的候選；分天時被選到的那一天，它變成晚餐後的固定行程，跟 `nightHighlightEvent` 同一種做法。開始時間與停留時間是新的具名常數（`src/lib/nightDistrictEvenings.ts` 的 `NIGHT_DISTRICT_START_MINUTE`、`NIGHT_DISTRICT_MINUTES`）：晚餐之後、末班車之前。白天街區的停留時間依步調最長到兩個半小時，晚上會拖過 22:00，所以不沿用。每個城市的停留期間最多一個夜間街區，排在晚上空著的最後一天。晚餐固定排在它前面（當天的 `mealPositions`，ADR-0010），因為時間軸預設把晚餐放在最後。
3. **一天最多一個晚上的固定行程**：已經有點燈或預訂晚上行程的那天，不排夜間街區。夜間街區仍然算在 ADR-0034 第 5 點「每天最多一個街區」裡。
4. **跟小酌的關係**：排了夜間街區的那天不再另外排「小酌」，因為這一站本身就是喝酒的地方。
5. **排不進去就不排**：回程日、帶小孩或長輩的行程、那天晚上已經有行程時，夜間街區不排，也不退回白天。
6. **費用**：步驟 1 只送夜間候選的名稱與它們所在的城市（OSM 的資料，不是 Google 的），量級比 #491 的全部重評還小。跑之前依 R1 先問。

## 考慮過的替代方案

- **把 `night` 加進原本的評分回應（`SightScoresReplySchema`）**：只要一次呼叫，但要全部重評。分數每次會有些差異，`osm-must-see` 可能因此變動，跟這個問題無關。
- **用周圍酒吧（`amenity=bar|pub`）的密度判斷**：免費，但新宿、澀谷整區都是酒吧，歌舞伎町和新宿御苑附近分不開；門檻要靠人調。
- **只把夜間街區排在當天最後一站**：白天的景點只排到傍晚，最後一站通常是下午四、五點，黃金街還是沒開。
- **只問街區**：第一版的做法，名單小，但黃金街、思い出横丁這類標成景點的酒吧街問不到，而它們正是 #518 要解決的例子。第一次實跑時 Claude 也把池袋、神樂坂標成夜間，所以提示詞加上大型鬧區與散步街區的反例。
- **問所有評分過的景點**：最完整，但大多是寺廟、博物館、公園，答案顯然是否，名單會大好幾倍。
- **手動維護夜間街區清單**：準確，但每個城市都要人工補，跟 ADR-0034「評分決定」不一致。

## 後果

- 地點檔多一個選填欄位 `night`，`PLACE_FILE_FORMAT` 不變；舊地點檔沒有這個欄位，排法跟現在一樣；舊程式讀新地點檔時會略過這個欄位（`z.object` 只去掉不認得的欄位），所以部署與上傳的先後不影響安全。
- 新增一個 LLM 呼叫點：要在 `mockAi.ts` 加假回應，並把 reply schema 加進 `src/lib/llmReplySchemas.test.ts`。
- 只有評分過的城市有夜間標記；沒評分的城市本來就沒有街區景點。
- 有自己標籤的景點（例如展望台 `tourism=viewpoint`）不在這個決策內，仍然照營業時間或整天可去處理。
- Google 行程不受影響。

## 相關

- 功能頁：`docs/features/osm-trips.md`
- issue：#518
- ADR：[ADR-0033](0033-osm-opening-hours-own-subset-parser.md)、[ADR-0034](0034-osm-districts-as-sights-by-claude-score.md)
- 程式碼：`src/lib/osm/nightDistricts.ts`、`src/lib/osm/placeTypes.ts`、`src/lib/nightDistrictEvenings.ts`、`src/lib/osm/sightScores.ts`、`src/lib/osm/placeFile.ts`、`src/lib/seasonalHighlights.ts`、`src/lib/cityStayDays.ts`、`src/lib/scheduler/partitionCandidatesByDay.ts`
