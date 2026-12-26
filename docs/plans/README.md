# 計畫（Plans）

做之前寫的規格。檔名 `PLAN-NNN-<slug>.md`。完成後 `status: done`，持久知識遷移到 `docs/features/` 與 `docs/adr/`。

狀態流轉：`draft` → `approved`（使用者確認）→ `in-progress` → `done`。
進度只記在 GitHub Issues，計畫檔不勾選任務。

根目錄 `plan/` 的舊計畫尚未搬進來（[ADR-0001](../adr/0001-docs-and-task-management.md)）。

## 索引

| 編號                                                   | 標題                                                        | 狀態        | 父 issue |
| ------------------------------------------------------ | ----------------------------------------------------------- | ----------- | -------- |
| [PLAN-001](PLAN-001-portfolio-launch.md)               | 作品集上線（Vercel + Neon，符合 Google Maps Platform 條款） | in-progress | #196     |
| [PLAN-002](PLAN-002-llm-without-google-content.md)     | LLM 的輸入不放 Google 內容，Google 地點的文案改用模板       | done        | #262     |
| [PLAN-003](PLAN-003-any-airport.md)                    | 機場不再受固定清單限制                                      | done        | #300     |
| [PLAN-004](PLAN-004-itinerary-chat.md)                 | 行程聊天助理（v1）                                          | done        | #367     |
| [PLAN-005](PLAN-005-llm-to-claude-haiku.md)            | LLM 從 OpenAI 換成 Claude Haiku 5.5                         | done        | #333     |
| [PLAN-006](PLAN-006-mobile-layout.md)                  | 手機版（響應式網頁）                                        | done        | #344     |
| [PLAN-007](PLAN-007-chat-change-plan.md)               | 聊天助理的修改計畫（ADR-0016 實作）                         | done        | #404     |
| [PLAN-008](PLAN-008-place-source-evaluation.md)        | 評估換掉 Google 地點資料與地圖                              | done        | #444     |
| [PLAN-009](PLAN-009-osm-quality-gate.md)               | OSM 行程的品質關卡                                          | done        | #454     |
| [PLAN-010](PLAN-010-osm-trip-generation.md)            | 日本、韓國的行程改用 OpenStreetMap 產生                     | done        | #470     |
| [PLAN-011](PLAN-011-osm-opening-hours.md)              | OSM 行程排程參考營業時間                                    | done        | #503     |
| [PLAN-012](PLAN-012-chat-osm-place-facts.md)           | OSM 行程的聊天助理回答地點事實                              | done        | #523     |
| [PLAN-013](PLAN-013-chat-must-see-new-osm-cities.md)   | OSM 行程從聊天加新城市時先指定必去景點                      | done        | #536     |
| [PLAN-014](PLAN-014-rag-knowledge-and-place-search.md) | RAG：聊天回答日韓旅遊知識、用語意搜尋 OSM 地點              | done        | #545     |
| [PLAN-015](PLAN-015-osm-trip-map.md)                   | OSM 行程的地圖（MapLibre + OpenFreeMap）                    | done        | #585     |
| [PLAN-016](PLAN-016-osm-new-countries.md)              | 從熱門城市開始，把 OSM 行程擴到新國家                       | done        | #599     |
| [PLAN-017](PLAN-017-wanted-places.md)                  | 你選想去的地方，剩下的由產品排好                            | in-progress | #622     |

## 模板

```markdown
---
status: draft # draft | approved | in-progress | done
branch: plan-NNN-slug
issue: # 父 issue 編號，approved 後填寫
created: YYYY-MM-DD
---

# PLAN-NNN：標題

## 目標

為什麼做、解決什麼問題

## 非目標

這次不做的事

## 驗收條件

- 可驗證的條件（子 issue 的驗收依據）

## 邊界情況

空狀態、錯誤、極端輸入、沒有網路或 Google 回傳空結果

## 成本

驗證時會呼叫哪些付費 API、大約幾次

## 設計摘要

資料、流程、介面的重點；有取捨之處連到 ADR

## 任務拆解

1. 任務（→ 對應一張子 issue，approved 後在此填入編號）
2. 任務

## 完成後遷移清單

- [ ] 功能頁：docs/features/xxx.md
- [ ] ADR：docs/adr/xxxx-xxx.md
- [ ] glossary 新詞
```
