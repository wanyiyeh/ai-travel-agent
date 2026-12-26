# 資料來源

網站用到的外部資料：從哪裡來、在哪裡用、條款限制、要不要付費、怎麼標示出處。主機與資料庫（Vercel、Neon）見 [deploy.md](deploy.md)。

## 執行時呼叫的服務

| 來源                                | 提供什麼                                                                                                             | 程式碼                                                                                                                                                                                                   | 費用                                 | 條款與出處                                                                                                                                                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Google Places API (New)、Routes API | 景點、餐廳、住宿、城市中心、路線時間                                                                                 | 全部經過 `src/lib/googleFetch.ts`                                                                                                                                                                        | 付費（量測見 [runbook](runbook.md)） | 只能存 place ID 與 30 天內的座標（[ADR-0004](adr/0004-google-maps-content-storage.md)）；不放進 LLM 輸入（[ADR-0008](adr/0008-no-google-content-in-llm-input.md)）；畫面標示見 `.claude/rules/google-places.md`                |
| Claude API（Anthropic）             | 規劃城市與天數、移動日交通、季節亮點等清單、寫行程文案                                                               | 全部經過 `src/lib/llm.ts`（[ADR-0012](adr/0012-llm-provider-claude.md)）                                                                                                                                 | 付費（量測見 [runbook](runbook.md)） | 不送使用者的 email 或名字（見隱私權頁）；請求帶來的值只放 user 訊息（`CLAUDE.md` R7）                                                                                                                                          |
| Open-Meteo                          | 去年同月的天氣，判斷海灘、滑雪是否合適                                                                               | `src/lib/climate.ts`                                                                                                                                                                                     | 免費，僅限非商業使用                 | CC BY 4.0：顯示資料的地方旁邊要有連結、附授權、說明有改過。行程有天氣提醒時，行程卡最下面放「Weather data by Open-Meteo.com」（`src/components/DataSourceCredits.tsx`）；隱私權頁的「資料來源」段落另列 ERA5（Copernicus）來源 |
| ExchangeRate-API（open.er-api.com） | 每日匯率，換算費用估算                                                                                               | `src/lib/exchangeRate.ts`                                                                                                                                                                                | 免費                                 | 免費版（open access）要求在使用匯率的頁面放「Rates By Exchange Rate API」連結，可低調配合版面；不可轉散布資料。放在行程頁的花費預估下方（`src/components/DataSourceCredits.tsx`）與隱私權頁                                    |
| OpenStreetMap（經 R2 的地點檔）     | 日韓 OSM 行程的景點、餐廳、住宿、車站（`OSM_PUBLIC_COUNTRIES` 的國家對所有人開啟，`OSM_PLACE_COUNTRIES` 只對管理者） | `src/lib/osm/`；地點檔與介紹檔放 Cloudflare R2（`src/lib/osm/r2.ts`，[ADR-0021](adr/0021-osm-places-as-country-files-on-r2.md)、[ADR-0029](adr/0029-r2-reads-with-aws4fetch-and-a-current-manifest.md)） | 免費；R2 預期在免費額度內            | ODbL：可以儲存、給 LLM 讀；畫面標示「© OpenStreetMap contributors」（`src/components/PlaceAttribution.tsx`）；隱私權頁說明 OSM 與機器翻譯。運作方式見 [OpenStreetMap 行程](features/osm-trips.md)                              |
| OpenFreeMap                         | OSM 行程地圖的底圖：樣式、圖磚、字型、圖示；由使用者的瀏覽器直接載入                                                 | `src/lib/osm/mapStyle.ts`（[ADR-0050](adr/0050-maplibre-openfreemap-for-osm-trip-maps.md)）                                                                                                              | 免費，不需要金鑰；不保證服務         | 地圖上要顯示 OpenMapTiles 與 OpenStreetMap 的出處（MapLibre 自動顯示，OpenFreeMap 也一起標）；隱私權頁說明對方會收到 IP 與地圖範圍                                                                                             |

## 評估過、正式流程還沒使用的來源

[ADR-0020](adr/0020-osm-by-country-after-quality-gate.md) 的方向是依國家整套換成開放資料。東京、首爾的品質關卡已通過（[PLAN-009](plans/PLAN-009-osm-quality-gate.md)，結論與數字在 #454）；OpenStreetMap 與 Wikidata 已用於日韓的 OSM 行程（上表），下表其餘來源還沒使用。條款是我們自己的解讀，不是法律意見；逐項整理在 PR #452 的留言。

| 來源                                       | 可能的用途                                           | 授權與限制                                                                                                                              |
| ------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| OpenStreetMap                              | 景點、餐廳、車站、住宿                               | ODbL：可以儲存，沒有禁止給 LLM 讀；畫面要標示「© OpenStreetMap contributors」；跟自己的資料分開存，避免相同方式分享的義務擴及自己的資料 |
| Wikidata                                   | 景點熱門度（維基百科語言版本數）                     | CC0：沒有限制                                                                                                                           |
| Geofabrik（OpenStreetMap 的國家檔案）      | 依國家下載 OSM 資料                                  | 資料本身是 ODbL；日本、韓國匯入本機 Postgres 共 156 MB（韓國 44 MB），依檔案大小推估個別國家不準，加國家要實際匯入量（#455）            |
| Foursquare Open Source Places              | 補餐廳，尚未測試                                     | Apache 2.0：可以儲存、給 LLM 讀；要保留授權聲明，下載要申請 token                                                                       |
| Protomaps                                  | 自己放的地圖圖磚，OpenFreeMap 不穩時改用（ADR-0050） | 資料是 ODbL，要標示出處                                                                                                                 |
| Agoda、Booking.com、Klook、KKday、Trip.com | 住宿與活動的聯盟連結                                 | 個人網站拿不到資料 API；內容不存、不給 LLM 讀                                                                                           |

評估程式在 `src/lib/experimental/`、`scripts/eval-place-sources.ts` 與 `scripts/osm-*.ts`（用法見 README），正式路徑不引用。

## 產生資料檔用的來源

由 `npm run build-airports`（`scripts/build-airports.ts`）下載、合併成 `src/data/airports.generated.json` 與 `countries.generated.json` 並提交進 git，網站執行時不連這些來源（[ADR-0011](adr/0011-airport-data-from-open-sources.md)）。更新步驟見 [runbook](runbook.md#更新機場與國家資料)。

| 來源                                                                 | 提供什麼                                                                                | 授權         | 出處                                                                 |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------- |
| [OurAirports](https://ourairports.com/data/)                         | 有定期航班的大型與中型機場、IATA 代碼、機場座標                                         | 公有領域     | 不需要，仍列在隱私權頁                                               |
| [Wikidata](https://www.wikidata.org/)（SPARQL）                      | 機場服務的城市、繁中與英文城市名、城市座標、國家、貨幣、國家中文名                      | CC0          | 不需要，仍列在隱私權頁                                               |
| [世界銀行 World Development Indicators](https://data.worldbank.org/) | 購買力平價換算係數（`PA.NUS.PPP`）與官方匯率（`PA.NUS.FCRF`），兩者的比例是各國物價水準 | CC BY 4.0    | 隱私權頁的「資料來源」段落（`src/app/privacy/page.tsx`），頁尾有連結 |
| [Wikivoyage](https://en.wikivoyage.org/) 英文版                      | 日韓的國家與城市條目，給聊天回答旅遊知識（PLAN-014）                                    | CC BY-SA 4.0 | 回答附條目連結與授權；隱私權頁（ADR-0044）                           |

人工清單 `src/lib/airports.ts` 的城市名與座標優先於生成資料，見 [機場](features/airports.md)。
