# STATUS

更新：2026-12-13

> 交接筆記。每次對話結束前**覆蓋**更新，只寫現況，不累加歷史。

## 現在在做什麼

#420（分支 `fix/restructure-last-city`）：重新規劃時把最後一個城市移到中間或刪掉，路線接不起來。改成回程日一定是最後一天、算在調整後的最後一個城市（使用者 2026-12-13 選 A：精靈和聊天顯示的天數就是套用後的天數）；變成最後的城市不要它的移動日，原本的最後一個城市移到中間時新增一個移動日。精靈與聊天共用 `src/lib/restructureCities.ts` 的 `relinkCities`，伺服器在 `src/lib/restructureItinerary.ts`；聊天不再擋這兩種路線。PLAN-007 已完成（父 issue #404 已關）；行程頁的「可以換」標記 #418 仍等 #416。

朋友 Pierce 在做 UI：設計系統改用 shadcn/ui（[ADR-0015](adr/0015-shadcn-ui-as-component-standard.md)，`src/components/ui/` 檔名改小寫、`cn` 改從 `@/lib/utils` 匯入）、`/dev/design` 的行程頁 mockup（含聊天的設計，PR #403）。聊天面板（`src/components/chat/ChatPanel.tsx`）由我們先改，Pierce 之後再調；新 UI 先用 shadcn 元件做堪用版，視覺之後由他調。

[PLAN-004](plans/PLAN-004-itinerary-chat.md)（父 issue #367）只剩在正式網站錄示範對話（#374），之後關 #374、#367。

## 下一步

1. #420 開 PR、等 CI 與使用者「合併」；合併後使用者用手機在正式網站試聊天改城市（含移動、刪掉最後一個城市），沒問題再做 #365（刪精靈前端）。再跑 `eval-chat` 要先問（R1）。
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
