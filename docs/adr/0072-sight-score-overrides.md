# ADR-0072：景點分數的錯誤用一份人工修正表更正

日期：2027-01-01
狀態：Accepted

## 背景

寧平評分後（#705），三谷遊船途中穿過的三座水洞（大洞、二洞、三洞）各拿到 8 分。試排時「大洞」跟「三谷碧洞」排在同一天，各算一站，其實是同一趟遊船。Claude 評分時只看得到名稱與類別，不知道水洞只有坐船才到得了。

現有的合併規則都用不上：水洞離遊船碼頭 1.5～2.8 公里，超過 `PART_OF_MAX_KM`（`partOf` 與 `COVERED_BY` 都受它限制）與 `SAME_VISIT_MAX_KM`。

## 決策

1. `src/lib/osm/sightScoreOverrides.ts` 的 `SIGHT_SCORE_OVERRIDES` 依 OSM id 列出修正後的分數與理由，優先於 Claude 的分數。目前只有這三座水洞，由使用者決定。
2. 把分數寫進地點檔時才套用；評分快取保留 Claude 原本的答案。沒有分數的地點不會因此有分數。

## 考慮過的替代方案

- **放寬合併距離**：影響所有國家，同名或相鄰的不同景點會被誤併。
- **直接改評分快取**：快取不進 git，重新評分或從別的電腦打包就會消失，也看不出誰改的。
- **從地點檔移除**：旅客指名要去時會找不到。

## 後果

- 水洞仍在地點檔裡，其他景點不夠時還是可能排到。
- 修正靠人工發現；OSM 重建該地點時 id 會變，修正就失效。
- 改了修正表要重新打包並上傳地點檔才生效。

## 相關

#705、[ADR-0031](0031-claude-sight-scores-in-osm-place-files.md)、[ADR-0062](0062-osm-same-site-days.md)、[ADR-0070](0070-covered-sights-and-long-park-stay.md)；`docs/features/osm-trips.md`
