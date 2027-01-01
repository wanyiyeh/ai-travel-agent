# ADR-0077：標籤不在匯入範圍的知名景點，用 OSM 編號逐一指名匯入

日期：2027-01-01
狀態：Accepted

## 背景

香港、澳門有些知名景點不在地點檔裡（#729），因為它們的 OSM 標籤不在匯入範圍（`src/lib/osm/importFeatures.ts` 的 `CATEGORY_TAGS`）：海洋公園標成度假村、大館標成藝文中心、議事亭前地與官也街標成步行街。

只標成建築的景點（尖沙咀鐘樓、盧家大屋、東望洋燈塔）可以把港澳加進 `LANDMARK_COUNTRIES` 解決（[ADR-0043](0043-known-buildings-as-landmarks-by-claude-score.md)），但上面這些不是建築。香港有 Wikidata 條目、現有規則與地標都收不到的物件有上千個，多半是露營地、體育館、巴士站、燈塔與地名，不能全部匯入。

## 決策

1. **用 OSM 編號指名**：`importFeatures.ts` 新增 `NAMED_SIGHTS`，依國家列出 OSM 編號與它該算的觀光種類（`attraction` 或 `theme_park`）。匯入時另外取出這些物件，補上 `tourism` 標籤，之後跟一般景點一樣處理。
2. **分數仍由 Claude 決定**：指名只保證匯入。多數景點有 Wikidata 條目，照現有規則進評分名單；昂坪纜車、淺水灣泳灘、石澳泳灘擠不進名單，另外加進 `ALWAYS_SCORED`（[ADR-0067](0067-named-singapore-sights-always-scored.md)）。
3. **編號失效要看得到**：匯入後印出清單裡找不到的編號。
4. 其他國家的匯入結果不變。

第一批名單：

| 地區 | 景點               | OSM 編號      | 種類         |
| ---- | ------------------ | ------------- | ------------ |
| 香港 | 香港海洋公園       | `r3676813`    | `theme_park` |
| 香港 | 大館               | `w591035975`  | `attraction` |
| 香港 | PMQ 元創方         | `w242554453`  | `attraction` |
| 香港 | 昂坪纜車           | `w26351045`   | `attraction` |
| 香港 | 摩羅上街           | `w148228877`  | `attraction` |
| 香港 | 淺水灣泳灘         | `w155997180`  | `attraction` |
| 香港 | 石澳泳灘           | `w97700177`   | `attraction` |
| 香港 | 文武廟（荷李活道） | `w1300658311` | `attraction` |
| 澳門 | 議事亭前地         | `w192573684`  | `attraction` |
| 澳門 | 官也街             | `w183607324`  | `attraction` |
| 澳門 | 東望洋炮台         | `w404669396`  | `attraction` |
| 澳門 | 戀愛巷             | `w306982652`  | `attraction` |
| 澳門 | 黑沙海灘           | `w229205167`  | `attraction` |

## 考慮過的替代方案

- **用名稱指名**（`SIGHT_MALLS` 的做法）：議事亭前地、戀愛巷各有好幾段同名的路，會匯入多筆。
- **放寬標籤**（度假村、藝文中心、步行街都收）：會收進大量社區文娛中心與普通街道。
- **港澳開啟日本的額外種類**（`EXTRA_TYPE_COUNTRIES`）：能收到海灘與纜車站，但一次帶進許多種類，海洋公園、大館、步行街仍然收不到。
- **在 OSM 上補標籤**：要靠社群編輯，不在本專案範圍。

## 後果

- 名單靠人工維護，OSM 重畫物件時編號會變，要看匯入時印出的提醒更新。
- 線狀的景點（官也街）只取線的中點當位置。昂坪纜車的中點在山上，改用路線在東涌站的那一端（`atLineEnd`）；那裡離 Wikidata 的座標太遠，連結會被拒絕（ADR-0030），所以沒有熱門度。
- 文武廟只標成建築，港澳加進 `LANDMARK_COUNTRIES` 後仍擠不進地標的評分名額，所以一併指名。
- 港澳要重新匯入、打包；兩地還沒上傳，不影響現有行程。

## 相關

#729、[ADR-0043](0043-known-buildings-as-landmarks-by-claude-score.md)、[ADR-0067](0067-named-singapore-sights-always-scored.md)、`src/lib/osm/importFeatures.ts`、`scripts/osm-import.ts`
