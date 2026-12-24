---
status: draft # draft | approved | in-progress | done
branch: plan-012-chat-osm-place-facts
issue: # 父 issue 編號，approved 後填寫
created: 2026-12-24
---

# PLAN-012：OSM 行程的聊天助理回答地點事實

## 目標

旅客在日韓（OSM）行程的聊天裡問「第 2 天第 3 站幾點開」「那天晚餐是什麼店」「第 4 天的景點那天有沒有休館」時，助理用地點檔的資料直接回答。現在助理只會請旅客點「照片與詳情」，但 OSM 行程沒有這個按鈕。

做法與取捨見 [ADR-0036](../adr/0036-chat-answers-place-facts-from-osm.md)。這份計畫取代 #363（接 Google 地圖工具）在 OSM 行程上的角色。

## 非目標

- Google 行程不變：仍請旅客點「照片與詳情」，不接 Google 地圖工具
- 不回答地點檔沒有的資料：地址、電話、評價、門票價格
- 不做旅遊知識與網路搜尋（#364），`travel_knowledge` 仍回固定文字
- 不改名稱比對：沒展開的天仍認不得名稱（#379）
- 不改修改計畫：問完之後要換店，仍走既有的「換餐廳」自動挑選
- 「附近找店」（例如「第 2 天第 3 站附近有什麼拉麵」）：見「待決定」第 1 點，預設這次不做

## 驗收條件

- OSM 行程問某一站、某一餐、住宿的營業時間、料理種類、是什麼地方時，助理呼叫 `get_place`，根據工具結果回答，不請旅客點「照片與詳情」
- 「那天有沒有開」由程式用行程日期判斷（`isClosedOn`），回覆跟程式結果一致；營業時間看不懂或沒有資料時，回覆說不知道、以現場為準
- 問地點檔沒有的項目（地址、價格、評價、電話）時，回覆說資料裡沒有，不猜
- 營業時間的回覆附上國定假日可能不同的提醒
- 工具回傳的內容用 `wrapUntrusted` 包住（R7），不帶地點名稱與網站網址
- Google 行程的工具清單與提示詞跟現在完全相同（測試檢查）
- 整個過程不送出任何 Google 請求（沿用 ADR-0025 的檢查）
- `dev:free`（`MOCK_AI`）問地點問題有假的回覆，不花錢
- `eval-chat` 新增 OSM 地點問題的案例並通過

## 邊界情況

- 指到移動日的交通站、旅客預訂的固定行程：沒有 OSM 欄位，回覆說這一站沒有地點資料
- 站序超出範圍、那天沒有這一餐（被刪掉）：工具回錯誤訊息，模型改問旅客
- 地點的 `openingHours` 是 `24/7`、跨午夜（`18:00-02:00`）、含 `PH off`：照解析器的結果
- 舊的 OSM 行程（介紹功能上線前產生）沒有 `description`：只回其他欄位
- 一則訊息問好幾站：工具一次查一站，模型可以在同一輪呼叫多次；工具輪數仍受 `CHAT_MAX_TOOL_ROUNDS` 限制

## 成本

- 每則地點問題多一輪工具，也就是多一次 Claude 呼叫（約多 US$0.001）。不呼叫 Google。
- 驗證：`eval-chat` 新增約 8 個案例，跑 2 次，每則約 3 次 Claude 呼叫，共約 50 次、不到 US$0.10。**跑之前先問（R1）**。開發與測試用 `MOCK_AI` 與單元測試，不花錢。

## 設計摘要

```mermaid
flowchart LR
  Q[旅客：第2天晚餐幾點開？] --> C[分類：trip]
  C --> T{行程來源}
  T -->|Google| G[現在的提示詞與工具<br/>請旅客點「照片與詳情」]
  T -->|OSM| O[OSM 版提示詞<br/>get_day、compare_days、get_place]
  O --> P[get_place：讀記憶體裡那一項的 OSM 欄位<br/>程式算出那天有沒有開]
  P --> R[回覆：根據工具結果]
```

- **工具**：`src/lib/chat/tools.ts` 的 `chatTools` 多收一個參數「是不是 OSM 行程」，是的話多給 `get_place`。輸入是天數，加上站序、`meal`（早餐、午餐、點心、晚餐）或 `lodging` 三者之一。
- **工具結果**：種類（`kindLineOf`）、料理（`cuisineLabel`）、營業時間（`openingHoursLines`）、那天有沒有開（`isClosedOn`，日期由 `departureDate` 加天數算）、介紹（`description`）。只列有值的欄位，全部沒有就回「這一站沒有地點資料」。
- **提示詞**：`REPLY_SYSTEM` 的「旅客問地點本身的事實」那一段依行程來源換成兩個版本。行程來源從請求範圍讀（`src/lib/requestSourceContext.ts`，ADR-0025），不用一路傳參數。
- **假回覆**：`src/lib/mockAi.ts` 遇到「營業」「幾點開」等關鍵字，回一則固定的地點回答。

## 待決定（請使用者確認）

1. **附近找店要不要這次做**：用地點檔找某一站附近的餐廳或景點（`nearby`），只回答，不直接加進行程。建議**這次不做**，先上線單一地點的問題，用過之後再開 issue。做的話會多一個工具，回傳的地點名稱會進提示詞，也要另外決定旅客說「加第一家」時怎麼處理。
2. **#363 怎麼處理**：建議關閉並標 `wontfix`，理由是改用 OSM；Google 行程等那些國家換成 OSM 時自然就有。另一個選項是保留 #363，給 Google 行程用。
3. **Google 行程的回覆**：建議維持現狀（請旅客點「照片與詳情」）。

## 任務拆解

1. `get_place` 工具與單元測試：OSM 欄位、營業時間判斷、空資料、超出範圍；Google 行程不給工具
2. OSM 版提示詞、依請求範圍切換，加上 `MOCK_AI` 假回覆；測試兩種提示詞
3. `eval-chat` 新增 OSM 地點案例：`scripts/eval-chat.ts` 現在只有 Google 行程，要加一份帶 OSM 欄位的行程資料；使用者同意後實跑（R1），結果寫進 PR
4. 文件：功能頁、ADR-0036 改成 Accepted、#363 依決定處理

## 完成後遷移清單

- [ ] 功能頁：`docs/features/itinerary-chat.md`（規則、成本、已知限制）、`docs/features/osm-trips.md`
- [ ] ADR：`docs/adr/0036-chat-answers-place-facts-from-osm.md` 改成 Accepted
- [ ] glossary 新詞（如果有）
