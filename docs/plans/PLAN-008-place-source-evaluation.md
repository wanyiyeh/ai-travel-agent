---
status: done # draft | approved | in-progress | done
branch: plan-008-place-source-evaluation
issue: 444 # 父 issue 編號，approved 後填寫
created: 2026-12-13
---

# PLAN-008：評估換掉 Google 地點資料與地圖

## 目標

Google Maps Platform 是目前最大的花費來源（每日 US$3 的上限只夠約 7 次生成，#255），條款也讓設計變複雜：名稱與地址不能存（ADR-0004）、Google 內容不能給 LLM 讀（ADR-0008）、座標 30 天要刪（ADR-0006）。後者也決定了聊天助理的旅遊知識（#363、#364）能怎麼做。

這份計畫只做**評估**，產出一份有數據的 ADR，決定要不要換、換哪幾塊（#227）。條款規定 Google 的地點資料與交通時間不能顯示在非 Google 的地圖上，所以地點、交通時間、地圖要一起評估。

## 非目標

- 不改正式的生成流程、畫面與資料庫結構；試做的程式只在 `scripts/` 與實驗用的模組，正式路徑不 import
- 不串接訂房平台的 API，只整理文件與條款
- 不訂閱任何付費方案；需要註冊帳號或金鑰的來源（Foursquare Places API 等）先不用，等 OpenStreetMap 的結果出來再決定
- 不決定聊天旅遊知識的做法（ADR 定案後另寫計畫）

## 驗收條件

- 東京、首爾、台北各跑一次比較，同樣的城市中心與類別，Google 與 OpenStreetMap 各取一份候選池，報告：
  - 候選數量（景點、餐廳、咖啡、車站）
  - 必去清單的命中率：每個城市一份我們自己寫的 10～15 個代表景點（例如東京的淺草寺、明治神宮），看各自有沒有出現在候選裡
  - 中文名稱（`name:zh`、`name:zh-Hant`）、營業時間、網站、類別的覆蓋率
  - 熱門度的替代訊號：OpenStreetMap 的 `wikidata` 對應的維基百科語言版本數，與 Google 評論數的排序相關性
  - 能不能對上 Google place ID（用名稱與座標比對的成功率），換來源時既有行程怎麼辦
- 地圖與交通時間的整理：圖磚來源（MapLibre + OpenFreeMap、MapTiler、Protomaps 等）的費用、中文標示、用量上限；交通時間的開放方案（OSRM 只有開車、步行、腳踏車；大眾運輸要 OpenTripPlanner 加 GTFS），以及現有的估算（`src/lib/transitEstimate.ts`）能補到哪裡
- 住宿：Agoda、Booking.com、Klook、KKday 合作夥伴方案的資料內容、能不能存、能不能給 LLM 讀、佣金與申請條件
- 條款：OpenStreetMap（ODbL）、Wikidata（CC0）、Foursquare Open Source Places（Apache 2.0）與上面各家的儲存、LLM 輸入、出處標示規定
- ADR 草稿：依數據建議「維持 Google／部分換／整套換」，列出成本估算與後續要開的 issue；使用者確認後定案

## 邊界情況

- Overpass API 逾時或回 429：退避重試，最後失敗就記成「失敗」，不當成「沒有結果」（同 `.claude/rules/google-places.md` 的「失敗不記」）
- 城市中心沒有對應的 OpenStreetMap 範圍（小城市、跨行政區）：用跟 Google 相同的中心與半徑，不用行政區邊界
- 名稱只有當地語言（韓文、日文）：如實記錄覆蓋率，不在評估裡翻譯
- 同一地點在 OpenStreetMap 有點與面兩筆：用 `nwr` 查詢、以 OSM ID 去重
- 公開服務的使用規範：Overpass、Nominatim、Wikidata 每秒請求數有限制，腳本照規範限速，User-Agent 用通用名稱，不帶使用者或專案的個人資料

## 成本

- Google（對照組，付費，執行前先問）：每個城市一份候選池，Nearby Search 約 5～10 次、Text Search 數次，三個城市合計約 US$1～1.5；名稱比對要 Place Details 時另計，預估在 US$0.5 以內
- Claude：不需要（只比到候選池，不跑完整生成）
- OpenStreetMap（Overpass）、Wikidata、Nominatim：免費，有速率限制
- 地圖、住宿、條款：只查文件，不花錢

## 設計摘要

```mermaid
flowchart LR
  A[城市中心與類別<br/>東京、首爾、台北] --> G[Google 候選池<br/>現有 PlaceSource，付費]
  A --> O[OpenStreetMap 候選池<br/>Overpass，實驗模組]
  O --> W[Wikidata 語言版本數<br/>熱門度訊號]
  G --> C[比較腳本<br/>scripts/eval-place-sources.ts]
  O --> C
  W --> C
  C --> R[報告：數量、命中率、覆蓋率、相關性]
  R --> D[ADR 草稿]
```

- 實驗模組實作既有的 `PlaceSource` 介面（`src/lib/fetchCityRestaurants.ts`），之後若決定要換，候選池只要換這一處；這次不接到 `placeSource`
- 類別對照：Google 的 place type 對應到 OpenStreetMap 的 tag（`tourism=attraction`、`amenity=restaurant`、`amenity=cafe`、`railway=station` 等），對照表寫成具名常數
- Google 對照組沿用現有的查詢函式，經過 `googleFetch.ts`；結果只在記憶體裡比較，不寫進資料庫、不存檔（ADR-0004），報告只放統計數字
- 必去清單是我們自己的文字，放在腳本裡
- 腳本的單元測試用假的 fetch，網域判斷照 R6

## 任務拆解

1. （#445）OpenStreetMap 候選池的實驗模組（Overpass 查詢、類別對照、去重、限速與重試），附單元測試
2. （#446）Wikidata 熱門度訊號（`wikidata` 標籤 → 維基百科語言版本數），附單元測試
3. （#447）比較腳本 `scripts/eval-place-sources.ts`：先只跑 OpenStreetMap（免費），使用者同意後再跑 Google 對照組，輸出三個城市的報告
4. （#448）地圖圖磚與交通時間的整理（文件調查）
5. （#449）訂房平台合作夥伴方案的整理（文件調查）
6. （#450）各來源的條款整理：儲存、LLM 輸入、出處標示（文件調查）
7. （#451）ADR 草稿：建議、成本估算、後續 issue；OpenStreetMap 不夠時，再提是否加 Foursquare

## 完成後遷移清單

- [ ] ADR：[ADR-0020](../adr/0020-osm-by-country-after-quality-gate.md)（評估結果與決定）
- [ ] `docs/data-sources.md`：評估過的來源與條款摘要
- [ ] `README.md`：新腳本的說明
- [ ] 依決定另開計畫或 issue（換來源、聊天旅遊知識）：品質關卡 #454
