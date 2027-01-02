# 詞彙表

文件與溝通用左欄的中文，程式碼用右欄的識別字，不自創同義詞。新詞在功能完成時加入。

## 行程結構

| 詞          | 程式碼                                      | 定義                                                                                   |
| ----------- | ------------------------------------------- | -------------------------------------------------------------------------------------- |
| 行程        | `Itinerary`                                 | 一趟旅行的完整內容，`days` 存成 JSON                                                   |
| 天          | `Day`                                       | 行程中的一天，包含景點、三餐、住宿                                                     |
| 景點        | `Stop`                                      | 一天中要去的地方，有時段與停留時間                                                     |
| 時段        | `time_of_day`                               | `morning`、`afternoon`、`evening`                                                      |
| 住宿        | `Accommodation`                             | 當晚住的地方                                                                           |
| 三餐        | `DayMeals` / `Meal`                         | 早、午、晚餐，加上點心（`snack`）與睡前小酌（`nightcap`）                              |
| 餐點位置    | `mealPositions`                             | 使用者拖過的午餐、點心、晚餐前面有幾站（ADR-0010）                                     |
| 刪除的餐點  | `skippedMeals`                              | 使用者刪掉的餐，畫面上不留空位（ADR-0010）                                             |
| 移動日      | `isTransitDay` / `transitTo`                | 從一個城市移動到下一個城市的那天                                                       |
| 交通站      | `kind: "transit"` / `isTransitStop`         | 移動日裡代表城市之間交通的那一站，不是地點，不能拖拉或替換（ADR-0009）                 |
| 中途城市    | `waypointCity`                              | 去程與回程之間插入的城市                                                               |
| 想去的地方  | `wantedPlaces`（`src/lib/wantedPlaces.ts`） | 旅客產生行程前在表單填的景點，產品先排它們再補其他的（ADR-0056）。跟聊天的必去景點不同 |
| 補滿 / 留白 | `leaveGaps`                                 | 想去的地方之外的空檔由產品補景點與三餐，或只排旅客選的、三餐留空位（ADR-0056）         |
| 還沒排進去  | `unplacedWanted`、`UnplacedWanted`          | 沒排進行程的想去的地方與原因，存在行程的 `config`，行程頁可以自己加入（ADR-0056）      |
| 回程日      | （沒有欄位，`days` 的最後一天）             | 搭回程班機的那一天                                                                     |
| 鎖定        | `isLocked`                                  | 使用者鎖住、重新規劃時不會被改動的天                                                   |
| 主題日      | `theme`                                     | 依興趣主題安排的一天（美食、購物等），見 `src/lib/dayThemes.ts`                        |
| 固定行程    | `fixedEvent` / `FixedEventInfo`             | 使用者已預訂、有固定時間的景點或餐點，不可被替換                                       |

## 生成流程

| 詞       | 程式碼                             | 定義                                                                        |
| -------- | ---------------------------------- | --------------------------------------------------------------------------- |
| 行程規劃 | `planTrip()` / `TripPlan`          | 決定城市順序與各城市天數的那一步                                            |
| 偏好意圖 | `PreferenceIntent`                 | 從使用者自由文字解析出的結構化偏好                                          |
| 步調     | `Pace`                             | `relaxed`、`moderate`、`intensive`                                          |
| 預算等級 | `BudgetLevel`                      | `budget`、`moderate`、`luxury`                                              |
| 規則引擎 | `src/lib/scheduler/`               | 不靠 LLM、決定景點分配、順序與時段的純函式                                  |
| 骨架     | `buildDaySkeleton()`               | 規則引擎排出的一天：有哪些景點、順序、時段                                  |
| 候選池   | `StopCandidate` 等                 | 從 Google 取得、可以排進行程的真實地點                                      |
| 種子     | seed（`partitionCandidatesByDay`） | 一天從哪個地點開始排，其他景點圍繞它                                        |
| 重新規劃 | restructure                        | 以城市為單位重建 `days`；入口是聊天助理的重新規劃提案（ADR-0014、ADR-0019） |

## 地點資料

| 詞             | 程式碼                                                           | 定義                                                                                                                                                          |
| -------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 補資料         | enrich                                                           | 用 Google 為景點補座標、地址、評分、照片                                                                                                                      |
| 補資料失敗     | `enrichFailure`                                                  | 記在項目上的查詢失敗，一段時間內不重查                                                                                                                        |
| 可疑地點       | `suspicious`                                                     | 離預期城市太遠，可能比對到別處的同名地點                                                                                                                      |
| 地點快取       | `Place` / `PlaceQuery`                                           | 查詢字串到 Google 地點的快取                                                                                                                                  |
| 地點來源       | `placeSource`                                                    | 行程的地點從哪裡來：`google` 或 `osm`（OpenStreetMap）                                                                                                        |
| OSM 地點編號   | `toOsmPlaceId` / `isOsmPlaceId`                                  | `osm:` 加 OSM 元素編號的 place ID，表示地點來自 OSM、可以保存（ADR-0024）                                                                                     |
| 請求的地點來源 | `runWithTripSources` / `enterTripSources` / `requestPlaceSource` | 這個請求在做的行程該用哪個地點來源；沒設定就是 Google（ADR-0025）                                                                                             |
| 原文名稱       | `originalName`                                                   | OSM 地點在當地的名稱；`name` 是顯示用的繁體中文                                                                                                               |
| 知名度         | `fame`                                                           | OSM 景點有多知名（依維基百科版本數），規則引擎拿來代替評分；不是評分，不顯示也不存                                                                            |
| 地點介紹       | `placeDescription` / `description`                               | OSM 地點打包時由 Claude 預寫的一兩句介紹；候選上叫 `placeDescription`，寫進項目後就是 `description`（ADR-0026）                                               |
| 種類說明       | `kindLineOf`                                                     | OSM 餐廳與住宿沒有地點介紹時，名稱下方用程式組的一行種類與料理（ADR-0028）                                                                                    |
| 營業時間       | `openingHours` / `isClosedOn` / `isOpenAt`                       | OSM 地點的 `opening_hours` 原始字串；排程用 `src/lib/osm/openingHours.ts` 判斷某天公休、某時開不開，看不懂就是「不知道」（ADR-0033）                          |
| 街區           | `districts` / `isDistrict` / `district`                          | OSM 有 wikidata 的地名（仁寺洞、三清洞）；地點檔的類別是 `districts`、地點種類是 `district`，Claude 評到門檻才算景點（ADR-0034）                              |
| 夜間街區       | `night` / `NIGHT_DISTRICT_TYPE` / `night_district`               | Claude 標為晚上才值得去的街區或酒吧街（新宿黃金街）；地點檔的欄位是 `night`，地點種類多一個 `night_district`，排成晚餐後的固定行程（ADR-0035）                |
| 夜市           | `NIGHT_MARKET_TYPE` / `night_market`                             | OSM 台灣行程的地點種類，依名稱加上（`src/lib/osm/taiwanPlaceTypes.ts`）；勾選夜市時排成晚餐                                                                   |
| 老街           | `OLD_STREET_TYPE` / `old_street`                                 | 同上；名稱看不出來的（神農街、墾丁大街）依 OSM id 列出；也是偏好選項的代碼                                                                                    |
| 溫泉住宿       | `HOT_SPRING_HOTEL_TYPE` / `hot_spring_hotel`                     | 同上；名稱有溫泉或湯的住宿，勾選溫泉時優先                                                                                                                    |
| 地標           | `landmarks` / `isLandmark`                                       | OSM 只標成建築、帶 wikidata 的知名地點（東大門設計廣場、崇禮門）；地點檔的類別是 `landmarks`，Claude 評到門檻才算景點，目前收韓國與日本（ADR-0043、ADR-0066） |
| 抵達位置       | `arrival` / `needsArrival`                                       | 旅客到得了湖泊、國家公園等範圍型地點的那一點（碼頭、纜車站、遊客中心、展望台）；地點檔的欄位是 `arrival`，存那個地點的 id，座標也改用它的（ADR-0065）         |
| 風險分類       | `PlaceRisk` / `riskOf`                                           | 補收類型能不能自動排：`general` 可以、`high` 要有到得了的證據、`reference`（山頂、火山）不排、`arrival` 只當抵達位置（ADR-0065）                              |
| 可到訪         | `access` / `VisitorAccess`                                       | Claude 判斷一般旅客到不到得了高風險地點：`yes`、`no`、`unsure`，沒問過就沒有這個欄位；只有 `yes` 能自動排（ADR-0065）                                         |
| 不開放月份     | `closedMonths`                                                   | 可到訪的地點通常整個月都到不了的月份（1 到 12），全年都到得了就沒有這個欄位                                                                                   |
| 出發前的提醒   | `withVisitReminders` / `accessOf`                                | 接在地點說明後面，請旅客確認開放狀況與交通，或火山警戒；只有 OSM 行程有（ADR-0065）                                                                           |
| 熟食中心       | `hawker_centre` / `isHawkerCentre`                               | 新加坡有多家攤位的平價用餐地點；OSM 標成 `food_court`，匯入時依名稱跟商場美食街分開，當成餐廳（ADR-0064）                                                     |
| 代表景點       | `landmark`（`itineraryCityGen.ts`）                              | 城市候選池裡知名度最高的景點，同分的都算；OSM 行程漏掉任何一個時換掉最弱的一天（ADR-0049、ADR-0053）。跟地點檔的「地標」類別無關                              |
| 熱門城市       | `SCORED_CITIES`（`src/lib/osm/sightScores.ts`）                  | 一個國家由 Claude 評分的城市；新國家只替這些城市範圍內的知名地點寫中文名稱與介紹（ADR-0052）                                                                  |
| 機場查詢模組   | `airportIndex`（`lookupAirport`）                                | 依 IATA 代碼查城市、座標、國家、貨幣；人工清單 `AIRPORTS` 優先，生成資料補上（ADR-0011）                                                                      |
| 生成的機場資料 | `airports.generated.json` / `countries.generated.json`           | `npm run build-airports` 從開放資料產生的機場與國家資料                                                                                                       |
| 物價水準       | `priceLevel`                                                     | 一國物價相對美國的比例，由世界銀行的購買力平價換算係數除以匯率；用來粗估物價表沒有的貨幣                                                                      |

## 使用者

| 詞   | 程式碼                      | 定義                                           |
| ---- | --------------------------- | ---------------------------------------------- |
| 訪客 | `isGuest`                   | 未登入、以簽章 cookie 識別的使用者，行程會過期 |
| 額度 | quota（`src/lib/quota.ts`） | 每個使用者、IP、裝置可生成的次數上限           |

## 聊天助理

| 詞           | 程式碼                                                                          | 定義                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 聊天助理     | itinerary chat（`src/lib/chat/`）                                               | 行程頁的「問助理」：回答這趟行程的問題，修改都先變成提案（PLAN-004）                                                                                               |
| 對話紀錄     | `ChatMessage`                                                                   | 一則旅客訊息或助理回覆，屬於某趟行程                                                                                                                               |
| 訊息分類     | `ChatCategory`                                                                  | 伺服器先分類訊息：行程相關（`trip`）才呼叫助理，日本、韓國、泰國、新加坡、馬來西亞、越南、香港、澳門的旅遊知識另外檢索後回答，離題回固定文字（ADR-0016、ADR-0044） |
| 提案         | `ChatProposal`                                                                  | 助理提出的一個修改，旅客按「確認」才套用；狀態 `pending`、`applied`、`cancelled`、`stale`                                                                          |
| 提案卡       | `ProposalCard`                                                                  | 聊天面板上顯示一個提案、確認與取消按鈕的卡片                                                                                                                       |
| 修改計畫     | `change_plan`（`ChangePlanParams`，`src/lib/chat/changePlan.ts`）               | 一則回覆的所有修改，有順序、可跨天，整份預覽、確認一次、一次寫入（ADR-0016）                                                                                       |
| 自動挑選     | `autoPicker`（`src/lib/chat/autoPick.ts`）、`autoPicked` 欄位                   | 修改計畫確認後，伺服器從候選清單替換景點、加景點、換餐廳、換住宿挑一個，並標記可以再換（ADR-0016）                                                                 |
| 計畫預覽卡   | `PlanPreview`                                                                   | 提案卡裡逐項列出修改計畫「現在 → 確認後」的清單                                                                                                                    |
| 地點選項     | `options`、`PlaceOptions`、`chosen`                                             | 預覽卡上一個步驟可以選的地點與「其他」；改選或重找過的標 `chosen`，不標 `autoPicked`（PLAN-018）                                                                   |
| 工具迴圈     | `generateObjectWithTools`                                                       | 助理回答前先呼叫唯讀工具（`get_day`、`compare_days`；OSM 行程另有 `get_place`）查行程，每一輪都計入上限與用量                                                      |
| 已失效       | `stale`                                                                         | 確認時行程已經變了，提案對不上，請旅客重問                                                                                                                         |
| 離題鎖       | `QUOTAS.chat` 的離題上限                                                        | 同一天離題訊息達上限後，當天聊天鎖住                                                                                                                               |
| 必去景點     | `mustSee`（`src/lib/chat/mustSee.ts`）                                          | OSM 行程從聊天加新城市時旅客指定要去的景點，在地點檔比對後當成一般景點排進新城市（ADR-0037）                                                                       |
| 依描述找地點 | `withRequestedPlaces`（`src/lib/chat/requestedPlaces.ts`）、`request`、`picked` | OSM 行程的聊天在確認前，依旅客描述的條件（`request`）找好的景點或餐廳（`picked`），以及包含它在內、可以選的地點（`options`）（ADR-0048）                           |
| 地圖標記     | `MapPlace` / `groupMapPlaces`（`src/lib/mapMarkers.ts`）                        | OSM 行程地圖上的一個標記；同一個座標的項目合成一個                                                                                                                 |
| 底圖樣式     | `MAP_STYLE_URL`（`src/lib/osm/mapStyle.ts`）                                    | OSM 行程地圖的底圖長相與圖磚來源，目前是 OpenFreeMap（ADR-0050）                                                                                                   |
| 知識段落     | `KnowledgeChunk`、`KnowledgePassage`                                            | 從 Wikivoyage 條目切出的一段文字，聊天回答旅遊知識的唯一依據（ADR-0044）                                                                                           |
| 知識檔       | `KnowledgeFile`（`src/lib/rag/knowledgeFile.ts`）                               | 一個國家的所有知識段落，附條目、網址、版本日期與授權，打包成一個檔放 R2（ADR-0044）                                                                                |
| 向量索引     | `VectorIndex`（`src/lib/rag/vectorIndex.ts`）                                   | 知識檔每一段的向量，跟知識檔同版本、一起換；檢索時在記憶體比對（ADR-0045）                                                                                         |
| 出處卡       | `KnowledgeSource`、`KnowledgeSources`                                           | 旅遊知識回覆下方列出引用的條目、資料日期與授權的卡片                                                                                                               |
| 暖機         | `warmTripKnowledge`（`src/lib/chat/knowledge.ts`）                              | 打開聊天時先載入檢索用的模型與檔案，問問題時不用等（ADR-0045）                                                                                                     |
| 示範對話     | `readOnly`                                                                      | 公開範例上，其他人唯讀看到的擁有者對話                                                                                                                             |
