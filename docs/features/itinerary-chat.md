---
status: stable
updated: 2027-01-02
source:
  - src/lib/chat/autoPick.ts
  - src/lib/mealCandidates.ts
  - src/lib/lodgingCandidates.ts
  - src/lib/stopCandidates.ts
  - src/app/api/v1/itinerary/[id]/chat/route.ts
  - src/app/api/v1/itinerary/[id]/chat/proposals/[proposalId]/route.ts
  - src/lib/chat/conversation.ts
  - src/lib/chat/assistant.ts
  - src/lib/chat/schemas.ts
  - src/lib/chat/context.ts
  - src/lib/chat/tools.ts
  - src/lib/chat/placeFacts.ts
  - src/lib/chat/mustSee.ts
  - src/lib/chat/requestedPlaces.ts
  - src/lib/osm/wantedMeals.ts
  - src/lib/chat/knowledge.ts
  - src/lib/rag/retrieve.ts
  - src/lib/rag/knowledgeStore.ts
  - src/lib/chat/changePlan.ts
  - src/lib/llm.ts
  - src/lib/chat/proposals.ts
  - src/lib/chat/proposalRules.ts
  - src/lib/chat/restructureProposal.ts
  - src/lib/restructureItinerary.ts
  - src/lib/cityStayDays.ts
  - src/lib/chat/display.ts
  - src/lib/chat/constants.ts
  - src/lib/quota.ts
  - src/lib/mockAi.ts
  - src/components/chat/ChatPanel.tsx
  - src/components/chat/PlanSteps.tsx
  - src/components/conversation/PlaceOptions.tsx
  - src/hooks/useItineraryChat.ts
  - src/hooks/usePlanPlaces.ts
  - src/lib/tripTitle.ts
  - src/components/SortableStop.tsx
  - src/components/MealTimelineRow.tsx
  - src/components/ViewContent.tsx
adr: [4, 8, 12, 13, 14, 16, 17, 18, 36, 37, 38, 39, 44, 45, 46, 47, 48]
plan: [PLAN-004, PLAN-007, PLAN-012, PLAN-013, PLAN-014, PLAN-018]
---

# 行程聊天助理

## 一句話

行程頁右下角的「問助理」：旅客用自然語言問這趟行程，或請助理修改行程；修改一律先變成一份修改計畫，旅客按「確認」才套用。

## 流程

```mermaid
flowchart TD
  U[旅客訊息<br/>連同畫面上已顯示的名稱] --> R[POST /chat<br/>擁有權、登入、chat 額度、離題鎖]
  R --> N[伺服器把名稱換成「第N天第K站」]
  N --> C1[第一次 Claude：分類]
  C1 -->|離題| F[固定文字，不呼叫第二次]
  C1 -->|旅遊知識| K{日韓泰、已載入、<br/>找得到夠接近的段落？}
  K -->|否| F
  K -->|是| C3[第二次 Claude：只根據段落回答<br/>引用段落編號]
  C3 --> S
  C1 -->|行程相關| C2[第二次 Claude：總覽＋航班＋唯讀工具<br/>回覆、資訊卡、零或一份修改計畫]
  C2 --> S[(ChatMessage／ChatProposal)]
  F --> S
  S --> P[聊天面板：回覆、資訊卡、計畫預覽卡、提案卡]
  P -->|確認| D[POST /chat/proposals/id<br/>重新檢查是否失效]
  D -->|修改計畫| A[需要挑選的步驟自動挑<br/>整份依序套用；改城市的計畫再重新規劃<br/>一次寫入]
  D -->|一步完成的舊提案卡| A
  D -->|要挑選的舊提案卡| K[打開既有的候選清單<br/>挑完回報 picked]
  D -->|舊的重新規劃提案卡| X[顯示預覽<br/>畫面呼叫既有的 restructure 端點]
```

LLM 只看到 `src/lib/chat/context.ts` 組的摘要（日期、城市、時段、停留時間、移動日交通），看不到 Google 的地點名稱、地址或交通時間（ADR-0008）。航班（`flightSummary`：機場代碼與所在城市、日期、時間）放在 user 訊息裡。行程相關的回覆只拿到總覽（`tripOverview`），細節透過唯讀工具 `get_day`、`compare_days`（`src/lib/chat/tools.ts`）查；工具迴圈在 `src/lib/llm.ts` 的 `generateObjectWithTools`，每一輪都計入每日上限與用量（ADR-0016）。回覆用「第2天第3站」這類說法，畫面上最新一則回覆再補上名稱。

**地點事實**（[ADR-0036](../adr/0036-chat-answers-place-facts-from-osm.md)）：OSM 行程多一個唯讀工具 `get_place`（`src/lib/chat/placeFacts.ts`），查某一站、某一餐或住宿存檔時帶的介紹、料理、營業時間，並由程式用行程日期判斷那天有沒有開（`isClosedOn`），附國定假日的提醒（`HOLIDAY_NOTE`）。結果不帶名稱與網址。提示詞依請求的行程來源（`isOsmRequest()`）分兩版：OSM 版要助理只照工具結果回答、沒有的資料（地址、價格、評價）說沒有；Google 版沒有這個工具，仍請旅客點「照片與詳情」。

**旅遊知識**（PLAN-014，[ADR-0044](../adr/0044-wikivoyage-as-chat-travel-knowledge-source.md)、[ADR-0045](../adr/0045-local-multilingual-embedding-and-vector-files.md)）：`src/lib/chat/knowledge.ts` 依去回程機場決定要查哪些國家（有知識檔的是 `src/lib/rag/wikivoyageArticles.ts` 的 `COUNTRY_ARTICLES`：日本、韓國、泰國、新加坡、馬來西亞、越南、香港、澳門），在國家條目與行程城市的條目裡找最接近的段落，交給 Claude 回答。城市條目先用機場表的英文名對，再用 OSM 地點檔的城市名對（沒有英文名、原名是拉丁字母的用原名，`lookupName`）；條目名稱跟 OSM 不同的城市列在同一個檔案的 `ARTICLE_TITLES`；對不到就只查國家條目。新加坡、香港、澳門各只有一篇條目，當成國家條目。Google 行程也適用。

- 條目是英文，所以用英文查詢檢索（[ADR-0046](../adr/0046-classifier-writes-english-query-for-knowledge-search.md)）：分類那次呼叫順便輸出 `searchQuery`，接續的問題（「那大阪呢？」）依最近的對話補完整。查詢只拿去檢索，回答那次呼叫看到的仍是旅客的原文；沒有查詢時用原文檢索。
- 段落用 `wrapUntrusted` 放 user 訊息（R7）。`KnowledgeReplySchema` 只讓模型填段落編號，條目連結由程式產生。模型說段落沒有回答（`answered: false`），或沒有引用任何給它的段落，就換成「知識庫裡沒有」的固定文字，不顯示模型寫的內容：相似度門檻擋不掉所有離題問題。
- 回答這次呼叫用較強的模型（`src/lib/chat/assistant.ts` 的 `KNOWLEDGE_MODEL`），因為預設模型會把原文的意思寫反（[ADR-0047](../adr/0047-sonnet-for-travel-knowledge-answers.md)）；分類與行程回覆仍用預設模型。
- 回覆下方的出處卡列出條目連結、章節、資料日期、「可能已經過時」的提醒與授權，存在 `ChatMessage.cards` 的 `sources`。
- 暖機：打開聊天面板的 `GET /chat` 回應送出後，用 `after()` 在同一個函式裡載入模型、知識檔與地點檔（另開路由在 Vercel 上可能是另一個函式，載了也沒用）；`POST /chat` 也會開始載入，因為面板開著時可能換到新的伺服器。還沒載入好的那則不等，請旅客過幾秒再問。

助理回答時，聊天面板顯示進度（「看一下行程…」、「查第 N 天…」、「整理修改計畫…」，「找符合的地點…」，文字在 `src/lib/chat/assistant.ts` 的 `CHAT_PROGRESS`）。工具迴圈每一輪透過 `onToolRound` 回報要查哪些天；面板送出時帶 `Accept: application/x-ndjson`，`src/lib/chat/conversation.ts` 就用串流回應，一行一個事件：進度、最後的結果（訊息與額度），或錯誤（附 requestId，什麼都不存、不計次）。額度與離題鎖的檢查在串流前，仍回一般 JSON 錯誤；沒帶這個 header 的請求照舊回整份 JSON。

## 規則 / 狀態

**訊息分類**（`CHAT_CATEGORIES`）

| 類別                        | 助理能輸出什麼                                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip` 行程相關             | 一次回覆（`TripReplySchema`）：文字、交通資訊卡（畫面從行程資料顯示交通文字，LLM 看不到）、「照片與詳情」按鈕，以及零或一份修改計畫                                    |
| `travel_knowledge` 旅遊知識 | 日本、韓國、泰國、新加坡、馬來西亞、越南、香港、澳門：根據 Wikivoyage 段落回答並附出處卡，找不到就說沒有資料；其他國家：固定文字「之後會支援」。都不算離題，也不提修改 |
| `off_topic` 離題            | 固定文字，計入離題次數；達上限當天鎖住                                                                                                                                 |

分類不確定時當成行程相關：任何修改都要旅客確認（ADR-0016）。一則訊息可以同時問、同時改某幾天和城市，組成同一份修改計畫。旅客沒說清楚的部分，助理用預設補上、直接給修改計畫，回覆說明用了哪些預設：總天數不變、新城市的天數用 `DEFAULT_NEW_CITY_DAYS`、天數從相鄰城市裡最多的挪、新城市放在最順路又接得上航班的位置。請它推薦城市時，列 2～3 個順路的城市，每個附一句理由、從哪個城市過去的交通方式與約略時數、建議幾天，附「加入第一個」的計畫（天數用建議的天數），最後說明交通時間僅供參考；交通資訊是模型的估計，跟移動日的 `planTransitDay` 一樣，不寫票價（[ADR-0039](../adr/0039-chat-recommends-cities-with-estimated-transit.md)）。只有對象不明（同名地點、刪城市沒說哪個）或要求矛盾時才反問（ADR-0018）。回覆是空的或只說「我先查」（`isUnfinishedReply`）時，工具迴圈把它送回去一次，請助理先查再回答（`generateObjectWithTools` 的 `retryUnfinished`，算一輪）；回覆格式不對或仍是空的，顯示固定的失敗文字（`CHAT_FAILURE_REPLY`），不帶修改計畫。舊訊息存的舊類別（`edit`、`restructure` 等）照常顯示。

**提案動作**

| 動作                                                     | 確認後                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 刪除景點、同一天內調整順序、刪除某一餐、加回某一餐       | 直接套用；刪掉的景點進垃圾桶；加回的餐套用後打開那一餐的候選清單                                                                                  |
| 換景點、加景點、換餐廳（可帶條件，例如「拉麵」）、換住宿 | OSM 行程帶條件的在確認前就找好（見「依描述找地點」），其餘確認後自動挑選（見「自動挑選」）；寫入時標 `autoPicked`，旅客在卡片上改選或重找過的不標 |
| 重新規劃城市與天數（含刪城市、調換順序）                 | 修改計畫裡的城市步驟，確認後在伺服器重新規劃、一次寫入（見下方）                                                                                  |

**修改計畫**（`src/lib/chat/changePlan.ts`，ADR-0016）：一則回覆最多一份，動作有順序、可跨天。後面的動作的站序以前面的動作套用後的行程計算（先刪第 2 站，原本的第 3 站就是第 2 站）。產生時在記憶體裡依序套用、檢查，任何一步不合法就整份不提供，回覆說明是哪一項、為什麼。預覽卡逐項列出「現在 → 確認後」。確認時先比對受影響的天（站的順序、餐點、鎖定）跟提案時是否相同，不同就標成已失效；交通時間、座標這類背景更新不算。

**重新規劃的規則**（`src/lib/chat/restructureProposal.ts` 的 `planRestructure`）：天數算法在 `src/lib/restructureCities.ts`；既有城市可以刪掉或調換順序，新城市可以插在任何位置。做不到時不給提案、回覆說明原因：

- 有固定行程的城市不能刪。
- 行程可以回到同一個城市（東京 → 京都 → 東京）：連續的天算一段（`src/lib/restructureCities.ts` 的 `groupExistingDays`），模型用 `firstDay`（那一段現在的第一天）指出是哪一段，只有一段的城市直接用名稱對上、不看 `firstDay`（`src/lib/chat/restructureProposal.ts` 的 `planRestructure`）；再回去的那一段當成新城市產生。同一個城市不能連續排兩段。精靈會分段顯示，但只有聊天能新增這種路線。
- 最後一個城市也可以刪掉或移到中間：回程那天移到新的最後一個城市，算進它的天數（見[移動日](transit-days.md)、[ADR-0017](../adr/0017-return-day-counts-toward-last-city.md)）。
- 行程從去程降落的城市開始時，修改後要從它或新城市開始；在回程起飛的城市結束時，修改後也要在它結束。城市名稱照 `src/lib/airports.ts` 的機場表比對。模型把新城市排在回程城市後面（回程城市之後全是新城市）時，伺服器把它們移到回程城市前面，總天數照模型給的數字，回覆後面補一句「調整了城市順序」（`beforeDepartureCity`）。新城市排在第一個既有城市前面時，那個城市多出的抵達日模型沒算到，從它扣回，總天數照模型的數字（`plannedDays`，[ADR-0038](../adr/0038-chat-moves-new-city-before-return-city.md)，#544）；既有城市排錯位置不移。
- 保留哪幾天：預設照 `src/lib/restructureCities.ts` 的 `defaultKeepIds`（預訂行程的天優先，其餘從前面的天開始）。旅客指定要留的天時（「京都留第6天」），模型填那個城市的 `keepDays`：指定的天先留，再來是預訂行程的天，剩下的名額照預設補；移動日、回程日不論有沒有指定都會留（`planRestructure` 的 `keepNamedDays`，#532）。指定的天不在那個城市那一段、比調整後能保留的天數多、或指定在新城市上，都整份不給計畫並說明。
- 必去景點（[ADR-0037](../adr/0037-chat-must-see-sights-for-new-osm-cities.md)）：OSM 行程加新城市時，旅客說「想去清水寺」，模型把旅客說的名稱填進那個新城市的 `mustSee`。產生計畫時伺服器在地點檔比對（`src/lib/chat/mustSee.ts` 的 `withMustSeePlaces`）：新城市中心附近、依名稱找到的第一個不是餐廳或住宿的地點，同一個地點只算一次；比對到的地點存進計畫，預覽卡註明「京都必去：清水寺」。找不到、Google 行程、指定在既有城市、新城市沒有觀光日（只有移動日與回程日），或比觀光日能放的多，都整份不給計畫並說明。確認後當成一般景點交給規則引擎排（`src/lib/cityStayDays.ts` 的 `mustSeeByDay`：從第一個觀光日開始、那天有營業且還沒滿的那天，不排在郊區一日遊那天），停留時間與時段跟其他景點一樣，那天其他景點照常排；每一天都沒營業而沒排進去的，確認後卡片下方說明。

**改城市的修改計畫**（#407）：計畫可以帶一個城市步驟（`ChangePlanParams` 的 `cities`），預覽卡第一列是路線前後，下面註明會重新產生幾天、哪幾天進垃圾桶。同一份計畫的其他步驟沿用現在的天數，只能改重新規劃會原樣保留的天（`planRestructure` 的 `keptAsIsDayIds`：保留下來、不是移動日、不是最後一個城市換了時的最後一天），其他天整份不提供。這時 baseline 涵蓋每一天。確認時先在記憶體套用其他步驟，再用 `src/lib/restructureItinerary.ts` 的 `restructureItinerary` 重新規劃（跟 restructure 端點同一段程式），最後把新的天、`config` 與進垃圾桶的天與站一次寫入；總天數變了時，行程標題裡寫的天數（例如「首爾 5 天」「京阪五日遊」「5天4夜」）跟著改寫，標題沒寫天數就不動（`src/lib/tripTitle.ts` 的 `retitleForDayCount`，restructure 端點也一樣，#378）；重新規劃失敗標成失敗、什麼都不寫。舊的 `restructure` 提案卡仍照原本的方式確認。

**依描述找地點**（`src/lib/chat/requestedPlaces.ts` 的 `withRequestedPlaces`，[ADR-0048](../adr/0048-claude-picks-nearby-places-for-chat-requests.md)）：只有 OSM 行程。旅客換景點、加景點、換餐廳時描述了條件，產生計畫時就找好地點、存進步驟的 `picked`，預覽卡列出名稱與介紹，確認時直接用它。其他也符合的地點跟 `picked` 一起存在步驟的 `options`（`picked` 排第一，數量上限 `PLACE_OPTIONS_MAX`），不同步驟的備選不重複（[ADR-0063](../adr/0063-chat-options-inside-one-plan.md)）。

| 找什麼       | 怎麼找                                                                                                                                                                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 景點         | 那天附近的知名景點（有介紹，或打包時評分夠高；排除行程裡已有的、那天公休的）編號後交給預設模型挑，每個都要回答符不符合，伺服器只取第一個符合的。模型寫的理由不顯示，畫面用地點檔的介紹 |
| 餐廳、咖啡廳 | 不呼叫 Claude：用料理標籤、店的種類與店名比對（`src/lib/osm/wantedMeals.ts` 的 `matchWantedMeals`），專賣店優先。「換一家」候選清單的條件也用同一套                                    |

地點檔沒有的條件（安靜、人少、便宜）照其他條件挑，回覆後面註明沒辦法確認。找不到就整份不給計畫並說明，不換成不相關的地點。

**在卡片上選地點**（PLAN-018，`src/components/chat/PlanSteps.tsx`、`src/hooks/usePlanPlaces.ts`）：待確認的卡片，有 `options` 的步驟列出地點與「其他」，第一個預設選好。

- 只有一個這種步驟時直接列出；兩個以上時，每個先只顯示選中的地點與「換一個」。
- 每個地點顯示介紹或種類、那天有沒有營業、是否已排在別餐（`src/lib/chat/display.ts` 的 `planStepChoice`）。營業時間讀不懂或沒有資料時不寫；計畫會改城市時日期可能移動，也不寫。
- 重找進行中，或「其他」填了字還沒重找時，不能確認。
- 還沒確認的選擇只在畫面上，重新整理後回到第一個；重找的結果存在卡片上，會留著。
- 唯讀、已處理的卡片與沒有 `options` 的步驟只顯示文字，不能選。

**重新找一個步驟**（卡片上的「其他」，PLAN-018）：對 `/chat/proposals/[proposalId]` 送 `decision: "search"`、第幾步（從 0 開始）與條件（`ProposalSearchSchema`），伺服器只重找那一步、更新同一張卡片。

- 只有存了 `options` 的步驟可以重找。以前面步驟套用後的行程搜尋，排除其他步驟已列出的地點（`withStepSearchedAgain`）；其他步驟不變。
- 找到才更新卡片、計一次 `chat` 額度。找不到（422 `no_match`）或 Claude 失敗（502）時，卡片不變、不扣額度。額度用完或離題鎖住時不能重找，但仍可確認。
- 受影響的天改過就標成已失效，跟確認時一樣。
- 寫回時，卡片要仍是 `pending`、內容也跟讀到的一樣；確認也是。搜尋途中被確認或取消，搜尋結果丟掉（409 `proposal_resolved`）；內容剛被另一次搜尋改過，後到的那個回 409 `proposal_changed`，請旅客重新整理。
- 找不到不扣額度，所以這個路由另外受 `src/lib/rateLimit.ts` 的 `ai` 限流；確認與取消走同一個路由，一起計算。

**自動挑選**（`src/lib/chat/autoPick.ts`，ADR-0016）：沒有先找好地點的步驟，預覽只寫「確認後挑選」，取消的計畫不查 Google。確認時依序為每個需要挑選的步驟取候選清單的第一個合適的：

- 候選來源：跟候選清單同一份（`src/lib/mealCandidates.ts`、`lodgingCandidates.ts`、`stopCandidates.ts`）。
- 挑選規則：不挑目前的那一個；餐廳和住宿優先挑行程其他天沒排過的；景點只挑有 place ID、不是可疑距離、這一天還沒有的；不用 LLM 的文字建議（也不會呼叫它）。
- 寫入：照候選清單自己存檔的方式寫入。行程頁在這些景點、餐點、住宿的名稱旁顯示「自動挑選，可以換」（`src/components/SortableStop.tsx`、`src/components/MealTimelineRow.tsx`、`src/components/EditableItineraryCard.tsx`），點了打開跟「換一個」「換一家」「換一間」同一個候選清單；唯讀畫面與列印不顯示。換掉之後 `autoPicked` 就會消失，標記也跟著消失。
- 失敗：任何一步挑不到，整份不寫入，提案標成 `failed` 並說明原因。
- 確認流程：
  1. 確認一開始先把提案從 `pending` 改成 `applying`，同時按兩次只會挑一次、扣一次。
  2. 確認時可以帶每個步驟選了哪個 place ID（`ProposalDecisionSchema` 的 `choices`），沒帶的步驟用 `picked`。在離開 `pending` 之前檢查（`withChoices`）：不在那一步 `options` 裡的回 400，不扣額度，卡片仍可確認。套用後卡片的 `picked` 改成旅客選的。預覽卡確認時，每個有 `options` 的步驟都帶選擇，包括沒改選的：另一個分頁重找過時，不會寫入畫面上沒看過的地點。
  3. 寫入時重新讀一次行程：受影響的天改過就標成已失效，其他天保留挑選期間的最新內容。

移到別天、整趟放慢等要求不產生提案，回覆說明怎麼用按鈕或逐天調整。移動日的交通站、訂好位的固定行程、鎖定的天依既有規則拒絕（`src/lib/chat/proposalRules.ts`）。

**提案卡狀態**

| 狀態               | 意思                                                                               |
| ------------------ | ---------------------------------------------------------------------------------- |
| `pending` 待確認   | 顯示「確認」「取消」                                                               |
| `applied` 已套用   | 一步完成的修改已寫入，或挑選、重新規劃已完成                                       |
| `cancelled` 已取消 | 行程沒有任何改變                                                                   |
| `applying` 套用中  | 修改計畫正在挑選、寫入                                                             |
| `failed` 沒有套用  | 自動挑選找不到合適的地點，行程沒有任何改變                                         |
| `stale` 已失效     | 確認時發現行程已經變了（景點不在、天數對不上、修改計畫碰到的天被改過），請旅客重問 |

提案只透過條件更新離開 `pending`，所以重複按確認只會套用一次。

**誰能用**

| 身分                     | 能做什麼                                                                         |
| ------------------------ | -------------------------------------------------------------------------------- |
| 登入的行程擁有者         | 聊天、確認提案                                                                   |
| 訪客（未登入）           | 看不到輸入框，提示登入後使用                                                     |
| 其他人看管理者的公開範例 | 唯讀看擁有者的對話（示範對話）；沒有輸入框，提案卡不能確認；沒有對話時不顯示按鈕 |

**輸入框**：Enter 送出、Shift+Enter 換行；注音選字中的按鍵交給輸入法，含注音符號的訊息不送出（微軟注音在 Chrome 有時送出不帶選字標記的 Enter）；↑／↓ 叫回送過的訊息。手機上面板全螢幕，打開候選清單時自動收起。

## 參數

- 每日則數、離題上限：`src/lib/quota.ts` 的 `QUOTAS.chat`（已確認）
- 放進 LLM 的對話則數：`src/lib/chat/assistant.ts` 的 `CHAT_HISTORY_MESSAGES`（待校準）
- 問行程最多呼叫工具幾輪：`src/lib/chat/assistant.ts` 的 `CHAT_MAX_TOOL_ROUNDS`（待校準）
- 訊息長度、建議問題：`src/lib/chat/constants.ts` 的 `CHAT_MESSAGE_MAX_LENGTH`、`SUGGESTED_QUESTIONS`
- 名稱比對：`src/lib/chat/context.ts` 的 `MIN_MATCHED_NAME_LENGTH`；一次最多送來的名稱數：`src/lib/chat/conversation.ts` 的 `CHAT_MAX_SHOWN_NAMES`
- 選字結束後仍算輸入法的時間：`src/lib/chat/display.ts` 的 `AFTER_COMPOSITION_MS`
- 旅遊知識的段落數與相似度門檻：`src/lib/rag/retrieve.ts` 的 `RETRIEVE_TOP_K`、`MIN_SIMILARITY`（依英文查詢校準）
- 必去景點每天上限：`src/lib/inputLimits.ts` 的 `MUST_SEE_PER_DAY`；離新城市中心多遠內算附近：`src/lib/chat/mustSee.ts` 的 `MUST_SEE_MAX_KM`
- 依描述找景點的範圍與交給模型的數量：`src/lib/chat/requestedPlaces.ts` 的 `REQUESTED_SIGHT_RADIUS_KM`、`REQUESTED_SIGHT_MAX`

## 成本

- 每則訊息呼叫 Claude 兩次（分類、回覆），離題、還在載入或找不到段落的旅遊知識只呼叫一次；回覆每多用一輪工具多一次，最多多 `CHAT_MAX_TOOL_ROUNDS` 次。實測平均每則約 2 次、不到 US$0.002、6 秒，見 [runbook](../runbook.md#聊天助理2026-12-13)。不呼叫 Google。計入 `chat` 額度與全站每日上限；Claude 失敗不存、不扣；旅遊知識還在載入、或找不到夠接近的段落時，存訊息但不扣次數（`ChatAnswer.free`）。檢索在自己的伺服器上算，不花錢。旅遊知識的回答用較貴的模型，每則約 US$0.01（ADR-0047）。
- OSM 行程問地點事實時，`get_place` 多一輪工具（多一次 Claude 呼叫）。`npm run eval-chat` 的 `o-*` 案例實測 8 題各跑 2 次：平均每題約 3 次呼叫、約 US$0.0016、5 秒，0 個 Google 請求。
- 必去景點的比對只讀地點檔，不多呼叫 Claude、也不查 Google。`eval-chat` 的 `m-*` 案例（真的日本地點檔）實測 3 題各跑 2 次：每題 2 次呼叫、10～13 秒，加名古屋確認後重新規劃多 2～3 次；兩輪共 17 次、約 US$0.012，0 個 Google 請求。
- 依描述找景點：每個步驟在產生計畫時多一次 Claude 呼叫（約 US$0.002，ADR-0048），算在那則訊息裡；找餐廳不呼叫 Claude。重新找一個步驟也一樣：景點一次、餐廳不呼叫。都不查 Google。
- 修改計畫的每個自動挑選算一次 AI 編輯額度（`paid_edit`），確認時整份先檢查，不夠就整份不套用、提案留在待確認；查 Google 只在確認後。改城市的計畫另算一次（跟精靈的重新規劃一樣），確認時才查 Google、呼叫 Claude 排新的天。舊的提案卡與舊的重新規劃提案卡沿用原本的編輯與額度。都不重複扣 `chat`。
- `MOCK_AI`（`dev:free`、整合測試）的回覆由 `src/lib/mockAi.ts` 依關鍵字產生，只改第 1 天，完全不花錢。旅遊知識用內建的假知識檔（`src/lib/rag/mockKnowledge.ts`），不下載知識檔也不載入模型（對城市用的 OSM 地點檔照常讀取，免費）；設 `RAG_CACHE_DIR` 才改讀那個資料夾裡的真檔。

## 已知限制

- Google 行程不回答地點事實，請旅客點「照片與詳情」；OSM 行程只能回答地點檔有的資料，沒有地址、價格、評價（ADR-0036）。
- 旅遊知識的回答是模型讀英文寫成中文，仍可能寫錯意思；改用較強的模型後測試沒再出現（ADR-0047）。
- 旅遊知識只有日本、韓國、泰國、新加坡、馬來西亞、越南、香港、澳門，內容跟 Wikivoyage 打包當天一樣新；店家與即時資訊要等 #364。沒有城市條目的地方（例如箱根、沖繩）只查國家條目。籠統的當地交通問題（例如普吉島怎麼移動）可能只找到全國的段落（#763）。
- Google 行程加景點、換景點時旅客描述的條件（例如「室內」）不影響候選，跟建議清單一樣只看附近的熱門景點。
- 依描述找地點（OSM 行程）：沒有介紹、評分也低的小景點不會被找到；日本約一半的餐廳沒有料理標籤，只能靠店名；景點符不符合是模型的判斷，靠預覽卡確認（ADR-0048）。
- 名稱比對只認得畫面上已展開的天；沒展開的天，助理會反問是第幾站（#379）。
- 推薦的城市與交通時數都是模型的估計，標示僅供參考，可能跟實際班次或確認後移動日的時間不同（ADR-0039，#556）。
- 重新規劃只能從聊天進入，精靈已刪除（[ADR-0019](../adr/0019-remove-restructure-wizard-without-recommendation-tool.md)）。精靈有、聊天沒有的功能：
  - 只有 OSM 行程的新城市能先指定必去景點；Google 行程與既有城市要先改城市、再在那天加景點（ADR-0037、#543）。同名的地點不反問，取第一個結果，靠預覽卡確認。

## 相關連結

- 計畫：[PLAN-004](../plans/PLAN-004-itinerary-chat.md)、[PLAN-012](../plans/PLAN-012-chat-osm-place-facts.md)、[PLAN-013](../plans/PLAN-013-chat-must-see-new-osm-cities.md)、[PLAN-014](../plans/PLAN-014-rag-knowledge-and-place-search.md)
- ADR：[ADR-0013 伺服器分類與授權](../adr/0013-chat-server-side-authorization.md)、[ADR-0014 聊天取代精靈](../adr/0014-restructure-via-chat.md)、[ADR-0019 刪除精靈](../adr/0019-remove-restructure-wizard-without-recommendation-tool.md)、[ADR-0008 LLM 不看 Google 內容](../adr/0008-no-google-content-in-llm-input.md)、[ADR-0004 Google 內容不儲存](../adr/0004-google-maps-content-storage.md)、[ADR-0037 新城市的必去景點](../adr/0037-chat-must-see-sights-for-new-osm-cities.md)、[ADR-0048 依描述找地點](../adr/0048-claude-picks-nearby-places-for-chat-requests.md)
