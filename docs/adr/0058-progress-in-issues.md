# ADR-0058：進度記在 issue 與 PR，STATUS.md 不再當交接筆記

日期：2026-12-27
狀態：Accepted

部分取代 [ADR-0001](0001-docs-and-task-management.md)：「現在在哪、下一步」的存放處。

## 背景

ADR-0001 把「現在在哪、下一步」放在 `docs/STATUS.md`，每次對話結束時整份覆蓋。當時預設一次只有一個對話。現在常同時開好幾個對話，各做各的分支，這個做法有三個問題：

- **一定會撞**：每個分支都改同一份檔案。2026-11-27 到 12-27，`main` 上 513 個非 merge commit 有 238 個改到它。11-12 之後把 `main` 合進分支的 13 次 merge，重播後 `STATUS.md` 衝突 3 次、`docs/adr/README.md` 2 次、`docs/plans/README.md` 1 次。
- **覆蓋會蓋掉別人的現況**：每個對話只知道自己的進度，卻要負責寫整個專案的現況。
- **內容混在一起**：已完成的事、待辦、環境踩雷都寫在裡面，跟 issue、PR、runbook 重複，也愈來愈長。

ADR 也有同樣的問題：編號在開工時就取，兩個分支可能拿到同一號；索引是表格，Prettier 會對齊欄寬，加一筆較長的標題就會改到每一列。

## 決策

1. **一個對話只寫自己的紀錄**。一個對話負責一個 issue、一個分支、一個 worktree（worktree 的準備步驟見 `CLAUDE.md` R8）。
2. **進度記在 issue**。開工時標 `in-progress`；完成一段工作（commit 或開 PR）、使用者說「交接」、或對話要中斷時，在 issue 留一則「交接」留言：做到哪、下一步、卡點、已決定的事與理由、試過但不行的做法。沒有 issue 的小改動寫在 PR description。做完一段就交接換新對話，不等對話長到自動壓縮：壓縮要把整段對話再處理一次，用量高，也會漏掉細節。
3. **原本寫在 STATUS 的內容各有去處**：

   | 內容                                   | 存放處                                     |
   | -------------------------------------- | ------------------------------------------ |
   | 正在做什麼                             | 標 `in-progress` 的 issue、開著的 PR       |
   | 下一步、待辦                           | issue                                      |
   | 要使用者動手的事（Vercel、Neon、試用） | issue 標 `needs-user`                      |
   | 等使用者決定的事                       | issue 標 `needs-decision`                  |
   | 已完成的事                             | PR description、已關閉的 issue             |
   | 環境設定與踩雷                         | `docs/runbook.md`                          |
   | 已知限制                               | 功能頁，加上標 `known-limitation` 的 issue |

4. **`docs/STATUS.md` 只留固定說明**：列出查現況的指令，不寫任何進度，平常不改。
5. **ADR 合併前才編號**。草稿檔名用 `draft-<slug>.md`，標題不寫編號，也不加進索引。使用者通過後，合併前先把最新的 `main` 合進分支，再取下一號、改檔名、加進索引。
6. **索引改成清單**：`docs/adr/README.md` 與 `docs/plans/README.md` 的索引從表格改成一行一筆，新增一筆只動一行。

## 考慮過的替代方案

- **維持現狀，衝突時再解**：衝突本身不難解，但要判斷兩份「現況」哪句還對，容易留下過期內容。
- **每個分支一份狀態檔（`docs/status/<分支>.md`）**：不會衝突，但合併後要清理，看全貌要開很多檔，也跟 issue 重複。
- **只在合併後更新 STATUS**：衝突變少，但 `main` 必須走 PR，每次合併都要多一個只改文件的 PR，正是 ADR-0001 想避免的事。
- **在 `.gitattributes` 設 `merge=union`**：兩邊的內容都會留下，覆蓋式的筆記會變成新舊並存。
- **用 GitHub Projects 看板**：多一個要手動同步的地方，標籤已經夠用；之後有需要再加。
- **刪掉 `STATUS.md`**：不少文件連到它，留一頁固定說明成本很低。

## 後果

- 開新對話時改成跑 `gh issue list --label in-progress`、`gh issue list --label needs-user`、`gh pr list`，再用 `gh issue view <編號> --comments` 讀交接留言。沒有網路或 token 到期時看不到現況。
- 交接留言是公開的：未修的漏洞細節、正式站網址、個人資料不能寫進去。
- 看全貌要查 GitHub，不能只打開一個檔案。
- 兩個 PR 同時在最後一行加索引，或同時取號，仍可能衝突；一次合併一個 PR，解法固定是兩行都留、後合併的改號。
- 這只解決文件的衝突。會改到同一批程式碼的 issue 仍要排先後。
- 一次性工作：新增 `in-progress`、`needs-user` 標籤；把 STATUS 現有內容搬到上表的去處；修改 `CLAUDE.md`、`.claude/rules/git.md`、`.claude/rules/docs.md`、`.claude/commands/doc-audit.md`、`docs/index.md`。

## 相關

[ADR-0001](0001-docs-and-task-management.md)、[ADR-0002](0002-pr-flow-with-scoped-token.md)、`CLAUDE.md` 第 1、7、8、9 節
