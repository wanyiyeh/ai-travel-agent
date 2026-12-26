---
status: in-progress # draft | approved | in-progress | done
branch: plan-016-osm-new-countries
issue: 599
created: 2026-12-26
---

# PLAN-016：從熱門城市開始，把 OSM 行程擴到新國家

## 目標

讓日韓以外的行程也能用 OpenStreetMap 產生，不付 Google 費用。先做一個國家的熱門城市，知名地點的中文名稱與介紹由 Claude Code session 寫。取捨見 [ADR-0051](../adr/0051-session-names-and-describes-popular-osm-sights.md)。

國家順序（使用者 2026-12-26 確認）：

1. **泰國**：曼谷、清邁、清萊、普吉、芭達雅、大城、華欣、蘇梅島、喀比
2. 越南
3. 新加坡、馬來西亞（Geofabrik 是同一個檔，要先能依國界切開）
4. 歐洲，一次一國（檔案是東南亞國家的數倍，要先確認本機處理與伺服器記憶體）

這份計畫只做到第一個國家上線給管理者試用，其他國家用同一套工具另開 issue。

## 非目標

- 不翻一般餐廳、住宿與熱門城市以外的地點
- 不改日韓的譯名與介紹，不處理 `osm-translate` 換模型（#565）
- 不用 session 做景點評分
- 不對一般使用者開放（`OSM_PUBLIC_COUNTRIES` 由使用者另外決定）
- 不做新國家的聊天旅遊知識（Wikivoyage 知識檔目前只有日韓）

## 驗收條件

- `npm run osm-import -- th` 下載並匯入泰國，日韓的資料不變
- 名稱匯出只含熱門城市範圍內的知名地點，寫之前先印出數量
- 名稱匯入會退回並印出原因：編號不在清單、原文名稱已改變、含簡體字、殘留原文文字（假名、韓文、泰文）；空白代表 session 看過但沒把握，記下來不再匯出
- 泰國沒寫到或沒把握的地點顯示英文名，沒有英文名才顯示原文；日韓的顯示不變
- 新國家只翻知名地點也能通過打包檢查；日韓的檢查標準與輸出不變，有單元測試
- 泰國熱門城市有景點評分；該有介紹的地點中，熱門城市範圍內的都有介紹
- 曼谷、清邁各試排一份行程，使用者依 ADR-0020 的三項標準看過
- 名稱與介紹的匯出、匯入不需要任何 API key

## 邊界情況

- 熱門城市在 OSM 裡用別的名稱或找不到：印出來並停止，不默默略過
- 有現成的中文名：照用，只改成繁體、去掉括號註記、車站補「站」字（使用者 2026-12-26 看過曼谷第一批後決定）；沒有現成名稱的才由 session 寫
- 曼谷有維基條目的多半是地方小寺廟：門檻另外提高（`src/lib/experimental/nameBatches.ts` 的 `MIN_SITELINKS`）
- 範圍內的知名地點太多：可以只匯出一個城市，分次寫
- 匯出後重新匯入 OSM，名稱變了：退回該筆，下次重新匯出
- 同名的連鎖店：沿用 `harmonizeChainNames`
- 地點檔太大：打包後記錄大小與載入時間，跟日本的檔比較

## 成本

- 下載、匯入、名稱、介紹、打包、上傳：不呼叫付費 API。session 寫作用方案用量。
- 景點評分：泰國 9 個城市，每城市最多 2 次（含夜間判斷），約 18 次 Claude 呼叫，依 #579 的實際花費約 US$0.05。**跑之前先問（R1）**。
- 試排行程：Google 用假的，Claude 是真的，至少 2 份。**跑之前先問（R1）**。

## 設計摘要

```mermaid
flowchart LR
  I[osm-import 下載匯入] --> W[osm-names wikidata<br/>知名度與現成中文名]
  W --> E[名稱匯出<br/>熱門城市的知名地點]
  E --> S1[session 寫名稱]
  S1 --> M[名稱匯入與檢查]
  M --> P[osm-package 打包]
  P --> C[osm-score 評分<br/>API，先問]
  C --> D[osm-describe 匯出]
  D --> S2[session 寫介紹]
  S2 --> U[匯入、看過、上傳]
```

- **國家設定**：`scripts/osm-import.ts` 的 `EXTRACTS` 加泰國；`SCORED_CITIES` 加泰國的熱門城市。
- **名稱匯出與匯入**：`scripts/osm-names.ts` 加匯出批次與匯入兩個子指令，格式比照 `scripts/osm-describe.ts` 的 `--export`、`--import`（每批一個 `.md`、回覆同名 `.json`、另存匯出時的原文名稱）。純函式放在 `src/lib/osm/`。地點清單用 `wrapUntrusted` 包起來，只當資料讀。
- **譯名檔**：沿用現有欄位（`TRANSLATION_COLUMNS`），存在 `.cache/osm/names/<國家>.csv`，`osm-package` 直接讀。使用者改過的標 `source=human`，匯入不覆蓋。
- **檢查**：`checkTranslations` 依國家決定要求範圍；看不懂的文字加上泰文（`UNREADABLE_NAME`、`FOREIGN_SCRIPT`）。
- **顯示名稱**：`displayNameOf`（`src/lib/osm/placeSearch.ts`）現在沒有中文名就顯示原文。改成原文含泰文時先用地點檔已有的英文名（`en`）；日韓的顯示不變。
- **介紹**：沿用 `osm-describe`，用 `--near` 逐個城市寫。

## 任務拆解

1. （#600）匯入泰國：下載設定、熱門城市清單；印出每個城市範圍內的知名地點數與可用的現成中文名數
2. （#601）名稱的匯出、匯入與檢查，以及沒有中文名時顯示英文名，含單元測試
3. （#602）session 寫泰國的名稱，先寫曼谷一批給使用者看，同意後寫其餘城市
4. （#603）打包、評分（先問），session 寫介紹
5. （#604）曼谷、清邁試排（先問），使用者依三項標準判斷；通過後上傳 R2，加進 `OSM_PLACE_COUNTRIES` 給管理者試用
6. （#605）文件：功能頁、runbook 的「加一個新國家」步驟、README 腳本表、`docs/data-sources.md`

## 完成後遷移清單

- [ ] 功能頁：`docs/features/osm-trips.md`、`docs/features/place-copy-and-meals.md`
- [ ] ADR：ADR-0051 改為 Accepted
- [ ] glossary 新詞：熱門城市（`SCORED_CITIES`）
