# 現況去哪裡看

這一頁是固定說明，不寫進度（[ADR-0058](adr/0058-progress-in-issues.md)）。

| 想知道                   | 指令                                                  |
| ------------------------ | ----------------------------------------------------- |
| 正在做什麼               | `gh issue list --label in-progress`、`gh pr list`     |
| 某件事做到哪、下一步     | `gh issue view <編號> --comments`，看最後一則「交接」 |
| 要使用者動手的事         | `gh issue list --label needs-user`                    |
| 等使用者決定的事         | `gh issue list --label needs-decision`                |
| 最近完成什麼             | `gh pr list --state merged --limit 10`                |
| 目前有哪些分支在別處開著 | `git worktree list`                                   |

交接留言的格式見 `.claude/rules/git.md`；本機環境的設定與踩雷見 [runbook](runbook.md#本機開發的已知狀況)。
