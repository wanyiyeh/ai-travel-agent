# STATUS

更新：2026-12-13

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

#428 已完成（PR #430，ADR-0018）：聊天助理有合理的預設就先給修改計畫、不先反問，也可以推薦 2～3 個城市並附「加入第一個」的計畫；新城市預設天數 `DEFAULT_NEW_CITY_DAYS`。`eval-chat` 三輪結果在 `docs/runbook.md`。只有東京一個城市的行程，推薦城市仍偶爾排不出接得上回程的路線。PLAN-007 已完成。

#365 已合併（PR #435，ADR-0019）：刪掉「重新規劃行程」精靈的前端，重新規劃只從聊天進入；聊天不接精靈的順路推薦。

#433 已合併（PR #436）：刪掉精靈留下沒人呼叫的 `transit-recommendations`、`places/search`、`places/city-centers` 端點、三個推薦快取表（migration `drop_recommendation_caches`，已套用到 Neon 的 `travel`、`travel_mock`）與 `onExploreBorder`。

#418（分支 `feat/auto-picked-badge`）：聊天自動挑選的景點、餐點、住宿在名稱旁顯示「自動挑選，可以換」，點了打開候選清單；PLAN-007 最後一個子 issue。

#378 已合併（PR #441）：重新規劃讓總天數改變時，標題裡的天數跟著改寫（`src/lib/tripTitle.ts`，restructure 端點與聊天修改計畫都套用）。

#439 已合併（PR #440）：只改文件的部署由 `scripts/vercel-ignore-build.sh` 跳過建置，省 Vercel Functions Storage。

#432 已合併（PR #438）：`src/components/ui/icons.tsx` 與 mockup 的圖示改成逐檔匯入 `pulsoicon-react/icons/<檔名>`，總入口由 `eslint.config.mjs` 擋下；Windows 本機 `npm test` 全部通過。

#429 已合併（PR #431）：`planRestructure` 遇到只有一段的同名城市直接用名稱對上、不看 `firstDay`；同一個城市有兩段時，`firstDay` 不符仍擋下。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)，`src/components/ui/` 檔名改小寫、`cn` 改從 `@/lib/utils` 匯入）、`/dev/design` 的行程頁 mockup（含聊天的設計，PR #403）。聊天面板（`src/components/chat/ChatPanel.tsx`）由我們先改，Pierce 之後再調；新 UI 先用 shadcn 元件做堪用版，視覺之後由他調。

[PLAN-004](plans/PLAN-004-itinerary-chat.md)（父 issue #367）只剩在正式網站錄示範對話（#374），之後關 #374、#367。

## 下一步

1. #439 合併後：下一個只改文件的 push 在 Vercel 應顯示為略過（驗收條件）；一兩週後看 Vercel Usage 的 Functions Storage（2026-12-13 是 7.37 GB / 10 GB），仍偏高再查函式打包大小。聊天室：使用者錄 #374 → 關 #367。#434 先觀察。再跑 `eval-chat` 要先問（R1），帶 `--only` 時從 Git Bash 跑。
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
