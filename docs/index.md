# ai-travel-agent 文件

這是專案的知識庫。待辦與路線圖不在這裡，請看 GitHub Issues。

| 想知道                              | 去哪看                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| 現在做到哪、下一步                  | GitHub Issues 與 PR，查法見 [STATUS](STATUS.md)                                        |
| 系統長怎樣                          | [架構](architecture.md)                                                                |
| 這個詞指什麼                        | [詞彙表](glossary.md)                                                                  |
| 某功能現在怎麼運作                  | [功能總覽](features/index.md)                                                          |
| 為什麼這樣決定                      | [決策紀錄](adr/README.md)                                                              |
| 某功能的規格與任務                  | [計畫](plans/README.md)                                                                |
| 怎麼量測花費、排查                  | [Runbook](runbook.md)                                                                  |
| 第一次部署到 Vercel + Neon          | [部署](deploy.md)                                                                      |
| 用了哪些外部資料、條款與出處        | [資料來源](data-sources.md)                                                            |
| UI 長怎樣、正在探索什麼、使用者偏好 | [DESIGN.md](../DESIGN.md)、[探索中](design/brief.md)、[UI 偏好](design/preferences.md) |

## 遷移中的舊文件

以下文件來自舊的文件系統（[ADR-0001](adr/0001-docs-and-task-management.md)），內容可能過期，以程式碼為準，會陸續遷移到 features、ADR 或 architecture：

- [API 總覽](api-overview.md)、[lib 說明](lib.md)、[資料庫](database.md)、[功能與技術對照](feature-tech-map.md)
- [元件](components.md)、[hooks](hooks.md)、[Google APIs](google-apis.md)、[Places 類型](google-places-types.md)、[scripts 分析](scripts-analysis.md)
- [使用者故事：行程編輯](user-stories-itinerary-editing.md)
- [開發歷程](process.md)：已停止新增，歷史改看 git 與 PR
- 根目錄的 `plan/`：尚未搬進 [docs/plans](plans/README.md)
