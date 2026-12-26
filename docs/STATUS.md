# STATUS

更新：2026-12-26

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

PLAN-015（OSM 行程的地圖，#585）：地圖已合併（PR #598，ADR-0050），日韓行程切到地圖模式就看得到。只剩任務 5（#590）的驗證；通過後把計畫改成 `status: done`，關閉 #591 與 #585。

下一個是 #597：OSM 行程的午餐一律在當天景點附近找（使用者 2026-12-26 決定），現在只用在離住宿遠的天。會調整 ADR-0049 的決策 6，先寫 ADR 草稿給使用者確認再實作。

#513 東大門設計廣場已完成並關閉：韓國地點檔 2026-12-24 重新打包上傳到 R2（同版本覆蓋），加入只標成建築、帶 wikidata 的地標，Claude 評到 `DISTRICT_MIN_SCORE` 才是景點（東大門設計廣場 9、崇禮門 9、光化門 8）。首爾 `osm-must-see` 從 10/14 變 9/14：9 分以上的地點變多，五天行程排不下，數字與抽樣在 #513 留言。上傳前的檔備份在 `.cache/osm/packages/kr-2026-12-24.before-landmarks.json.br`（評分快取、介紹也有 `.before-landmarks` 備份），R2 另有 2026-12-20 可退回。

PLAN-014（RAG，#545）已完成。日韓行程的聊天：

- **旅遊知識**（小費、禮儀、交通卡）：依英文 Wikivoyage 段落回答並附出處卡。檢索用本機多語模型（ADR-0045），回答那次呼叫用 Sonnet 5.6（ADR-0047），其他呼叫維持 Haiku 5.5。更新知識檔的步驟在 `docs/runbook.md`。
- **依描述找地點**（只有 OSM 行程）：「加一個下雨也能去的景點」「晚餐想吃拉麵」在確認前就找好、列在預覽卡（ADR-0048）。`eval-chat` 的案例是 `f-*`。

#568、#575 已修正：OSM 行程的聊天認得「東京」（地點檔裡是東京都），以及濟州島、石垣島、淡路島（洲本市）、佐渡島、巨濟島等 15 個島。其他島名要逐一加進 `src/lib/osm/placeSearch.ts` 的 `CITY_ALIASES`，不能一律去掉「島」（會配到別縣的同名城鎮）。

#578 已修正：OSM 行程的早餐改從附近所有咖啡廳、麵包店挑早餐時間有開的（免費，Google 行程不變）。用本機地點檔試排 7 天，東京、大阪、京都、札幌、首爾每天早餐都有開；箱根、釜山多是地點檔沒寫營業時間的店。#581 也已修正：選「晚起」時，早餐改用出門時間判斷有沒有開。

#579 已修正：箱根等 18 個日本城市加進 `SCORED_CITIES`，Claude 評分後的 `jp-2026-12-20` 地點檔已上傳 R2（2026-12-26，同版本覆蓋；舊檔與舊分數備份在 `.cache/osm/` 的 `*.before-579.*`）。箱根兩天的試排從小田原一帶變成有大涌谷、雕刻之森美術館。

#593 已修正（[ADR-0049](adr/0049-osm-landmark-anchors-a-day.md)）：OSM 行程漏掉城市的代表景點時，換掉最弱的一天，有主題的行程也適用；離住宿遠的天扣掉往返交通、午餐在景點附近找。53 個城市 477 份試排，漏掉的從 88 份降到 12 份，日光、旭川、富良野、鹿兒島一天都有代表景點。富田農場的原文名稱錯誤（#594）還沒修。

#592 已完成並關閉：`osm-describe` 的 `--export`、`--import` 讓 session 寫介紹，不付 API 費用。東京 14 則重寫、日本缺的 5 則補齊，2026-12-26 已上傳 R2（舊介紹備份在主目錄 `.cache/osm/backup-592/`）。

**PLAN-016（#599，泰國）進行中**，分支 `plan-016-osm-new-countries`，worktree 在 `.claude/worktrees/plan-016`（有自己的 `node_modules` 與 `.env`，指令都在那裡跑）：

- 泰國已匯入本機 `travel_osm`（資料日期 2026-12-25）；九個熱門城市 841 個知名地點都看過、831 個有中文名，`osm-package` 的檢查通過，只打包過草稿檔。譯名檔是 worktree 的 `.cache/osm/names/th.csv`，備份在主目錄同一路徑。
- 名稱規則（使用者決定）：原有的中文名照用，只做簡轉繁；沒有的才由 session 寫。曼谷只寫 3 種語言以上維基條目的地點（`src/lib/experimental/nameBatches.ts`）。
- 還沒評分、沒寫介紹、沒上傳 R2。

`OSM_PUBLIC_COUNTRIES` 已在 Production 開啟（2026-12-25），新的東京行程確認是 OSM 地點；#529 還沒關。

2027-01 底看 Anthropic Console 的實際花費，再決定要不要加 Sonnet 的每日次數上限；使用者要在 Console 設每月花費上限。

## 下一步

1. #603（PLAN-016）：在 worktree 跑 `npm run osm-package -- th .cache/osm/names/th.csv`，再 `npm run osm-score -- th`（不加 `--yes` 只印估算）。加 `--yes` 會呼叫 Claude 最多約 18 次、約 US$0.05，**使用者還沒同意，要先問**。評完用 `osm-describe -- th --export --near=<城市座標>,40` 逐城市寫介紹，列新介紹給使用者看，之後才是試排（#604）與文件（#605）。
2. Production 用管理者帳號產生並編輯東京、大阪、首爾、釜山的行程（換餐廳、換住宿、加景點、聊天修改、問營業時間）。
3. 在 `dev:free` 看營業時間的排法、黃金街排在晚餐後，並試「加京都兩天，想去清水寺」的整個流程（`MOCK_AI` 的假回覆會把新城市排第一個）。#543 是既有城市與 Google 行程的必去景點（已知限制，等需求）。
4. 在正式站打開日本或韓國行程的聊天，問一題（例如「在日本要給小費嗎？」），看有沒有答案與出處卡，順便看暖機要多久（本機約 24 秒，Vercel 沒量過）。也在日韓的 OSM 行程試一次「第2天加一個下雨也能去的景點」，看預覽卡的樣子。
5. 在正式站產生一次箱根行程，看有沒有大涌谷；湖泊（蘆之湖）#584；附近找店（要做時再開 issue）；日本的地標 #561；OSM 後續 #510；安全性 #250；聊天 #364、#379；使用者操作 #181、#214 → #215。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **PLAN-015 的驗證（#590）**：使用者已在本機用真的東京 OSM 行程看到地圖（三餐都在住宿區、路線每天折回，是挑餐廳的方式，見 #597）。還要用 `dev:free` 看首爾與多城市行程（免費，不要切到 Google 行程的地圖），也要用真的手機與 Safari 試兩指移動。

- **RAG 在 Windows**：原生 onnxruntime 要新版 Visual C++ 執行環境，舊版直接崩潰（`0xC0000005`）；Node 版沒有 wasm，`RAG_LOCAL_DEVICE` 只有 `cpu`、`dml`、`webgpu`。PowerShell 5.1 的 `npm run x -- 參數` 會吃掉參數，改用 `npx tsx scripts/rag-eval.ts ... "--candidates=..."`。模型預設下載到 `node_modules` 底下，`npm ci` 之後會重新下載；要保留就設 `RAG_MODEL_CACHE_DIR`。

- **OSM 本機檔案**：主目錄的 `.cache/osm/`（不再用 worktree，避免 R9）現在有 2026-12-20 的 `{jp,kr}.osm.pbf`；`probe-*`、`bbox-*` 是調查用的暫存檔，可以刪。主目錄 `.env` 有可寫的 `R2_*`。舊版備份與原本的檢查腳本找不回來。
- **OSM 檢查**：`npm run osm-must-see` 需要臨時資料庫 `travel_osm_gate_app`（本機已建，見腳本開頭），只讀本機 `.cache/osm/packages/`。
- **PLAN-016 待使用者回答**：七個原有中文因為像是指別的東西而留空，是否照用（Krabi 餐廳「甲米市」、Phi Phi Island Cabana「披披群島」、Khlong San 站「吞武里城站」、Amphorn Sathan「律實宮」、Wat Kan Matuyaram「聖玫瑰堂」、Wat Bang Sai Kai「老撾寺廟」、Platinum Fashion Mall「水門市場」）；「米路」（考山路）、「是樂園」（倫披尼公園）、「帕徹獨彭大寺院」（臥佛寺）要不要改成台灣常見的叫法。要改就在 `th.csv` 把 `source` 設成 `human`，之後匯入不會覆蓋。
- **移除 worktree 之前**（R9）：`.claude/worktrees/plan-016/.cache/osm/` 的泰國地點檔、評分與介紹不進 git，要先複製到主目錄的 `.cache/osm/`。合併 PR 時不加 `--delete-branch`。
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
