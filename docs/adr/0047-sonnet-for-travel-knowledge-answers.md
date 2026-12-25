# ADR-0047：旅遊知識的回答那次呼叫改用 Claude Sonnet 5.6

日期：2026-12-25
狀態：Accepted

## 背景

聊天回答旅遊知識時，Claude 讀英文 Wikivoyage 段落、寫成中文（[ADR-0044](0044-wikivoyage-as-chat-travel-knowledge-source.md)、[ADR-0046](0046-classifier-writes-english-query-for-knowledge-search.md)）。預設模型 Haiku 5.5（[ADR-0012](0012-llm-provider-claude.md)）會把原文的意思寫反（#571）：South Korea 條目說喝酒時頭要「轉開、避開長輩」（turn your head away from seniors），回覆卻寫「轉向長輩」。段落有交到模型手上，所以不是檢索的問題。旅客照著做會失禮，而且從回覆看不出來是錯的。

2026-12-25 用同一個問題、同樣的段落比較，回覆逐則對照原文：

| 做法                       | 喝酒禮節寫錯方向      | 平均時間 | 每則回答的費用 |
| -------------------------- | --------------------- | -------- | -------------- |
| Haiku 5.5，low（原本）     | 3／5                  | 1.9 秒   | 約 US$0.0004   |
| Haiku 5.5，low，提示加規則 | 3／5                  | 1.8 秒   | 約 US$0.0004   |
| Haiku 5.5，medium          | 1／5，驗收時又有 1／5 | 3.0 秒   | 約 US$0.0005   |
| Haiku 5.5，high            | 1／10                 | 5.2 秒   | 約 US$0.0008   |
| **Sonnet 5.6，medium**     | **0／10**             | 3.2 秒   | 約 US$0.009    |

- 東京一日券：medium 的驗收有一則把涵蓋的地區寫成不包含。high 與 Sonnet 各問 5 次都沒寫錯，但這 10 則都沒提到那些地區，所以不能證明這個錯誤已經解決。
- Haiku 偶爾在中文裡夾英文單字（high 的 15 則有 2 則），Sonnet 的 15 則沒有。
- 樣本小，只看得出明顯的差別，不能保證 Sonnet 永遠不會寫反。

## 決策

1. **只有回答旅遊知識的那次呼叫用 Sonnet 5.6**，思考程度 medium。分類、行程回覆與其他呼叫維持預設模型。
2. 模型寫成 `src/lib/chat/assistant.ts` 的具名常數，經由 `generateObject` 既有的 `model` 參數傳入。`LLM_MODEL` 只換預設模型，不影響這一次呼叫。
3. 拒答、截斷、格式不符的處理不變：當成失敗，不存訊息或回固定文字。
4. 聊天的每人與全站則數上限不變，也不依次數或題目難度分流：先顧回答的品質。上線約一個月後看 Anthropic Console 的實際花費，超過使用者願意付的金額，再替 Sonnet 加每日次數上限、超過改用 Haiku。

## 考慮過的替代方案

- **Haiku 5.5 high**：便宜約 12 倍，但 10 次仍寫反 1 次，而且最慢。
- **提示加「方向與否定照原意」**：沒有效果。
- **再呼叫一次模型檢查**：多一次等待；用同一個模型檢查，可能看不出自己的錯。
- **出處卡附英文原文**：不會減少錯誤，只讓看得懂英文的旅客自己核對。可以之後再加。
- **所有聊天呼叫都換 Sonnet**：行程回覆沒有看到這個問題，花費會多很多。

## 後果

- 一則旅遊知識訊息從約 US$0.001 變成約 US$0.01。最壞的情況是一天的全站則數（`src/lib/quota.ts` 的 `QUOTAS.chat`）全是旅遊知識，約 US$5；原本估計整個聊天一天約 US$1，那裡的註解已更新。
- `src/lib/dailyBudget.ts` 只數呼叫次數、不看金額，所以金額的最後防線是 Anthropic Console 的花費上限，要確認有設。
- 回覆比原本慢約 1.3 秒，比 Haiku high 快。
- 專案開始同時用兩個模型：`eval-chat` 的費用估算依模型計價；`UsageMeasurement` 不分模型，各模型的花費看 Console。
- Sonnet 5.6 多一種結束原因 `schema_enforcement_failed`，`src/lib/llm.ts` 當成格式不符。

## 驗收

- `eval-chat` 的 `w-drinking` 連跑 5 次都沒有寫反，其他 `o-knowledge`、`w-*` 案例仍通過；`w-day-pass` 的回覆逐則對照原文。執行前依 R1 先問。

### 驗收結果（2026-12-25，28 次呼叫、約 US$0.12，Google 0 次）

**達標**：10 則旅遊知識案例全過，`w-drinking` 連跑 5 次方向都對，平均每則 3.6 秒。每則回覆都對照過條目原文，沒有意思相反的地方。`w-day-pass` 這次也沒提到先前寫反的地區，所以那個錯誤只能說沒再出現，不能證明已解決；案例檢查留著。

## 相關

#571、#551；`src/lib/chat/assistant.ts`、`src/lib/llm.ts`、`src/lib/quota.ts`、`scripts/eval-chat.ts`
