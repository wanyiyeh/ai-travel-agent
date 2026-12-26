# 決策紀錄（ADR）

一個決策一個檔案，檔名 `NNNN-<slug>.md`（四位數編號）。只記錄「有取捨的決定」，不記過程細節。只新增不改寫；被推翻時把狀態改成 `Superseded by ADR-XXXX`。

## 索引

| 編號 | 標題                                                                                                                                               | 狀態                         | 日期       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------- |
| 0001 | [文件與任務管理：Issues + git + STATUS + plans](0001-docs-and-task-management.md)                                                                  | Accepted                     | 2026-10-19 |
| 0002 | [保留 PR 合併，Claude 以受限 token 操作 git 與 GitHub](0002-pr-flow-with-scoped-token.md)                                                          | Accepted                     | 2026-10-19 |
| 0003 | [作品集上線使用 Vercel + Neon，兩者都在新加坡](0003-vercel-and-neon.md)                                                                            | Accepted                     | 2026-10-20 |
| 0004 | [Google 地點內容只存 place ID 與 30 天內的座標](0004-google-maps-content-storage.md)                                                               | Accepted                     | 2026-10-20 |
| 0005 | [列表由伺服器補查名稱與地址，地點詳情改用 Places UI Kit](0005-place-display-hybrid.md)                                                             | Accepted                     | 2026-10-20 |
| 0006 | [每個座標附上取得時間，超過 30 天就刪除](0006-coordinate-expiry.md)                                                                                | Accepted                     | 2026-10-23 |
| 0007 | [本機開發與整合測試用 Docker 跑 Postgres，CI 用 Postgres service](0007-local-postgres-docker.md)                                                   | Accepted                     | 2026-10-23 |
| 0008 | [LLM 的輸入不放任何 Google Maps 內容，Google 地點的文案改用模板](0008-no-google-content-in-llm-input.md)                                           | Accepted                     | 2026-10-25 |
| 0009 | [移動日的交通留在 stops 裡、標記成交通站，早餐改由規則挑選](0009-transit-leg-as-pinned-stop.md)                                                    | Accepted                     | 2026-10-26 |
| 0010 | [午餐、點心、晚餐可以在當天拖拉，位置存成「前面有幾站」；餐點可以刪除](0010-draggable-meals.md)                                                    | Accepted                     | 2026-10-27 |
| 0011 | [機場資料改用開放資料產生，人工清單只做覆寫](0011-airport-data-from-open-sources.md)                                                               | Accepted                     | 2026-10-28 |
| 0012 | [LLM 從 OpenAI 換成 Claude API](0012-llm-provider-claude.md)                                                                                       | Accepted                     | 2026-11-22 |
| 0013 | [聊天助理由伺服器分類訊息、決定能輸出什麼，修改一律提案再確認](0013-chat-server-side-authorization.md)                                             | Accepted（部分被 0016 取代） | 2026-11-24 |
| 0014 | [「重新規劃行程」改由聊天進入，精靈在聊天版驗收後刪除](0014-restructure-via-chat.md)                                                               | Accepted（部分被 0019 取代） | 2026-11-24 |
| 0015 | [設計系統改以 shadcn/ui 為標準，深色模式改用 `.dark` class](0015-shadcn-ui-as-component-standard.md)                                               | Accepted                     | 2026-12-07 |
| 0016 | [聊天助理把要求組成一份修改計畫，一次預覽、一次確認、整份套用](0016-chat-change-plan.md)                                                           | Accepted（部分被 0018 取代） | 2026-12-06 |
| 0017 | [重新規劃時，回程日算在調整後的最後一個城市](0017-return-day-counts-toward-last-city.md)                                                           | Accepted                     | 2026-12-13 |
| 0018 | [聊天助理有合理的預設就先給修改計畫，不先反問；可以推薦城市](0018-chat-proposes-before-asking.md)                                                  | Accepted                     | 2026-12-13 |
| 0019 | [刪除重新規劃精靈，聊天不接精靈的順路推薦](0019-remove-restructure-wizard-without-recommendation-tool.md)                                          | Accepted                     | 2026-12-13 |
| 0020 | [以「依國家整套換成 OpenStreetMap」為方向，通過品質關卡才切換](0020-osm-by-country-after-quality-gate.md)                                          | Accepted（部分被 0021 取代） | 2026-12-15 |
| 0021 | [OSM 地點依國家打包成一個檔放 R2，伺服器在記憶體裡篩選；Neon 只存行程用到的地點](0021-osm-places-as-country-files-on-r2.md)                        | Accepted                     | 2026-12-19 |
| 0022 | [地點與交通時間各有一個用自己詞彙的來源介面，依行程來源切換，逐國移除 Google](0022-place-source-interface-for-removing-google.md)                  | Accepted（部分被 0023 取代） | 2026-12-19 |
| 0023 | [地點種類沿用現有的分類名稱，當成自己的分類表；介面只拿掉真正綁著 Google 的部分](0023-keep-place-type-names-as-own-vocabulary.md)                  | Accepted                     | 2026-12-19 |
| 0024 | [OSM 地點的 place ID 帶 `osm:` 前綴，存檔與刪座標看地點本身判斷來源](0024-osm-place-id-marks-its-source.md)                                        | Accepted                     | 2026-12-19 |
| 0025 | [地點來源由請求範圍決定，不一路當參數傳；OSM 請求裡 `googleFetch` 一律拒絕](0025-request-scoped-place-source.md)                                   | Accepted                     | 2026-12-19 |
| 0026 | [OSM 地點的介紹在打包時由 LLM 預先寫好，另存依城市切分的介紹檔](0026-llm-place-descriptions-for-osm-trips.md)                                      | Accepted（部分被 0027 取代） | 2026-12-20 |
| 0027 | [只替知名的 OSM 地點寫介紹，並給模型城市與位置](0027-describe-only-known-osm-places.md)                                                            | Accepted                     | 2026-12-20 |
| 0028 | [沒有介紹的 OSM 三餐與住宿，名稱下方用程式組一行種類與料理](0028-kind-line-for-undescribed-osm-meals.md)                                           | Accepted                     | 2026-12-20 |
| 0029 | [R2 用 aws4fetch 讀寫，伺服器依 R2 上的「目前版本」檔決定讀哪一版](0029-r2-reads-with-aws4fetch-and-a-current-manifest.md)                         | Accepted                     | 2026-12-20 |
| 0030 | [OSM 的 wikidata 要確認是地點本身才採用；宗教場所只收白名單裡的宗教](0030-verify-wikidata-is-the-place-and-allow-listed-religions.md)              | Accepted                     | 2026-12-20 |
| 0031 | [OSM 景點的 Claude 評分在打包後另跑一次、寫進地點檔](0031-claude-sight-scores-in-osm-place-files.md)                                               | Accepted                     | 2026-12-20 |
| 0032 | [人工確認過的譯名不做 wikidata 標籤檢查](0032-human-confirmed-translations-skip-wikidata-label-check.md)                                           | Accepted                     | 2026-12-20 |
| 0033 | [OSM 營業時間用自己寫的子集解析器，看不懂就當「不知道」](0033-osm-opening-hours-own-subset-parser.md)                                              | Accepted                     | 2026-12-21 |
| 0034 | [OSM 的街區（明洞、仁寺洞）由 Claude 評分決定是不是景點](0034-osm-districts-as-sights-by-claude-score.md)                                          | Accepted                     | 2026-12-21 |
| 0035 | [晚上才熱鬧的街區由 Claude 標記，排成晚餐後的固定行程](0035-osm-night-districts-as-evening-events.md)                                              | Accepted                     | 2026-12-24 |
| 0036 | [OSM 行程的聊天助理用地點檔的資料回答地點事實，不接 Google 地圖工具](0036-chat-answers-place-facts-from-osm.md)                                    | Accepted                     | 2026-12-24 |
| 0037 | [OSM 行程從聊天加新城市時，必去景點在伺服器用地點檔比對，當成一般景點排進新城市的行程](0037-chat-must-see-sights-for-new-osm-cities.md)            | Accepted                     | 2026-12-25 |
| 0038 | [聊天改城市時，新城市被排在回程城市後面，伺服器把它移到回程城市前面；新城市排在最前面時不多出一天](0038-chat-moves-new-city-before-return-city.md) | Accepted                     | 2026-12-25 |
| 0039 | [聊天推薦城市時，由模型在同一則回覆附上交通方式、約略時數與建議天數，標示僅供參考](0039-chat-recommends-cities-with-estimated-transit.md)          | Accepted                     | 2026-12-25 |
| 0040 | [開放 OSM 行程給所有使用者，範圍由環境變數 `OSM_PUBLIC_COUNTRIES` 的國家清單決定](0040-osm-for-everyone-by-env-country-list.md)                    | Accepted                     | 2026-12-25 |
| 0041 | [韓國帶 wikidata 的行政洞邊界（admin_level 8）也匯入成街區，日本不收](0041-korean-admin-dong-boundaries-as-districts.md)                           | Accepted                     | 2026-12-25 |
| 0042 | [行政洞邊界的街區另外給評分名額，不跟地名街區搶](0042-boundary-districts-get-their-own-shortlist-quota.md)                                         | Accepted                     | 2026-12-25 |
| 0043 | [韓國只標成建築、帶 wikidata 的知名地點匯入成「地標」，由 Claude 評分決定是不是景點](0043-known-buildings-as-landmarks-by-claude-score.md)         | Accepted                     | 2026-12-25 |
| 0044 | [聊天的旅遊知識來自英文 Wikivoyage，回答附出處與授權](0044-wikivoyage-as-chat-travel-knowledge-source.md)                                          | Accepted                     | 2026-12-25 |
| 0045 | [RAG 的 embedding 用本機多語模型，向量打包成檔案](0045-local-multilingual-embedding-and-vector-files.md)                                           | Accepted                     | 2026-12-25 |
| 0046 | [旅遊知識的檢索改用英文查詢，由分類訊息的那次 Claude 呼叫順便寫出](0046-classifier-writes-english-query-for-knowledge-search.md)                   | Accepted                     | 2026-12-25 |
| 0047 | [旅遊知識的回答那次呼叫改用 Claude Sonnet 5.6](0047-sonnet-for-travel-knowledge-answers.md)                                                        | Accepted                     | 2026-12-25 |
| 0048 | [聊天依描述找地點時，由 Claude 從附近的候選挑，不建地點的向量索引](0048-claude-picks-nearby-places-for-chat-requests.md)                           | Accepted                     | 2026-12-25 |
| 0049 | [OSM 行程漏掉代表景點時，讓它當其中一天的主景點，當天扣掉往返交通](0049-osm-landmark-anchors-a-day.md)                                             | Accepted                     | 2026-12-26 |
| 0050 | [OSM 行程的地圖用 MapLibre 加 OpenFreeMap，跟 Google 地圖分成兩個元件](0050-maplibre-openfreemap-for-osm-trip-maps.md)                             | Accepted                     | 2026-12-26 |
| 0051 | [OSM 行程每天的午餐都在當天景點附近找](0051-osm-lunch-by-the-days-sights.md)                                                                       | Accepted                     | 2026-12-26 |
| 0052 | [新國家的 OSM 只替熱門城市的知名地點寫中文名稱與介紹，由 Claude Code session 寫](0052-session-names-and-describes-popular-osm-sights.md)           | Accepted                     | 2026-12-26 |
| 0053 | [OSM 行程漏掉任何一個最高分的代表景點時都補排，不只看第一個](0053-osm-tied-landmarks.md)                                                           | Accepted                     | 2026-12-26 |
| 0054 | [越南有 Wikidata 條目的宗教用地算宗教場所](0054-religious-land-with-wikidata-as-worship-in-vietnam.md)                                             | Accepted                     | 2026-12-26 |
| 0055 | [OSM 行程的一日遊先看 15～40 公里內的頂級景點](0055-osm-nearby-landmark-day-trip.md)                                                               | Accepted                     | 2026-12-26 |
| 0056 | [旅客想去的地方先排，空檔再由產品補；排不下的列出原因，失敗時不改用其他流程](0056-wanted-places-before-filling.md)                                 | Accepted                     | 2026-12-26 |
| 0057 | [OSM 行程補代表景點時多試幾天、幾個景點，空白的天另外補滿](0057-osm-try-more-landmarks-and-days.md)                                                | Accepted                     | 2026-12-27 |

## 模板

```markdown
# ADR-NNNN：用決定本身當標題

日期：YYYY-MM-DD
狀態：Proposed | Accepted | Superseded by ADR-XXXX

## 背景

當時遇到什麼問題、有什麼限制，逼你要做這個決定

## 決策

最後選了哪個方案

## 考慮過的替代方案

- 方案 A：否決理由

## 後果

往後的程式碼與流程因此要遵守什麼；有哪些代價

## 相關

功能頁、plan、issue、程式碼路徑
```
