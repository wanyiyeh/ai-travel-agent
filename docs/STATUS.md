# STATUS

更新：2026-12-12

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

[PLAN-007](plans/PLAN-007-chat-change-plan.md)（`in-progress`，父 issue #404，子 issue #405～#409，分支 `plan-007-chat-change-plan`）：實作 [ADR-0016](adr/0016-chat-change-plan.md)（2026-12-08 `Accepted`）。聊天助理先用唯讀工具查行程，把要求組成一份修改計畫，一次預覽、一次確認、整份套用；ADR-0013 的「依類別授權輸出」被取代，其餘維持。五個子 issue 各一個 PR 依序合併：#405 唯讀工具與工具迴圈（只接「問行程」，不動畫面）→ #406 天內修改計畫、預覽卡、自動挑選 → #407 城市動作、航班、混合計畫 → #408 分類縮成三類、單一助理呼叫 → #409 真實 Claude 驗收與文件。計畫沿用 `ChatProposal`（`action: "change_plan"`），不改 schema。#405 的程式已寫完、單元測試通過（工具迴圈 `generateObjectWithTools` 在 `src/lib/llm.ts`、工具在 `src/lib/chat/tools.ts`、`context.ts` 拆出 `tripOverview`／`daySummary`／`dayLoads`），但**還沒 commit**：在 Windows 上 pre-commit 的 `design:regress` 會擋下所有改到 `src/` 的 commit（#411）。改動都在本機工作目錄（未 staged），PR #410 目前只有文件。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)，`src/components/ui/` 檔名改小寫、`cn` 改從 `@/lib/utils` 匯入）、`/dev/design` 的行程頁 mockup（含聊天的設計，PR #403）。#406～#408 會動聊天面板，開工前要先跟他協調；新 UI 先用 shadcn 元件做堪用版，視覺之後由他調。

[PLAN-004](plans/PLAN-004-itinerary-chat.md)（父 issue #367）只剩在正式網站錄示範對話（#374），之後關 #374、#367。

## 下一步

1. #405：`src/lib/chat/context.ts` 拆出總覽、新增 `src/lib/chat/tools.ts`、`src/lib/llm.ts` 加工具迴圈、「問行程」改用總覽 + 工具；開發用 `MOCK_AI`／`dev:free`，真實 Claude 驗收先問（R1）。
2. 開 #406 前跟 Pierce 確認誰在改 `src/components/chat/ChatPanel.tsx`。
3. PLAN-004：使用者在正式網站錄示範對話（先問）→ 關 #374、#367。
4. 使用者操作：移除 Vercel 的 `OPENAI_API_KEY` 並撤銷 OpenAI key；#181 預算通知確認；#214 公開範例（會花錢，先問）→ #215 正式公開；#261 OAuth 同意畫面填 `/privacy`。本機 Anthropic key 2 月 22 日到期。

## 卡點與待決定

- **#411（擋住 PLAN-007）**：Windows 上 `design:regress` 失敗：`dev:design` 的環境變數寫法 cmd.exe 不認得（可用 `npm_config_script_shell` 指向 Git Bash 繞過），而且標準截圖不分作業系統、Windows 字型渲染不同，6 張全部判定不同。規則禁止 `--no-verify`，等 Pierce 修好才能 commit #405。Playwright 的 Chromium 已裝在本機。`next dev` 會自動產生根目錄的 `AGENTS.md`（未追蹤，等 #411 一起決定）。

- 每日 Google 上限 US$3 只夠約 7 次生成，低於 app 的全站每日上限（#213、#255）。
- 開發時切到地圖模式會用真的 key 計費，連 `dev:free` 也一樣（#239）。
- 子地點判斷的公園類、獨立目的地類型清單只以 8 組實測決定（`placeCandidatesToStopCandidates.ts`）；中英文名稱各一筆的重複抓不到（#272）。
- 開發前要先開 Docker Desktop 並 `npm run db:up`（Docker 已恢復正常，本機可跑整合測試）。
- 手動測試 `dev:free`：`TURNSTILE_SECRET_KEY="" npm run dev:free` 略過人機驗證；訪客每人 1 次、同一 IP 每天 2 次。加 `ADMIN_EMAILS=""` 可用一般帳號身分測聊天額度與離題鎖；2026-11-28 驗收後，使用者帳號在本機 `travel_mock` 當天的聊天已被離題鎖住（隔天自動解除）。
- Dependabot PR #170、#47 還開著。本機 `npm run build` 會被 Next.js 版本的安全檢查擋下（編譯與產生頁面都成功，CI 的 build 與 `npm audit` 通過）。
- 重新規劃時，原本沒有移動日的地方產生的移動日仍有空的餐點（#295，known-limitation）；插入新城市的情況已用被換掉的移動日補上。
