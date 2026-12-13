# ADR-0019：刪除重新規劃精靈，聊天不接精靈的順路推薦

日期：2026-12-13
狀態：Accepted

## 背景

[ADR-0014](0014-restructure-via-chat.md) 決定重新規劃改由聊天進入，聊天版驗收後刪除精靈（`src/components/RestructurePanel.tsx`），並寫「新城市的推薦接既有的 `transit-recommendations`」。實作時聊天沒有接這個端點；[ADR-0018](0018-chat-proposes-before-asking.md) 改成讓模型憑自己的知識推薦 2～3 個城市，並把「給助理一個推薦城市工具」留到刪精靈前再評估（#365）。

精靈有、聊天沒有的功能：

| 精靈的功能                                                                                               | 聊天現況                                            |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 順路推薦，附交通方式、時數、建議天數（`src/app/api/v1/itinerary/[id]/transit-recommendations/route.ts`） | 模型憑知識推薦，沒有交通資訊                        |
| 新城市先指定必去景點（`lockedAttractions`）                                                              | 一律送空的；改完城市後可再請聊天加景點              |
| 手動選每個城市保留哪幾天                                                                                 | 一律用 `src/lib/chat/restructureProposal.ts` 的預設 |
| 加城市時用 Google 搜尋名稱                                                                               | 確認時才查地點，查不到整份不套用                    |

順路推薦只呼叫 Claude，結果依機場、路線快取 30 天，依行程永久快取，每次算一次 AI 編輯額度。

## 決策

- 刪除精靈的前端與入口，不先給聊天加推薦城市工具。
- 上表聊天沒有的功能寫進 `docs/features/itinerary-chat.md` 的已知限制。
- restructure 端點保留，行為不變。
- `transit-recommendations` 端點與它的三個快取表（`AirportRecommendationCache`、`TransitRecommendationCache`、`ItineraryRecommendationCache`）刪除精靈後就沒有呼叫者，另開 issue 處理（#433），不在刪精靈的 PR 裡改 schema。
- 本 ADR 取代 ADR-0014「新城市的推薦接既有的 `transit-recommendations`」這一句。

## 考慮過的替代方案

- **先給聊天加推薦城市工具，再刪精靈**：推薦有交通方式與時數，但請它推薦時多一次 Claude 呼叫（快取命中時除外），回覆變慢，工具迴圈也要另外驗證。#428 之後聊天的推薦已可用；剩下「只有一個城市時偶爾排不出接得上回程的路線」是 `planRestructure` 的航班檢查擋下，推薦工具解決不了。
- **暫時保留精靈**：兩套入口都要維護，跟 ADR-0014 的收斂方向相反。
- **同一個 PR 一起刪端點與快取表**：範圍變大，還要改 schema、寫 migration；分開比較好審，也方便之後決定要不要改做推薦工具。

## 後果

- 重新規劃只有聊天一個入口。新城市的必去景點要分兩步：先改城市，再加景點。
- 推薦城市沒有交通時間；實際使用後覺得不夠，再開 issue 加工具，可以沿用 `transit-recommendations` 的提示與快取（端點刪除前）。
- glossary「重新規劃」、`docs/architecture.md`、相關功能頁改成以聊天為入口。

## 相關

#365、[ADR-0014](0014-restructure-via-chat.md)、[ADR-0018](0018-chat-proposes-before-asking.md)、[PLAN-004](../plans/PLAN-004-itinerary-chat.md)、`src/components/RestructurePanel.tsx`、`src/app/api/v1/itinerary/[id]/transit-recommendations/route.ts`
