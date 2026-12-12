# STATUS

更新：2026-12-12

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

[PLAN-007](plans/PLAN-007-chat-change-plan.md)（`in-progress`，父 issue #404，子 issue #405～#409，每個階段從 `origin/main` 開新分支）：實作 [ADR-0016](adr/0016-chat-change-plan.md)（2026-12-08 `Accepted`）。聊天助理先用唯讀工具查行程，把要求組成一份修改計畫，一次預覽、一次確認、整份套用；ADR-0013 的「依類別授權輸出」被取代，其餘維持。子 issue 各一個 PR 依序合併：#405 唯讀工具與工具迴圈（只接「問行程」，不動畫面）→ #406 天內修改計畫與預覽卡 → #414 自動挑選（標記 #418）→ #407 城市動作、航班、混合計畫 → #408 分類縮成三類、單一助理呼叫 → #409 真實 Claude 驗收與文件。計畫沿用 `ChatProposal`（`action: "change_plan"`），不改 schema。#405 已合併（PR #410）。第 2 階段拆成兩個子 issue：#406 直接動作的修改計畫與預覽卡已合併（PR #415，純函式在 `src/lib/chat/changePlan.ts`）；#414 自動挑選已完成並合併（四種需要挑選的動作放進修改計畫，確認後由 `src/lib/chat/autoPick.ts` 挑；確認流程先改成 `applying`，額度整份檢查；狀態多了 `applying`、`failed`）。行程頁的「可以換」標記另開 #418，等 #416 格式化或交給 Pierce。#407 拆成三個 PR（見 issue）：PR 1 刪城市、換順序、航班（PR #421）、PR 2 同一城市出現兩次（PR #422）已合併；PR 3 混合計畫在分支 `plan-007-mixed-plan`：生成搬到 `src/lib/restructureItinerary.ts`，修改計畫可帶城市步驟（`cities`），確認時先套天內步驟、再重新規劃、一次寫入；「重新規劃」類別的回覆改成產生這種計畫。模型在同一則訊息混合天內修改要等 #408。移動或刪除最後一個城市時路由排不好，聊天先擋，另開 #420。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)，`src/components/ui/` 檔名改小寫、`cn` 改從 `@/lib/utils` 匯入）、`/dev/design` 的行程頁 mockup（含聊天的設計，PR #403）。聊天面板（`src/components/chat/ChatPanel.tsx`）由我們先改，Pierce 之後再調；新 UI 先用 shadcn 元件做堪用版，視覺之後由他調。

[PLAN-004](plans/PLAN-004-itinerary-chat.md)（父 issue #367）只剩在正式網站錄示範對話（#374），之後關 #374、#367。

## 下一步

1. #407 PR 3 開 PR、等 CI 與使用者「合併」，合併後關 #407；接著做 #408（分類縮成三類、單一助理呼叫，讓模型能在同一份計畫混合城市與天內修改）。真實 Claude 驗收（`dev:mock`）留到 #409，跑之前先問（R1）。
2. PLAN-004：使用者在正式網站錄示範對話（先問）→ 關 #374、#367。
3. 使用者操作：移除 Vercel 的 `OPENAI_API_KEY` 並撤銷 OpenAI key；#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215 正式公開；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 子地點判斷的公園類、獨立目的地類型清單只以 8 組實測決定（`placeCandidatesToStopCandidates.ts`）；中英文名稱各一筆的重複抓不到（#272）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`（Docker 已恢復正常，本機可跑整合測試）。
- 手動測試 `dev:free`：`TURNSTILE_SECRET_KEY="" npm run dev:free` 略過人機驗證；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖；2026-11-28 驗收後，使用者帳號在本機 `travel_mock` 當天的聊天已被離題鎖住（隔天自動解除）。
- Dependabot PR #170、#47 還開著。本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（編譯與產生頁面都成功，CI 的 build 與 `npm audit` 通過）。
- 重新規劃時，原本沒有移動日的地方產生的移動日仍有空的餐點（#295，known-limitation）；插入新城市的情況已用被換掉的移動日補上。
