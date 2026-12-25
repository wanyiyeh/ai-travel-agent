# ADR-0045：RAG 的 embedding 用本機的多語開源模型，向量打包成檔案

日期：2026-12-25
狀態：Accepted

## 背景

[PLAN-014](../plans/PLAN-014-rag-knowledge-and-place-search.md) 要用中文問題找英文 Wikivoyage 段落（[ADR-0044](0044-wikivoyage-as-chat-travel-knowledge-source.md)），也要用自然語言搜尋 OSM 地點。計畫列了三個候選：A 外部 embedding API（Voyage）、B 開源多語模型（transformers.js）、C 不用向量（BM25）。`npm run rag-eval`（`scripts/rag-eval.ts`，題組在 `scripts/rag-eval/`）在 2026-12-25 比較了 B、C 與一個假的雜湊 embedding。A 沒有跑：B 的品質已經夠用，使用者決定不多接一個外部服務。

| 題組               | 指標               | BM25         | 雜湊         | 本機模型         |
| ------------------ | ------------------ | ------------ | ------------ | ---------------- |
| 知識（日本 32 題） | hit@5 ／ MRR       | 0.56 ／ 0.36 | 0.44 ／ 0.28 | **0.94 ／ 0.87** |
| 知識（韓國 15 題） | hit@5 ／ MRR       | 0.33 ／ 0.16 | 0.40 ／ 0.33 | **1.00 ／ 0.92** |
| 地點（日本 20 題） | precision@5 ／ MRR | 0.54 ／ 0.73 | 0.42 ／ 0.62 | **0.69 ／ 0.78** |
| 地點（韓國 10 題） | precision@5 ／ MRR | 0.52 ／ 0.62 | 0.30 ／ 0.50 | **0.70 ／ 0.80** |

本機模型是 `Xenova/multilingual-e5-small` 的 q8 量化版，在使用者的 Windows 筆電上每次查詢約 8～30 ms。題目數少，只能看大方向。知識題沒答對的 2 題，一題是標註問題、一題是機場交通寫在我們沒抓的機場條目；地點題沒答對的多半是資料本身沒有標記（素食、市場）或評估只取市中心附近的地點。

## 決策

1. **embedding 用 `multilingual-e5-small`（q8），透過 `@huggingface/transformers` 在我們自己的程式裡算**：離線建索引時算段落與地點，聊天時算旅客的問題。依 e5 的用法，問題加 `query: `、段落加 `passage: `。`@huggingface/transformers` 成為正式相依套件。
2. **向量打包成檔案，不用 pgvector**：沿用 `src/lib/rag/vectorIndex.ts` 的格式，依國家一個檔，跟地點檔一樣放 R2（[ADR-0021](0021-osm-places-as-country-files-on-r2.md)、[ADR-0029](0029-r2-reads-with-aws4fetch-and-a-current-manifest.md)），伺服器載入後在記憶體算餘弦相似度。日韓的量是數千段知識、約一萬多個地點，記憶體放得下，也不需要 migration（避開 `CLAUDE.md` R10 的部署風險）。
3. **索引綁定模型與資料版本**：索引記 embedder id 與來源版本，載入時不符就拒絕（`assertIndexMatches`）；換模型或換資料就全部重建。
4. **相關度門檻依模型設定**：本機模型的門檻在 #550 用題組校準，寫在 `src/lib/rag/retrieve.ts` 的 `MIN_SIMILARITY`。
5. **假的雜湊 embedding 留給測試與 `MOCK_AI`**：單元與整合測試不載模型。

## 上線前要確認

本機模型能不能在 Vercel 上跑，還沒驗證，這是這個決策最大的風險：

- **大小**：模型檔加上 onnxruntime 的原生程式，可能超過 Vercel 函式的大小上限。不行的話，模型改成從 R2 下載到暫存目錄，不打包進函式。
- **冷啟動與記憶體**：每次冷啟動要載入模型，可能多數秒；函式的記憶體要夠。
- **Windows 開發機**：原生 onnxruntime 要較新的 Visual C++ 執行環境，舊版會直接崩潰（`0xC0000005`），README 要寫。

以上在接上聊天之前（#551），用 Vercel 的預覽部署實測。超出上限或冷啟動太慢時，改用 Voyage：`src/lib/rag/embed.ts` 已經有 `voyageEmbedder`，只要換 `RAG_EMBEDDER` 並重建索引，屆時另寫 ADR 取代本篇。

### Vercel 實測（2026-12-25，#562）

用暫時的測試路由在預覽部署量測，結論是**維持本機模型**：

| 項目                     | 結果                                                                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 函式大小                 | 約 128 MB，在上限內。onnxruntime 由 transformers.js 用 `createRequire` 載入，檔案追蹤抓不到，要在 `next.config.ts` 的 `outputFileTracingIncludes` 列出（只帶 Linux x64 的原生程式） |
| 冷啟動（下載加載入模型） | 約 6 秒                                                                                                                                                                             |
| 熱的查詢                 | 約 7～15 ms                                                                                                                                                                         |
| 記憶體                   | 約 470～580 MB                                                                                                                                                                      |

- 模型維持執行時從 Hugging Face 下載到 `/tmp`（Vercel 上唯一可寫的地方），不放 R2：冷啟動的時間主要是載入，換下載來源省不了多少。
- 6 秒的冷啟動用**暖機**遮住：打開聊天面板時先送一個請求讓伺服器載入模型；使用者送出訊息時模型還沒好，那則就不檢索、照原本的方式回答，不讓使用者等（#551）。

## 考慮過的替代方案

- **Voyage（A）**：跨語言品質通常最好、伺服器不用載模型，價格也低；但多一個外部服務與金鑰、每則訊息多一次網路往返。本機模型已達到需要的品質，先不接；它是上面的退路。
- **BM25 或 Postgres 全文檢索（C）**：免費、最簡單，但中文問題對英文段落幾乎找不到（韓國知識題 hit@5 只有 0.33）。
- **較大的多語模型（e5-base、bge-m3）**：可能更準，但檔案與記憶體大好幾倍，讓上線的風險更大；e5-small 的分數已經夠用。
- **pgvector**：資料量大時省記憶體，但要 migration、Prisma 要用原生 SQL；日韓的量用檔案就夠，之後資料量變大再評估。

## 後果

- 不用付 embedding 費用，也沒有第三方會收到旅客的問題。
- 伺服器多一個約百 MB 的模型與原生相依套件，部署與冷啟動要多注意。
- 地點搜尋的品質主要受限於地點資料（多數地點只有名稱和種類），換模型改善有限；#552 要先讓地點的文字更完整。
- `npm run rag-eval` 留著，換模型或加國家時重跑比較。

## 相關

[PLAN-014](../plans/PLAN-014-rag-knowledge-and-place-search.md)、#545、#546、#549、#550；`src/lib/rag/embed.ts`、`src/lib/rag/vectorIndex.ts`、`src/lib/rag/retrieve.ts`、`scripts/rag-eval.ts`
