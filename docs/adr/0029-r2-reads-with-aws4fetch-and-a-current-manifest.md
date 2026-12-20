# ADR-0029：R2 用 aws4fetch 讀寫，伺服器依 R2 上的「目前版本」檔決定讀哪一版

日期：2026-12-20
狀態：Accepted

## 背景

[ADR-0021](0021-osm-places-as-country-files-on-r2.md) 決定地點檔放 Cloudflare R2 的私人 bucket，伺服器用 S3 相容 API 與唯讀金鑰讀取。#480 要真的接上，還有兩件事沒決定：

- **用什麼呼叫 S3 API**：每個請求都要 AWS Signature V4 簽章。Vercel 的 Functions Storage 已偏高（2026-12-13 是 7.37 GB / 10 GB），不宜加大型套件。
- **讀哪一版**：R2 上會同時有好幾版（`jp-2026-12-17` 等），本機是列資料夾取最新；介紹檔（ADR-0026）要跟地點檔同一版。

## 決策

使用者 2026-12-20 決定：

1. **用 `aws4fetch`**：只負責替 `fetch` 加 SigV4 簽章，沒有相依套件，Cloudflare 的 R2 文件也用它。讀寫都經過 `src/lib/osm/r2.ts`。
2. **R2 上放 `current.json`**：記錄每個國家目前用哪一版。上傳腳本先傳地點檔與介紹檔，最後才改 `current.json`，所以伺服器不會讀到傳到一半的版本；換版不用重新部署。
3. **兩把金鑰**：Vercel 只放唯讀金鑰；可寫的金鑰只在本機上傳用。
4. **沒設定 R2 就讀本機**：開發與測試照舊讀 `.cache/osm/`，設了 R2 的環境變數才讀 R2。

## 考慮過的替代方案

- **`@aws-sdk/client-s3`**：功能完整，但有數 MB，會讓函式變大。
- **自己寫簽章**：不加套件，但要自己維護 SigV4，容易出錯。
- **環境變數指定版本**：最明確，但換版要改變數並重新部署。
- **列出 R2 的檔案取最新**：上傳到一半時可能讀到不完整的版本，每次還多一個列表請求（Class A，額度較少）。

## 後果

- 已經載入舊版的函式實例會用到它結束，換版後新舊版會並存一段時間；行程存的是地點複本（ADR-0021），不受影響。
- 讀 `current.json` 或地點檔失敗時，這次生成退回 Google 來源（ADR-0021）；已存的 OSM 行程編輯時回 503（#478）。
- 要新增 R2 的環境變數（`.env.example`、`docs/deploy.md`），以及上傳腳本 `npm run osm-upload`（`docs/runbook.md`）。

## 相關

[ADR-0021](0021-osm-places-as-country-files-on-r2.md)、[ADR-0026](0026-llm-place-descriptions-for-osm-trips.md)、#480、PLAN-010
