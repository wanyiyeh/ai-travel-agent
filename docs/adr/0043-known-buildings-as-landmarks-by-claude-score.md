# ADR-0043：韓國只標成建築、帶 wikidata 的知名地點匯入成「地標」，由 Claude 評分決定是不是景點

日期：2026-12-25
狀態：Accepted

## 背景

東大門設計廣場（DDP，`r10647068`，Q5295847）在 OSM 上只有 `building=public`、`architect` 與 `wikidata`，沒有 `tourism`、`amenity`、`leisure`、`historic` 標籤，匯入（`src/lib/osm/importFeatures.ts` 的 `CATEGORY_TAGS`）不收，所以首爾的必去清單一直漏掉它（#513）。使用者決定開放日韓 OSM 給所有人之前要先修好（#529）。

2026-12-25 統計韓國 2026-12-24 的資料：帶 wikidata、有 `building=*`、沒有任何匯入標籤、在 `SCORED_CITIES` 中心 `SHORTLIST_RADIUS_KM` 內、wikidata 還不在地點檔裡的，去重後 753 個；`building` 值最多的是 `yes`、`school`、`public`。依維基百科版本數排：

- 真的景點也在裡面：崇禮門（39）、瞻星臺（31）、光化門（21）、東大門設計廣場（15）、獨立門（15）、63 大廈（20）。
- 版本數一樣高的也有非景點：韓國銀行浦項本部（30）、松坡區廳（27）、大邱國際機場（27）、NAVER 總部（26）、各地體育館。

只看版本數或 `building` 值分不出來。日本同樣條件約 6,900 個，抓版本數時被 Wikidata 限速，還沒有完整統計。

## 決策

1. **匯入**：韓國帶 wikidata 的 `building=*`，沒有其他匯入標籤、也不是城市或行政邊界的，匯入成新類別 `landmarks`，座標用中心點。日本先不收（另開 issue，等統計）。國家清單寫成常數，跟 ADR-0041 的 `BOUNDARY_DISTRICT_LEVELS` 同樣做法。
2. **明顯不是景點的建築不收**：`building` 是學校、大學、幼稚園、醫院、公寓、住宅、宿舍、消防局、警察局的不匯入；`amenity` 是警察局、郵局、消防局、學校、醫院、客運站、區廳、法院、銀行等公共服務的，或有任何 `office`、`railway` 標籤的也不收（第一次匯入時，韓國約 1,400 個候選裡有約 200 個警察局、170 個郵局、120 個消防局，佔掉評分名額）。清單寫成常數；劇場、圖書館這類可能值得去的交給評分。
3. **去重複**：同一個 wikidata 已經有其他地點時只留原本那筆（沿用 ADR-0041 的做法，在 wikidata 座標檢查之後；連結被剔除的地標不收）。
4. **評分名單**：地標另外給名額，依版本數排，加在景點與街區的名單之外（比照 ADR-0042）。
5. **是不是景點**：只有 Claude 評到門檻以上才是景點（門檻沿用 `DISTRICT_MIN_SCORE`），類型是 `tourist_attraction`，停留時間同一般地標；沒評到或低分的不出現在行程。
6. **重新產生韓國地點檔**：新的名稱照 #515 的流程翻譯（只翻新增的）、打包、韓國 12 個評分城市重評、補介紹。地點檔多了新類別，**要先部署程式再上傳**（舊程式的 schema 不認得 `landmarks`）。

## 考慮過的替代方案

- **有 wikidata 的建築都當景點**：區廳、銀行、機場、體育館會排進行程。
- **用 `building` 值或 Wikidata 的類別（P31）挑**：DDP 是 `public`，跟區廳一樣；P31 要再查一次 Wikidata，類別也很雜（「建築物」「會展中心」）。
- **只把 DDP 加進白名單**：崇禮門、瞻星臺、光化門同樣漏掉，要一個一個補。
- **在 OSM 上替 DDP 補 `tourism=attraction`**：要靠社群編輯，不在本專案範圍。
- **日韓一起做**：日本約 6,900 個候選還沒統計完，重評日本 23 個城市、翻譯日本的新名稱都比韓國大得多；開放 #529 只卡韓國的 DDP。

## 後果

- 地點檔多一個類別 `landmarks`，`PLACE_FILE_FORMAT` 不變；上傳前程式要先部署。
- 每個韓國評分城市的提示詞多一批地標；評分次數不變（每城市一次）。
- 崇禮門、瞻星臺、光化門這類只標成建築的古蹟也會進來，由分數決定。
- 日本只標成建築的知名地點（如果有）仍然不在，另開 issue。

## 相關

功能頁：[osm-trips.md](../features/osm-trips.md) ／ [ADR-0034](0034-osm-districts-as-sights-by-claude-score.md)、[ADR-0041](0041-korean-admin-dong-boundaries-as-districts.md)、[ADR-0042](0042-boundary-districts-get-their-own-shortlist-quota.md) ／ #513、#529 ／ `src/lib/osm/importFeatures.ts`、`src/lib/osm/sightScores.ts`、`src/lib/osm/placeTypes.ts`
