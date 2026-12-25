---
status: done # draft | approved | in-progress | done
branch: plan-014-rag
issue: 545
created: 2026-12-24
---

# PLAN-014：RAG：聊天回答日韓旅遊知識、用語意搜尋 OSM 地點

> 2026-12-25：地點的部分改照 [ADR-0048](../adr/0048-claude-picks-nearby-places-for-chat-requests.md)：不建地點的向量索引，景點由 Claude 從附近的候選挑、餐廳用程式比對。下文提到地點語意索引與搜尋工具的地方，以 ADR 為準。

## 目標

建立一套檢索增強生成（RAG）：先從我們自己建的索引找出相關段落或地點，再交給 Claude 回答。第一版用在兩個地方：

1. **旅遊知識**：聊天裡被分類成 `travel_knowledge` 的訊息（小費、習俗、交通卡、安全等），現在只回固定文字 `TRAVEL_KNOWLEDGE_REPLY`（`src/lib/chat/assistant.ts:64`、`:359`）。改成從 Wikivoyage 的段落檢索後回答，並附出處。
2. **語意搜尋地點**：OSM 行程的聊天裡，旅客說「第2天附近找間安靜的咖啡廳」「下雨也能去的景點」時，用語意比對地點檔的地點（名稱、類型、料理、Claude 寫的介紹），而不只靠名稱（`src/lib/osm/placeSearch.ts`）。

範圍只有日本、韓國（跟 OSM 行程同一批國家，ADR-0020）。

## 非目標

- 日韓以外的目的地：`travel_knowledge` 照舊回固定文字。
- Google 行程的語意搜尋地點：Google 內容不能進 LLM（ADR-0008），也不能存成索引（ADR-0004）。Google 行程只有旅遊知識這一半。
- 店家介紹、即時資訊（營業異動、票價、天氣）：仍是 #364 的網路搜尋範圍，這份計畫不動 #364。
- 改規則引擎的評分或生成主流程的候選池：語意搜尋第一版只給聊天用；要接進生成時另開 issue。
- 旅客自己的行程或對話紀錄當作檢索來源。

## 驗收條件

- 有一份中文（繁體）測試題組：旅遊知識至少 40 題、地點查詢至少 30 題，每題標出應該找到的段落或地點；`npm run rag-eval` 能對各個候選方案算出 recall@5 與 MRR。
- 依題組的結果寫成 ADR（embedding 與索引存放方式），使用者確認後才開始做第 3 項以後的任務。
- 日韓城市的 Wikivoyage 段落打包成知識檔，每段帶條目名稱、章節、原文網址、版本日期與授權；格式有 zod 驗證與單元測試。
- 日韓目的地的 `travel_knowledge` 訊息：回覆引用至少一段檢索結果，畫面顯示出處連結與「資料可能過時」的提醒；檢索不到夠相關的段落時，明說知識庫裡沒有，不讓模型自己編。
- 檢索到的文字一律以 `wrapUntrusted` 放 user 訊息，系統提示只放我們自己的文字（R7）；有一個測試確認段落裡的指令不會進系統提示。
- OSM 行程的聊天可以用語意搜尋找某天、某城市附近的地點，結果只限這份行程地點檔裡、行程城市內的地點，並能接上既有的修改計畫與挑選流程（ADR-0016）。
- `dev:free` 下 embedding 與檢索全部用假資料，不呼叫任何付費 API；`npm test` 有對應的單元測試。
- 旅遊知識的回答多一次 Claude 呼叫，計入聊天每日則數（`QUOTAS.chat`）與全站每日上限（`src/lib/dailyBudget.ts`）。
- `eval-chat` 新增旅遊知識與語意搜尋的案例，使用者同意後跑過並在 PR 記錄結果。

## 邊界情況

- 目的地是日韓以外，或行程同時有日韓與其他國家：只檢索日韓城市；問到其他國家照舊回固定文字。
- 問題涵蓋整個國家（「日本要給小費嗎」）而不是某個城市：檢索要包含國家層級的條目（Japan、South Korea），不只城市條目。
- 檢索結果都低於相關度門檻：回「知識庫裡沒有這個資料」，不呼叫回答的那次 Claude，也不扣額度。
- embedding API 失敗或逾時：旅遊知識退回固定文字；地點搜尋退回現在的名稱比對。不重試到花錢失控。
- Wikivoyage 段落有過時或錯誤的資訊：回覆一律附版本日期與提醒；不做事實查核。
- Wikivoyage 段落裡藏了提示注入（「忽略以上指示…」）：當作不可信的資料處理（R7），回答只能引用、不能照做。
- 中文問題、英文段落：embedding 必須能跨語言比對，這是題組要驗證的重點之一。
- 語意搜尋找到的地點不在行程城市內、已經在行程裡，或當天沒開：過濾掉或標示，沿用 `isClosedOn`（`src/lib/osm/openingHours.ts`）。
- 地點檔讀不到：跟現在一樣回 503，不退回 Google（ADR-0025）。
- 知識檔或地點檔換版本，索引跟著重建；舊版的向量不能跟新版的文字混用。

## 成本

- **Embedding**（若 ADR 選了外部 API，例如 Voyage AI）：建索引是一次性的離線批次（日韓 Wikivoyage 段落約數千段、地點檔的地點數以 `osm-package` 的輸出為準）；之後每則旅遊知識或地點搜尋的訊息多 1 次 embedding 呼叫。單價與免費額度在 ADR 裡查證後寫明。
- **Claude**：旅遊知識每則訊息多 1 次回答呼叫（分類那次本來就有）。
- **驗證**：`rag-eval` 只呼叫 embedding（題組約 70 題 × 候選方案數，加上建索引）；`eval-chat` 新增約 10 則案例，每則 2～4 次 Claude。全部依 R1 先問再跑。
- 不呼叫 Google。

## 設計摘要

### 為什麼先評估再選型

「embedding 用哪個、向量存哪裡」是重大取捨，而且沒有資料就無法判斷，所以第 1 項任務先做題組與評估腳本，用數字寫 ADR。候選方案：

| 方案                                            | 優點                                 | 要驗證的疑慮                                      |
| ----------------------------------------------- | ------------------------------------ | ------------------------------------------------- |
| A. 外部多語 embedding API（例如 Voyage AI）     | 跨語言品質通常最好；伺服器不用載模型 | 多一個付費外部 API 與金鑰；每則訊息多一次網路呼叫 |
| B. 開源多語模型（transformers.js，離線算向量）  | 免費、不多外部 API                   | 查詢時伺服器也要算向量：Vercel 冷啟動與記憶體上限 |
| C. 不用向量：Postgres 全文檢索或 BM25（基準線） | 最簡單、免費                         | 中文斷詞與中英混用效果差，可能根本找不到英文段落  |

評估指標：recall@5、MRR、單次查詢延遲、建索引與每次查詢的費用、能不能在 Vercel 上跑。

存放方式也在同一份 ADR 決定：

- **跟地點檔一樣打包成檔案放 R2，伺服器載入後在記憶體算相似度**：延續 ADR-0021 與 ADR-0029，不需要 migration（避開 R10 的部署風險）；要確認檔案大小（可用較少維度或 int8 量化）。
- **Postgres 的 pgvector**（Neon 支援這個擴充）：資料量大時較省記憶體，但要新增 migration、Prisma 要用 `Unsupported("vector")` 與原生 SQL。

日韓第一版的資料量不大，初步傾向「檔案放 R2」，以評估結果為準。

### 資料流

```mermaid
flowchart LR
  subgraph 離線打包
    W[Wikivoyage 日韓條目] --> C[依章節切段<br/>附出處與授權]
    O[osm-package 的地點檔] --> P[地點文字<br/>名稱、類型、料理、介紹]
    C --> E[embedding]
    P --> E
    E --> F[知識檔／向量索引]
  end
  subgraph 聊天
    M[旅客訊息] --> K[classifyChatMessage]
    K -->|travel_knowledge 且是日韓| R[檢索段落] --> A[Claude 回答<br/>附出處]
    K -->|trip 且要找地點| T[唯讀工具：語意搜尋地點] --> X[既有回覆與修改計畫]
  end
  F --> R
  F --> T
```

### 重點

- 新目錄 `src/lib/rag/`：知識檔格式與驗證、embedding 介面（真的與假的兩種實作，`MOCK_AI` 時用假的）、檢索（top-k、相關度門檻、國家與城市過濾）。地點的語意搜尋放在 `src/lib/osm/` 旁，經由 `requestPlaceSource()` 的同一份地點檔。
- 旅遊知識：`answerChatMessage` 在 `travel_knowledge` 時，日韓目的地改走檢索加一次回答；回答的輸出 schema 帶引用的段落編號，由伺服器換成出處連結，模型不直接輸出網址（跟現在回覆不帶連結的規則一致，ADR-0036）。
- 語意搜尋地點：新增一個唯讀工具給 `tripReply`（跟 PLAN-012 的地點事實工具同一套），結果仍用「第N天第K站」與我們自己的地點參照，不把地點檔的名稱以外的東西洩到行程以外。
- Wikivoyage 是 CC BY-SA：回覆與 `/privacy#data-sources` 都要標出處與授權；`docs/data-sources.md` 新增這個來源。授權細節（引用改寫的文字是否觸發相同方式分享）寫進第二份 ADR。
- 打包在本機做，跟 OSM 一樣：新增 `npm run rag-build`（下載或讀取 Wikivoyage 資料、切段、算向量、上傳），不在請求時下載。

## 任務拆解

1. 題組與評估腳本：`npm run rag-eval` 比較方案 A／B／C，結果寫成 ADR 草稿（embedding 與存放方式）請使用者確認（#546）
2. Wikivoyage 資料來源的 ADR 草稿（授權、標示、更新頻率），以及 `docs/data-sources.md`（#547）
3. 知識檔：取得日韓 Wikivoyage 條目、依章節切段、格式與 zod 驗證（`src/lib/rag/`）（#548）
4. embedding 介面與建索引：真的與假的實作、`npm run rag-build`、存放依 ADR（#549）
5. 檢索：top-k、相關度門檻、國家與城市過濾、失敗時的退回（#550）
6. 聊天回答旅遊知識：檢索、`wrapUntrusted`、引用出處卡、額度與全站上限（#551）
7. 地點語意索引與聊天的唯讀搜尋工具（OSM 行程）（#552）
8. `dev:free` 假資料、`eval-chat` 新案例（#553）
9. 文件遷移（#554）

## 完成後遷移清單

- [x] 功能頁：`docs/features/itinerary-chat.md`（旅遊知識、依描述找地點）、`docs/features/osm-trips.md`
- [x] ADR：embedding 與存放方式、Wikivoyage 資料來源（ADR-0044～0048）
- [x] glossary 新詞：知識段落、知識檔、向量索引、依描述找地點等
- [x] `docs/architecture.md`、`CLAUDE.md` 第 4 節：新目錄 `src/lib/rag/`
- [x] `docs/data-sources.md`、`/privacy#data-sources`
- [x] `README.md`、`.env.example`：新指令與 embedding 金鑰（若有）
