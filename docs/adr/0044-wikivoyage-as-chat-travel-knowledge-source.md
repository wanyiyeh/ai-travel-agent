# ADR-0044：聊天的旅遊知識來自英文 Wikivoyage，回答附出處與授權

日期：2026-12-25
狀態：Proposed

## 背景

聊天被分類成 `travel_knowledge` 的訊息（小費、交通卡、禮儀、安全）現在只回固定文字（`src/lib/chat/assistant.ts` 的 `TRAVEL_KNOWLEDGE_REPLY`）。[PLAN-014](../plans/PLAN-014-rag-knowledge-and-place-search.md) 要讓它先檢索、再回答，所以需要一份可以存、可以給 LLM 讀、可以引用的旅遊知識來源。限制：

- Google 的內容不能進 LLM（[ADR-0008](0008-no-google-content-in-llm-input.md)），也不能存（[ADR-0004](0004-google-maps-content-storage.md)）。
- 回答要附出處，旅客才能自己確認；資訊會過時，要看得出是哪一版。
- 第一版只做日本、韓國，跟 OSM 行程同一批國家（[ADR-0020](0020-osm-by-country-after-quality-gate.md)）。

## 決策

1. **來源是英文 Wikivoyage**（CC BY-SA 4.0）：每個國家條目（Japan、South Korea）加上 OSM 地點檔裡人口夠多的城市條目（`MIN_CITY_POPULATION`，`src/lib/rag/wikivoyageArticles.ts`）。城市條目要有自己的座標，且離地點檔的城市不超過 `GEO_MATCH_KM`，避免同名的別處。
2. **只留回答問題用的章節**（`KNOWLEDGE_SECTIONS`，`src/lib/rag/knowledgeFile.ts`）：Understand、Get in、Get around、Talk、Buy、Eat、Drink、Stay safe、Stay healthy、Respect、Connect、Cope 與條目開頭。國家條目另外保留 See、Do（`COUNTRY_ONLY_SECTIONS`）：那裡是溫泉禮儀、參拜方式這類說明文字；城市條目的 See、Do 與所有條目的 Sleep 是地點清單，不收，地點由 OSM 提供；listing 模板（一筆一家店）一律去掉，店家資訊不在範圍內（#364）。
3. **離線打包成依國家的知識檔**：`npm run rag-fetch-wikivoyage` 用 MediaWiki API 依標題批次取得、一次一個請求、中間停頓，存成 `kb-<國家>-<日期>.json.br`。每段記條目、章節路徑；每個條目記版本編號（revision）與時間。請求時不連 Wikivoyage。
4. **出處與授權**：回答的出處卡列出條目名稱與連結（`articleUrl`）、知識檔的日期、「CC BY-SA 4.0」與授權連結，並註明內容經過節錄與改寫。隱私權頁的資料來源段落加上 Wikivoyage。知識檔是 Wikivoyage 的改作，本身也以 CC BY-SA 4.0 看待：只放在我們自己的儲存空間，不跟 OSM 地點檔或其他資料合併成一個檔。
5. **更新**：跟 OSM 地點檔一樣手動重新打包，沒有排程；知識檔換版本時，向量索引一起重建（`assertIndexMatches`）。

## 考慮過的替代方案

- **中文版 Wikivoyage**：繁中讀者讀起來最直接，但日韓城市的條目少、內容短，很多城市沒有條目。多語 embedding 可以用中文問題找英文段落，這點由 #546 的評估確認。
- **Wikipedia**：內容多但偏百科，交通、禮儀、小費這類旅行實用資訊少，切段後雜訊多。
- **網路搜尋（#364 的做法）**：資訊最新，但每則訊息都要付搜尋費、來源品質不一、引用的網站條款各自不同；留給店家介紹與即時資訊。
- **自己寫的筆記**：品質可控，但要人工維護兩個國家的所有主題，量太少。
- **直接下載整份資料庫傾印（dump）**：一次拿到全部條目，但檔案大、要自己找出日韓條目；我們只需要幾十到幾百個條目，用 API 依標題取得比較簡單。

## 後果

- 回答只能跟 Wikivoyage 一樣新；畫面一律附版本日期與「資料可能過時」的提醒，不做事實查核。
- 段落是外部文字，一律當作不可信的資料：用 `wrapUntrusted` 放 user 訊息，系統提示不放（`CLAUDE.md` R7）。
- 英文段落要靠多語 embedding 才找得到中文問題，embedding 的選擇會影響這份來源能不能用（#546）。
- 授權與標示是我們自己的解讀，不是法律意見；上線前再看一次 Wikimedia 的使用條款。
- 加國家時，在 `COUNTRY_ARTICLES` 加國家條目，並確認那個國家有 OSM 地點檔（城市清單從地點檔來）。

## 相關

[PLAN-014](../plans/PLAN-014-rag-knowledge-and-place-search.md)、#545、#547、#548；[資料來源](../data-sources.md)；`src/lib/rag/wikitext.ts`、`src/lib/rag/knowledgeFile.ts`、`src/lib/rag/wikivoyageArticles.ts`、`scripts/rag-fetch-wikivoyage.ts`
