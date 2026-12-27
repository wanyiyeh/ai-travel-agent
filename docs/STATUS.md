# STATUS

更新：2026-12-27

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

**PLAN-017（想去的地方，#622）進行中**，分支 `plan-017-wanted-places`，還沒開 PR。[ADR-0056](adr/0056-wanted-places-before-filling.md) 已確認，同名地點改成選較知名的（使用者 2026-12-26 決定）。#624～#629 已完成：

- 比對：`src/lib/wantedPlaces.ts` 的 `matchWantedPlaces`，回傳找到的地點與沒找到的原因。路線：`planTrip` 只在 OSM 行程帶入名稱；填的數量夠每天一個、或選留白時，來回同一城市可以不繞去附近過夜。提示詞還沒用真的 Claude 跑過。
- 排進行程：`src/lib/cityStayDays.ts` 的 `planWantedDays` 先分天，近郊的自成一日遊（有的話就不另外找一日遊），市區的交給 `src/lib/itineraryCityGen.ts`：當天排不下就先拿掉產品補的景點、晚一點開始（例如 10 點才開的地方），再試別天。
- 沒排進去的名稱、原因（與找到的地點）存在 `config.unplacedWanted`，公開行程的觀看者看不到。重新規劃與手動編輯不會更新這份清單，所以顯示前先用 `src/lib/unplacedWanted.ts` 的 `stillUnplaced` 略過已經在行程裡的。
- 失敗（地點檔讀不到、規則引擎失敗）回傳 `chosen_trip_failed`，不存行程、不改用 Google 或舊流程；生成額度照樣扣（跟其他失敗一樣）。

- 留白（`leaveGaps`，只有 OSM 行程）：只排想去的地方、固定行程、交通與住宿，三餐是空位（訂好位的餐廳除外），演唱會前也不自動找晚餐。沒有景點的天可以存檔、開啟、加景點與選餐廳。只在產生行程時有效：之後重新規劃新增的天仍會補滿（#637）。

#628（表單）已完成：首頁的「想去的地方」（`src/components/WantedPlacesField.tsx`）只在 OSM 行程出現，由 `GET /api/v1/trip-options` 判斷；填了第一個地方才問空檔要補滿或留白（使用者要減少問題），所以從表單產生不出「留白但沒填地方」的空行程。整個 PLAN-017 做完前不要合併這個分支：一合併，正式站的首頁就會出現這個欄位。

#629（行程頁「還沒排進去」）已完成：`src/components/UnplacedWantedCard.tsx` 放在行程上方，列出沒排進去的地方與原因，找到的可以加到某一天或換掉當天一站（換掉的進垃圾桶），日期先幫忙選好；`POST`／`DELETE /api/v1/itinerary/[id]/unplaced-wanted` 把行程與清單寫在同一次更新。版面是 Claude 挑的一版，使用者還沒看過。

#630（驗收與文件）做到一半：`dev:free` 用假的地點檔從表單走完補滿與留白，Google 0 次；過程中修正「沒有景點的天看不到三餐空位」，並開 #641（拖拉到空白天會落在中間那天，之前就有）。文件遷移完成（[想去的地方](features/wanted-places.md)）。**還沒做**：用真的 Claude 與真的地點檔產生約 3 份東京、京都行程給使用者看；雲端環境沒有金鑰與地點檔，要在使用者的電腦跑。看過後才把計畫改成 `done`、關 issue。

重新規劃時，兩個城市共用的頂級景點（高山與松本的上高地）會排進兩次一日遊，已修正（`src/lib/cityStayDays.ts` 的 `planSuburbTrip`）；只用假的地點檔測過。

PLAN-015（OSM 行程的地圖，#585）已完成（PR #598，[ADR-0050](adr/0050-maplibre-openfreemap-for-osm-trip-maps.md)）：日韓行程切到地圖模式就看得到，東京、首爾、多城市行程與 iPhone Safari 都由使用者看過。

#597 已完成（PR #607，[ADR-0051](adr/0051-osm-lunch-by-the-days-sights.md)，取代 ADR-0049 的決策 6）：OSM 行程的午餐一律在當天景點附近找。477 份試排的午餐距離中位數從 1.46 降到 0.64 公里，換過的午餐沒有重複；大分、宮古島、美瑛等景點分散的地方仍有約 4% 的天超過 1.5 公里。

#513 東大門設計廣場已完成並關閉：韓國地點檔 2026-12-24 重新打包上傳到 R2（同版本覆蓋），加入只標成建築、帶 wikidata 的地標，Claude 評到 `DISTRICT_MIN_SCORE` 才是景點（東大門設計廣場 9、崇禮門 9、光化門 8）。首爾 `osm-must-see` 從 10/14 變 9/14：9 分以上的地點變多，五天行程排不下，數字與抽樣在 #513 留言。上傳前的檔備份在 `.cache/osm/packages/kr-2026-12-24.before-landmarks.json.br`（評分快取、介紹也有 `.before-landmarks` 備份），R2 另有 2026-12-20 可退回。

PLAN-014（RAG，#545）已完成。日韓行程的聊天：

- **旅遊知識**（小費、禮儀、交通卡）：依英文 Wikivoyage 段落回答並附出處卡。檢索用本機多語模型（ADR-0045），回答那次呼叫用 Sonnet 5.6（ADR-0047），其他呼叫維持 Haiku 5.5。更新知識檔的步驟在 `docs/runbook.md`。
- **依描述找地點**（只有 OSM 行程）：「加一個下雨也能去的景點」「晚餐想吃拉麵」在確認前就找好、列在預覽卡（ADR-0048）。`eval-chat` 的案例是 `f-*`。

#568、#575 已修正：OSM 行程的聊天認得「東京」（地點檔裡是東京都），以及濟州島、石垣島、淡路島（洲本市）、佐渡島、巨濟島等 15 個島。其他島名要逐一加進 `src/lib/osm/placeSearch.ts` 的 `CITY_ALIASES`，不能一律去掉「島」（會配到別縣的同名城鎮）。

#578 已修正：OSM 行程的早餐改從附近所有咖啡廳、麵包店挑早餐時間有開的（免費，Google 行程不變）。用本機地點檔試排 7 天，東京、大阪、京都、札幌、首爾每天早餐都有開；箱根、釜山多是地點檔沒寫營業時間的店。#581 也已修正：選「晚起」時，早餐改用出門時間判斷有沒有開。

#579 已修正：箱根等 18 個日本城市加進 `SCORED_CITIES`，Claude 評分後的 `jp-2026-12-20` 地點檔已上傳 R2（2026-12-26，同版本覆蓋；舊檔與舊分數備份在 `.cache/osm/` 的 `*.before-579.*`）。箱根兩天的試排從小田原一帶變成有大涌谷、雕刻之森美術館。

#593 已修正（[ADR-0049](adr/0049-osm-landmark-anchors-a-day.md)）：OSM 行程漏掉城市的代表景點時，換掉最弱的一天，有主題的行程也適用；離住宿遠的天扣掉往返交通。53 個城市 477 份試排，漏掉的從 88 份降到 12 份，日光、旭川、富良野、鹿兒島一天都有代表景點。富田農場的原文名稱錯誤（#594）還沒修。

#592 已完成並關閉：`osm-describe` 的 `--export`、`--import` 讓 session 寫介紹，不付 API 費用。東京 14 則重寫、日本缺的 5 則補齊，2026-12-26 已上傳 R2（舊介紹備份在主目錄 `.cache/osm/backup-592/`）。

**PLAN-016（#599，泰國）已完成**：2026-12-26 在正式站用管理者帳號產生清邁、清萊的行程，53 個地點全部是 OSM。使用者 2026-12-26 決定開放給所有人，由使用者把 `TH` 加進 Vercel 的 `OSM_PUBLIC_COUNTRIES`；隱私權頁已加上泰國。改環境變數後的 Redeploy 現在一定會建置（PR #617）。加國家的步驟在 [runbook](runbook.md#加一個新國家)，下一個是越南（#612，見下方）。worktree `.claude/worktrees/plan-016` 還留著（有泰國的本機資料）：

- 泰國已匯入本機 `travel_osm`（資料日期 2026-12-25）；九個熱門城市 841 個知名地點都看過、831 個有中文名（考山路、倫披尼公園、臥佛寺是使用者改的，`source=human`；沒把握的維持留空）。地點檔 `th-2026-12-25` 已打包，比韓國的小、載入約 0.5 秒。譯名檔是 worktree 的 `.cache/osm/names/th.csv`，備份在主目錄同一路徑。
- 名稱規則（使用者決定）：原有的中文名照用，只做簡轉繁；沒有的才由 session 寫。曼谷只寫 3 種語言以上維基條目的地點（`src/lib/experimental/nameBatches.ts`）。
- 九個城市都評分了，191 個地點有介紹。熱門城市範圍內只剩喀比一間咖啡廳「กระบี่」沒寫（誤掛喀比市的維基條目）。使用者看過介紹，#603 已關閉。
- 評分發現的兩個問題已修正，泰國地點檔已重新打包：重複的景點裡，留下的那筆沒有中文名或只是地區名時，改留維基百科版本數較多的那筆（普吉大佛、萱儂律等 5 組，#608）、OSM 繁體標籤裡的簡體字打包時轉成繁體（5 個名稱，#609）。舊檔備份是 `th-2026-12-25.before-608.json.br`。日韓的地點檔沒有重新打包；下次打包時重複景點不變（使用者決定），只有 5 個名稱的簡體字改成繁體（使用者已同意），清單在 PR #606。

**越南（#612）進行中**，程式與文件已合併（PR #619），還沒上傳 R2。worktree 還留著（有越南的本機資料），在 `.claude/worktrees/osm-vietnam`（有自己的 `node_modules` 與 `.env`）。越南已匯入本機 `travel_osm`（資料日期 2026-12-25），九個城市 213 個名稱已匯入 worktree 的 `.cache/osm/names/vn.csv`（18 個留空；使用者決定沿用現成的中文名）。文廟等有 Wikidata 的宗教用地、玉山祠等民間信仰的祠廟已收進地點檔（[ADR-0054](adr/0054-religious-land-with-wikidata-as-worship-in-vietnam.md)，只影響越南），重新打包過。城市範圍內 80 則介紹已寫好匯入，等使用者看（清單在 worktree 的 `eval-results/osm-descriptions/vn-review.md`）；下龍灣、沙壩、富國島目前沒有要寫介紹的地點。九個城市已評分（908 個地點，18 次呼叫，約 US$0.03），會安古城的介紹已補。7 分以上、原本沒有中文名的 45 個景點也寫了名稱（5 個留空，ADR-0052 決策 3 的補充），重新打包後沿用分數；7 分以上景點的介紹也寫好匯入了 50 則（清單在 worktree 的 `eval-results/osm-descriptions/vn-review-scored.md`，使用者看過後同意合併），現在共 131 則；勝利旗塔（Cột Cờ Chiến Thắng）與 Ta Leng 吊橋查不到可靠資料，沒寫。城市範圍外 9 個知名地點（大叻瘋狂屋、胡朝城等）也沒寫。下龍灣的中文名由使用者確認成人工譯名（`source=human`），已重新打包。已知問題：胡志明市寶物院被 Claude 誤判成跟歷史博物館是同一處（#612 留言）。地點檔、譯名、評分、介紹 2026-12-26 已備份到主目錄的 `.cache/osm/`，之後有改動要再複製（R9）。用假的 Claude 免費試排過河內 3 天、峴港 4 天、沙壩 2 天（結果在 worktree 的 `eval-results/vn-trial-free.md`）：河內的主要景點多數有排到；峴港沒有巴拿山、金橋、會安（一日遊與郊區行程的距離、類型規則都不收，#616，真的 Claude 也一樣），靈應寺觀音像因為標成紀念碑排不到（#615）；沙壩的孟花谷用到鎮上那一筆，位置不對。2026-12-26 用真的 Claude 試排峴港一份（2 次呼叫，日期設錯只有 3 天）。#616（[ADR-0055](adr/0055-osm-nearby-landmark-day-trip.md)）與 #615 已完成並合併（PR #621），日韓泰的新行程也會套用：用假的 Claude 試排四國 1,065 份，峴港 4 天有金橋、巴拿山與靈應寺觀音像。改變清單在 worktree 的 `eval-results/daytrip-monument.txt`、`daytrip-landmark.txt`，試排腳本在 `eval-results/daytrip-tools/`（放回 `scripts/` 才能跑）。上高地冬季封閉已處理（`src/lib/enclosedAreas.ts`）。用真的 Claude 試排峴港 4 天（19 次呼叫，含 18 個城市的一日遊清單），三個景點都有，結果在 ADR-0055。2026-12-26 用真的 Claude 試排河內與胡志明市各 4 天（5 次呼叫，紀錄在 worktree 的 `eval-results/vn-trial-real-han-sgn.log`）。依 ADR-0020 的三項標準，**還不要上傳 R2**（Claude 的判斷，使用者還沒回覆）：胡志明市的景點可以；河內漏掉文廟、胡志明紀念堂、延祐寺，第 1 天沒有景點；#632 已查清並修好（[ADR-0057](adr/0057-osm-try-more-landmarks-and-days.md)，日韓泰新行程也適用），免費重現時第 1 天有文廟、第 3 天有延祐寺，還沒用真的 Claude 重排，胡志明紀念堂平日只開到 10:30 仍排不進去；兩個城市的正餐有外國菜與咖啡店（#633，原因還沒查）。

`OSM_PUBLIC_COUNTRIES` 已在 Production 開啟（2026-12-25），新的東京行程確認是 OSM 地點；#529 還沒關。

2027-01 底看 Anthropic Console 的實際花費，再決定要不要加 Sonnet 的每日次數上限；使用者要在 Console 設每月花費上限。

## 下一步

1. 越南：用真的 Claude 重排河內 4 天（約 3 次呼叫，要先問），再查 #633（不用付費）。通過三項標準後才上傳 R2（#612）。從最新的 `origin/main` 開新分支，在 worktree `osm-vietnam` 做（本機資料在那裡，試排與比對腳本在 `eval-results/daytrip-tools/`）。
2. 確認泰國已對所有人開啟：用沒登入的瀏覽器產生一份泰國行程，看有沒有「© OpenStreetMap contributors」。
3. Production 用管理者帳號產生並編輯東京、大阪、首爾、釜山的行程（換餐廳、換住宿、加景點、聊天修改、問營業時間）。
4. 在 `dev:free` 看營業時間的排法、黃金街排在晚餐後，並試「加京都兩天，想去清水寺」的整個流程（`MOCK_AI` 的假回覆會把新城市排第一個）。#543 是既有城市與 Google 行程的必去景點（已知限制，等需求）。
5. 在正式站打開日本或韓國行程的聊天，問一題（例如「在日本要給小費嗎？」），看有沒有答案與出處卡，順便看暖機要多久（本機約 24 秒，Vercel 沒量過）。也在日韓的 OSM 行程試一次「第2天加一個下雨也能去的景點」，看預覽卡的樣子。
6. 在正式站產生一次箱根行程，看有沒有大涌谷；湖泊（蘆之湖）#584；附近找店（要做時再開 issue）；日本的地標 #561；OSM 後續 #510；安全性 #250；聊天 #364、#379；使用者操作 #181、#214 → #215。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **RAG 在 Windows**：原生 onnxruntime 要新版 Visual C++ 執行環境，舊版直接崩潰（`0xC0000005`）；Node 版沒有 wasm，`RAG_LOCAL_DEVICE` 只有 `cpu`、`dml`、`webgpu`。PowerShell 5.1 的 `npm run x -- 參數` 會吃掉參數，改用 `npx tsx scripts/rag-eval.ts ... "--candidates=..."`。模型預設下載到 `node_modules` 底下，`npm ci` 之後會重新下載；要保留就設 `RAG_MODEL_CACHE_DIR`。

- **OSM 本機檔案**：主目錄的 `.cache/osm/`（不再用 worktree，避免 R9）現在有 2026-12-20 的 `{jp,kr}.osm.pbf`；`probe-*`、`bbox-*` 是調查用的暫存檔，可以刪。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
- **OSM 檢查**：`npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（本機已建，見腳本開頭），只讀本機 `.cache/osm/packages/`。
- **移除 worktree 之前**（R9）：`.claude/worktrees/plan-016/.cache/osm/` 的泰國資料不進 git。地點檔、評分、譯名、介紹 2026-12-26 已複製到主目錄的 `.cache/osm/`，之後有改動要再複製一次。合併 PR 時不加 `--delete-branch`。
- **譯名流程**：osm-translate 讀的是它自己的 `input/todo-{jp,kr}.csv`，`osm-names -- export` 之後要複製過去（舊檔備份在同資料夾 `*.20261219.csv`）。
- **OSM 本機環境**：主目錄 `.env` 已設 `OSM_PLACE_COUNTRIES="JP,KR"`，直接 `npm run dev:free`，用 `ADMIN_EMAILS` 的帳號產生的日韓行程就是 OSM（改了 `.env` 要重開 dev server；行程的來源在產生時決定，舊的 Google 行程不會變）；`.env` 有 `R2_*` 就讀 R2，否則讀本機 `.cache/osm/packages/`（兩邊都是 2026-12-20 版）。用的是主目錄的 Postgres 容器 `ai-travel-agent-db-1`。
- **譯名**：原檔在使用者自己的 repo `C:\Users\whps4\osm-translate`（Gemini），打包用 `output/{jp,kr}.csv`。重翻的 181 筆已是人工覆寫。翻譯程式從快取重建的檔（`output/rebuilt-{jp,kr}.csv`）跟現在的 `jp.csv` 有 911 列不同（`kr.csv` 49 列，多是連鎖店名），不要拿重建的檔取代。
- OSM 的已知限制：車站名稱有時不帶「站」（#486）、連鎖分店因為品牌的 wikidata 被當成知名地點（#487）、營業時間不知道假日（#510）。
- 本機 npm 10.9 跑 `npm update`／`npm audit fix` 會遇到 arborist 的 `edgesOut` bug，改用 `npx npm@11 update <套件>`。
- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到 Google 行程的地圖會用真的 key 計費，連 `dev:free` 也一樣（#239）；OSM 行程的地圖免費。
- 開發前要先開 Docker Desktop 並 `npm run db:up`。Docker Desktop 卡在關閉中時：結束它、`wsl --shutdown`、再重開。
- 手動測試 `dev:free`：PowerShell 先 `$env:TURNSTILE_SECRET_KEY=""` 略過人機驗證；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖。
- `main` 上有些舊檔案沒照 Prettier 排版，改一行就會整個檔案重排（#416）；動 Pierce（shadcn/ui，ADR-0015）常改的 UI 檔前先看他的分支。#495 改了 `TicketsMockup.tsx` 的 `useFold` 幾行（他的 #403 也動這個檔，#403 本來就有衝突）。本機缺 OSM 地點檔時，OSM 行程的選擇器會顯示「地點資料暫時無法載入」，測編輯功能改用 Google 行程。
- 本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（CI 的 build 通過）。
- 子地點判斷的類型清單只以 8 組實測決定（#272）；重新規劃的已知限制 #295、#378。
