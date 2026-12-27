---
status: draft
updated: 2026-12-27
source:
  - src/lib/osm/osmTripSources.ts
  - src/lib/chat/placeFacts.ts
  - src/lib/chat/mustSee.ts
  - src/lib/chat/requestedPlaces.ts
  - src/lib/osm/wantedMeals.ts
  - src/lib/osm/itinerarySources.ts
  - src/lib/osm/osmPlaceSource.ts
  - src/lib/osm/fullPool.ts
  - src/lib/osm/placeFileStore.ts
  - src/lib/osm/placeFile.ts
  - src/lib/osm/importFeatures.ts
  - src/lib/osm/descriptionStore.ts
  - src/lib/osm/kindLine.ts
  - src/lib/osm/ranking.ts
  - src/lib/osm/sightScores.ts
  - src/lib/osm/traditionalChinese.ts
  - src/lib/osm/nightDistricts.ts
  - src/lib/nightDistrictEvenings.ts
  - src/lib/osm/placeTypes.ts
  - src/lib/osm/r2.ts
  - src/lib/osm/openingHours.ts
  - src/lib/restructureItinerary.ts
  - src/lib/scheduler/partitionCandidatesByDay.ts
  - src/lib/scheduler/buildDaySkeleton.ts
  - src/lib/mealLodgingPicks.ts
  - src/lib/itineraryCityGen.ts
  - src/lib/cityStayDays.ts
  - src/lib/landmarkDayTrip.ts
  - src/lib/osm/nearbyLandmarks.ts
  - src/lib/lunchNearSights.ts
  - src/lib/placeSource.ts
  - src/lib/requestSourceContext.ts
  - src/lib/estimateTravelTimeSource.ts
  - src/lib/placeStorage.ts
  - src/lib/osm/mapStyle.ts
  - src/lib/mapMarkers.ts
  - src/components/OsmTripMap.tsx
  - src/components/itinerary/OsmItineraryMap.tsx
  - src/components/PlaceSourceContext.tsx
  - src/components/PlaceAttribution.tsx
  - src/components/PlaceTitleLink.tsx
  - src/components/PlaceDescription.tsx
  - scripts/osm-package.ts
  - scripts/osm-describe.ts
  - scripts/osm-score.ts
  - scripts/osm-upload.ts
  - scripts/osm-download.ts
  - scripts/osm-lunches.ts
adr:
  [
    20,
    21,
    22,
    23,
    24,
    25,
    26,
    27,
    28,
    29,
    30,
    31,
    32,
    33,
    34,
    35,
    36,
    37,
    40,
    41,
    42,
    43,
    49,
    50,
    51,
    52,
    53,
    56,
  ]
plan: PLAN-010, PLAN-011, PLAN-012, PLAN-013, PLAN-015, PLAN-016, PLAN-017
---

# OpenStreetMap 行程

## 一句話

日本、韓國、泰國的行程怎麼不呼叫 Google，改用 OpenStreetMap（OSM）的地點與估算的交通時間產生、編輯與顯示。

## 流程

```mermaid
flowchart TD
  A[生成請求] --> B{抵達與回程機場都在開啟的國家？<br/>所有人：OSM_PUBLIC_COUNTRIES<br/>管理者另加 OSM_PLACE_COUNTRIES}
  B -- 否 --> G[Google 來源，照舊]
  B -- 是 --> C[載入國家地點檔<br/>R2 或本機]
  C -- 讀不到 --> G
  C -- 成功 --> D[runWithTripSources：<br/>OSM 地點來源＋估算交通時間]
  D --> E[規則引擎排行程，三餐住宿照規則挑]
  E --> F[存成 placeSource: osm]
  F --> H[之後的編輯依 Itinerary.placeSource<br/>載入同一來源]
```

地點檔與介紹檔在本機打包、上傳到 R2，更新步驟見 [runbook](../runbook.md#更新-osm-地點檔)，加國家見[加一個新國家](../runbook.md#加一個新國家)，R2 設定見 [deploy.md](../deploy.md) 第 6 節。

## 規則 / 狀態

| 情況                                             | 行為                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 開關沒設、有城市不在這個使用者開啟的國家         | 整份用 Google，跟以前完全相同                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 地點檔讀不到或損壞                               | 這次生成整份退回 Google 並記錄，不產生半份 OSM 行程（填了想去的地方或選留白時除外，見下）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| OSM 行程的編輯（換餐廳、加景點、聊天等）         | 依 `Itinerary.placeSource` 載入地點檔；讀不到回 503；開關關掉後已存的 OSM 行程仍用 OSM 編輯                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| OSM 請求裡有程式呼叫 Google                      | `googleFetch.ts` 一律拒絕（[ADR-0025](../adr/0025-request-scoped-place-source.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 重新規劃加入地點檔沒有的城市                     | 不允許，聊天說明原因（只有日本檔的行程加不了首爾）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 聊天問地點事實                                   | 用 `get_place` 查存檔的介紹、料理、營業時間，程式判斷那天有沒有開（[ADR-0036](../adr/0036-chat-answers-place-facts-from-osm.md)，見[行程聊天助理](itinerary-chat.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 表單填了想去的地方，或選留白                     | 先排旅客選的，再補滿或留白；失敗時請旅客重試，不退回 Google（見[想去的地方](wanted-places.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 聊天加新城市時指定必去景點                       | 在新城市附近的地點檔依名稱比對，當成一般景點排進新城市（[ADR-0037](../adr/0037-chat-must-see-sights-for-new-osm-cities.md)，見[行程聊天助理](itinerary-chat.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 聊天依描述找地點（「下雨也能去的景點」「拉麵」） | 確認前在那天附近的地點檔找好，景點由 Claude 從知名景點挑，餐廳用料理標籤與店名比對（[ADR-0048](../adr/0048-claude-picks-nearby-places-for-chat-requests.md)，見[行程聊天助理](itinerary-chat.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 儲存                                             | `placeId` 是 `osm:n123`；名稱、原文、座標、營業時間、網站、料理都保留，30 天刪座標與 Google 補座標都跳過                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 畫面                                             | 沒有 Google 標誌與「照片與詳情」；點名稱用原文加座標開 Google 地圖；標示「© OpenStreetMap contributors」；地圖模式見下一列                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 地圖                                             | MapLibre 加 OpenFreeMap 的底圖（[ADR-0050](../adr/0050-maplibre-openfreemap-for-osm-trip-maps.md)），打開地圖才下載。標出景點（當天第幾站）、三餐與住宿，同一個座標只畫一個標記；點標記看介紹與「在 Google 地圖開啟」，點連線開當天的 Google 地圖導航。連線是直線，不是實際路線。沒有座標的項目不畫，站序照整天算。底圖的城市與行政區優先顯示中文，街道與店家多半是當地文字                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 地圖讀不到                                       | 樣式讀不到、程式下載失敗或瀏覽器不支援 WebGL：顯示說明，引導切回列表；只有部分圖磚讀不到：標記與連線照常可用，角落提示底圖不完整                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 名稱下方                                         | 知名地點顯示打包時預寫的介紹（[ADR-0027](../adr/0027-describe-only-known-osm-places.md)）；沒有介紹的餐廳與住宿顯示種類與料理（[ADR-0028](../adr/0028-kind-line-for-undescribed-osm-meals.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 打包時的檢查                                     | OSM 的 `wikidata` 要有座標、離地點夠近才算知名與採用中文名；宗教場所只收白名單裡的宗教（[ADR-0030](../adr/0030-verify-wikidata-is-the-place-and-allow-listed-religions.md)）；越南有 Wikidata 條目的宗教用地也算宗教場所（[ADR-0054](../adr/0054-religious-land-with-wikidata-as-worship-in-vietnam.md)）；照抄錯誤條目中文名的譯名顯示原文，使用者確認過的除外（[ADR-0032](../adr/0032-human-confirmed-translations-skip-wikidata-label-check.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 景點排序                                         | 清單裡的城市由 Claude 在打包後評分，有分數的景點照分數排，同一參觀地點有兩筆時留 Claude 選的那筆，另一筆不當候選；留下的沒有中文名或只是地區名時，改留維基百科版本數較多的那筆、取較高的分數（`withBestCoveredKept`）；其他景點照維基百科版本數。分天時，同分的景點再依維基百科版本數分高低，加成不到 1 分，不會超過分數較高的景點（`COVERAGE_TIEBREAK_MAX`），只影響排程、不影響候選池（[ADR-0031](../adr/0031-claude-sight-scores-in-osm-place-files.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 漏掉代表景點                                     | 排完後，跟城市最高分同分的景點只要有沒排進整段停留的，就從最弱的那天、候選順序最前面的一個開始試，比那天最有名的景點高出門檻而且排得下，就當那天的主景點，其他景點從它附近補；排不下就試下一個景點、再試下一天；每段停留最多換一天，有主題的天也適用，當天沒有主題景點時標題不用主題。那天沒開、排不下、換完只剩一站（原本就只有一站的天除外），或那天已有一日遊、季節亮點、必去景點時不換（[ADR-0049](../adr/0049-osm-landmark-anchors-a-day.md)、[ADR-0053](../adr/0053-osm-tied-landmarks.md)、[ADR-0057](../adr/0057-osm-try-more-landmarks-and-days.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 空白的觀光日                                     | 分到的景點都因為營業時間排不下時，先補漏掉的代表景點，沒有合適的再找其他有開的景點；不算進「每段停留最多換一天」。已有一日遊、季節亮點、必去景點的天不補（[ADR-0057](../adr/0057-osm-try-more-landmarks-and-days.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 離住宿遠的天                                     | 觀光日的第一站離住宿超過同一天的距離上限時，晚出發、早結束，扣掉估計的去程與回程，排不下就少一站（[ADR-0049](../adr/0049-osm-landmark-anchors-a-day.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 一日遊                                           | 停留夠長、會排一日遊時，先找離市中心一段距離內 Claude 評滿分的景點，再補附近 1～2 個；屬於隔壁已評分城市的不選。找不到才用經典一日遊、郊區行程（`src/lib/landmarkDayTrip.ts`、`src/lib/osm/nearbyLandmarks.ts`，[ADR-0055](../adr/0055-osm-nearby-landmark-day-trip.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 紀念碑、雕像                                     | 只標成紀念碑的地點，Claude 評分夠高才算觀光景點，不看有沒有 wikidata（`src/lib/osm/placeTypes.ts` 的 `MONUMENT_MIN_SCORE`，#615）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 午餐                                             | 每個有景點的觀光日與返程日，在當天景點附近找，不折回住宿區：先找午餐前一站，再找後一站，然後是其他站；避開中午沒開的、整趟已有的店與同一連鎖，優先挑跟當天晚餐不同種類的。附近沒有就用原本住宿區的候選。固定行程、一日遊、市場美食的午餐優先；移動日與其他餐不變（`src/lib/lunchNearSights.ts`，[ADR-0051](../adr/0051-osm-lunch-by-the-days-sights.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 街區                                             | 有 wikidata 的地名（`place=neighbourhood\|quarter`，例如仁寺洞、三清洞）匯入成 `districts`；韓國只標成行政洞邊界的（`admin_level=8`，例如明洞）也匯入，同一個 wikidata 已有其他地點時只留原本那筆（[ADR-0041](../adr/0041-korean-admin-dong-boundaries-as-districts.md)，層級見 `src/lib/osm/importFeatures.ts` 的 `BOUNDARY_DISTRICT_LEVELS`）；邊界街區在評分名單裡另外給名額，不擠掉地名街區（[ADR-0042](../adr/0042-boundary-districts-get-their-own-shortlist-quota.md)）。每個評分城市另列一批給 Claude 評分；評到門檻才算景點，停留時間同一般景點，每天最多排一個，沒評到或低分的不出現在行程（[ADR-0034](../adr/0034-osm-districts-as-sights-by-claude-score.md)）。Claude 另外標出晚上才熱鬧的街區與酒吧街（新宿黃金街、思い出横丁；後兩者在 OSM 是一般景點，也一起問），這類不排在白天，改成晚餐後的固定行程：每個城市最多一個、排在晚上空著的最後一天，晚餐排在它前面、當天不排小酌；帶小孩或長輩、晚上已有行程時不排（[ADR-0035](../adr/0035-osm-night-districts-as-evening-events.md)） |
| 地標                                             | 韓國只標成建築、帶 wikidata、沒有其他景點標籤的知名地點（東大門設計廣場、崇禮門）匯入成 `landmarks`；學校、醫院、住宅、警察局、郵局、政府機關等不收（`src/lib/osm/importFeatures.ts` 的 `LANDMARK_COUNTRIES`、`NOT_LANDMARK_BUILDINGS`、`NOT_LANDMARK_AMENITIES`）。評分名單另外給名額，Claude 評到門檻才算景點；同一個 wikidata 已有其他地點時只留原本那筆（[ADR-0043](../adr/0043-known-buildings-as-landmarks-by-claude-score.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 連鎖店                                           | 同一個連鎖整份行程只排一家；分店沒有品牌標籤時，名稱以別家分店的品牌開頭、後面接空白就算同一連鎖（`src/lib/osm/ranking.ts` 的 `createChainKey`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 城市名稱                                         | 行程的城市名（`getCityCenter`）在地點檔的市、町、村裡找，去掉結尾的「市／町／村」比對，同名時市優先；箱根、輕井澤這類町村直接找得到。不是行政區的地名（白川鄉、宮島、由布院、河口湖、嵐山）、「草津」（群馬的草津町，不是滋賀的草津市），以及「東京」（檔裡是東京都）與石垣島、濟州島等島名，用 `src/lib/osm/placeSearch.ts` 的 `CITY_ALIASES` 對照                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 營業時間                                         | 排程讀 OSM 的 `opening_hours`（[ADR-0033](../adr/0033-osm-opening-hours-own-subset-parser.md)）：景點不排在公休那天，有別天可放就換天，每天都公休的只在當天站數不夠時才放；一天內時段不完全在營業時間內的景點（抵達時沒開，或時段結束前就關門），先跟其他景點換順序，換不開就拿掉；三餐不挑那餐時間沒營業的店，全都沒開才照挑；早餐從住宿區附近的所有咖啡廳、麵包店挑（不只最知名的那幾家），先挑早餐時間有開的，再挑不知道營業時間的，最後才是確定沒開的，早開的店留給早餐、點心先用其他店（`byBreakfastHours`、`src/lib/osm/fullPool.ts`）。重新規劃新增的天依它落在第幾天算日期，同樣檢查。看不懂的寫法、Google 地點、沒有日期時一律當「不知道」，照舊排                                                                                                                                                                                                                                                                                                                                          |
| 名稱沒有譯名                                     | 日韓顯示原文；原文是泰文時改顯示英文名，沒有英文名才顯示原文（`src/lib/osm/placeSearch.ts` 的 `displayNameOf`，[ADR-0052](../adr/0052-session-names-and-describes-popular-osm-sights.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| R2 的版本                                        | `current.json` 指定各國用哪一版；同一個函式實例載入過的檔案留在記憶體（[ADR-0029](../adr/0029-r2-reads-with-aws4fetch-and-a-current-manifest.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## 參數

- wikidata 的距離門檻見 `src/lib/osm/wikidataLink.ts` 的 `WIKIDATA_MAX_DISTANCE_KM`，宗教白名單見 `src/lib/osm/placeFile.ts` 的 `WORSHIP_RELIGIONS`（已確認）。
- 開啟的國家：環境變數 `OSM_PUBLIC_COUNTRIES` 對所有人（含訪客）開啟，`OSM_PLACE_COUNTRIES` 只對管理者另外開啟（例如 `JP,KR`），管理者由 `ADMIN_EMAILS` 決定（[ADR-0040](../adr/0040-osm-for-everyone-by-env-country-list.md)）。開放與關掉的步驟見 [runbook](../runbook.md#開放或關掉-osm-行程)。
- 便利商店：店名是便利商店連鎖的（`src/lib/osm/placeTypes.ts` 的 `CONVENIENCE_STORE_NAMES`），標成餐廳也不排進三餐。整間歇業（`opening_hours` 只有 `closed` 或 `off`）的店也不排。
- 營業時間：三餐的代表時間見 `src/lib/mealLodgingPicks.ts` 的 `MEAL_MINUTE`；晚起的旅客早餐改用出門時間（`src/lib/itineraryCityGen.ts` 的 `breakfastMinuteFor`）。
- 代表景點換掉一天的門檻見 `src/lib/itineraryCityGen.ts` 的 `LANDMARK_FAME_GAP`、`LANDMARK_DAY_MIN_STOPS`，離住宿多遠算遠用 `DAY_APART_KM`，午餐的搜尋範圍見 `src/lib/lunchNearSights.ts` 的 `LUNCH_RADIUS_M`。
- 打包的翻譯門檻見 `src/lib/experimental/osmNames.ts` 的 `REQUIRED_COVERAGE`（已確認）；只翻熱門城市知名地點的國家見 `src/lib/experimental/nameBatches.ts` 的 `SESSION_NAMED_COUNTRIES`、`MIN_SITELINKS`，這些國家只要求範圍內的地點都看過。
- 評分的城市清單與名單大小見 `src/lib/osm/sightScores.ts` 的 `SCORED_CITIES`、`SHORTLIST_SIZE`、`SHORTLIST_RADIUS_KM`、`DISTRICT_SHORTLIST_SIZE`、`BOUNDARY_DISTRICT_SHORTLIST_SIZE`、`LANDMARK_SHORTLIST_SIZE`；街區算景點的門檻見 `src/lib/osm/placeTypes.ts` 的 `DISTRICT_MIN_SCORE`。夜間候選的條件見 `src/lib/osm/placeTypes.ts` 的 `isNightCandidate`；夜間街區的時間見 `src/lib/nightDistrictEvenings.ts` 的 `NIGHT_DISTRICT_START_MINUTE`、`NIGHT_DISTRICT_MINUTES`。
- 介紹的提示詞版本見 `src/lib/osm/placeDescriptions.ts` 的 `DESCRIPTION_PROMPT_VERSION`。

## 成本

- 生成與編輯：0 個 Google 請求（整合測試 `src/lib/generateStreamOsm.integration.test.ts`、`src/lib/osmItineraryEdits.integration.test.ts` 檢查）；Claude 照常寫行程文案。
- 打包時：Claude 景點評分（`osm-score`，每城市 1 次，同版本重新打包沿用）與地點介紹（`osm-describe`，只寫知名、新增或資料有改的地點），跑之前印估算並先問（R1）。
- Cloudflare R2：預期在免費額度內。
- 地圖：OpenFreeMap 免費、不需要金鑰；不呼叫 Google。

## 已知限制

- 營業時間略過國定假日（`PH`）的規則，也不知道 OSM 沒寫的臨時休館（年末休館等），可能排到當天沒開的地點（#510）。
- 附近沒有標示早開的店時（箱根、釜山的多數早餐），早餐會是不知道營業時間的店。
- 同一車站的名稱有時帶「站」有時不帶（#486）。
- 沒有 wikidata 的地點不算街區（澀谷十字路口）；日本只標成建築、沒有景點標籤的知名地點不收（ADR-0043，#561）。韓國以外只標成行政區邊界的街區不收（ADR-0041）。
- 一日遊的季節性封閉與隔著山的景點，只認得列在 `src/lib/enclosedAreas.ts` 的地方（上高地），其他只看營業時間與直線距離（ADR-0055）。
- 往返交通用直線距離以市區電車估計，公車班次少的鄉下會低估；移動日抵達後與返程日沒有扣（ADR-0049）。
- 代表景點只看候選池裡最高分的景點，範圍外的只有停留夠長、排得到一日遊時才會出現（ADR-0049、ADR-0055）；同分的漏掉好幾個時，除了補空白的天，每段停留只換一天（ADR-0053、ADR-0057）；只開清晨的景點（例如河內的胡志明紀念堂）照一般出門時間與停留時間排不進去。
- 泰國只有熱門城市範圍內的知名地點有中文名與介紹，餐廳、住宿多半顯示英文名或原文（ADR-0052）；聊天的旅遊知識只有日韓。

## 相關連結

[PLAN-010](../plans/PLAN-010-osm-trip-generation.md)（#470）、[PLAN-011](../plans/PLAN-011-osm-opening-hours.md)（#503）、[PLAN-012](../plans/PLAN-012-chat-osm-place-facts.md)（#523）、[PLAN-013](../plans/PLAN-013-chat-must-see-new-osm-cities.md)（#536）、[ADR-0020](../adr/0020-osm-by-country-after-quality-gate.md)～[ADR-0037](../adr/0037-chat-must-see-sights-for-new-osm-cities.md)、[PLAN-015](../plans/PLAN-015-osm-trip-map.md)（#585）、[ADR-0050](../adr/0050-maplibre-openfreemap-for-osm-trip-maps.md)、資料來源見 [data-sources.md](../data-sources.md)
