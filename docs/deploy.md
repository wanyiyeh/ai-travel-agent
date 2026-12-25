# 部署（Vercel + Neon）

第一次上線的設定步驟（PLAN-001 #213，[ADR-0003](adr/0003-vercel-and-neon.md)）。帳號操作由使用者在各網站完成；秘密只填進各平台，不寫進任何檔案或對話。

## 0. 先做

- GitHub 開啟兩步驟驗證（Vercel 用 GitHub 登入，就跟著受保護）。
- 本機 `.env` 能跑 `npm run dev:free`，`npm run build` 通過。

## 1. Neon（資料庫）

1. 用 GitHub 登入 [Neon](https://neon.com)，建立專案：名稱 `ai-travel-agent`、Postgres 16、地區 **AWS Asia Pacific (Singapore)**。地區建立後不能改。
2. 預設資料庫改名或新建為 `travel`（正式環境）；再新建一個 `travel_mock`（preview 用，名稱要含 `mock`，`MOCK_PLACES` 才肯用）。
3. 在 Connect 視窗各複製兩種連線字串：
   - **Pooled**（主機名稱有 `-pooler`）：給 Vercel 執行時用，後面加上 `&connect_timeout=15&pgbouncer=true`（免費方案閒置 5 分鐘會休眠，第一次連線較慢）。
   - **Direct**（沒有 `-pooler`）：只給本機跑 migration 用。
4. 在本機套用資料表結構（用 Direct 字串，兩個資料庫各跑一次）：
   ```bash
   DATABASE_URL="<travel 的 direct 字串>" npx prisma migrate deploy
   DATABASE_URL="<travel_mock 的 direct 字串>" npx prisma migrate deploy
   ```

之後每次有新的 migration：先對 Neon 跑 `migrate deploy`，再合併要用到它的程式。Migration 要向前相容（舊程式在新結構上也能跑），因為 Vercel 可以退回上一版程式，但不會退回 migration。

## 2. Vercel（網站）

1. 用 GitHub 登入 [Vercel](https://vercel.com)（Hobby）。安裝 Vercel 的 GitHub App 時選 **Only select repositories → `ai-travel-agent`**。
2. Add New → Project → 匯入這個 repo，Framework 會自動選 Next.js。**先不要按 Deploy**，先設環境變數（Settings → Environment Variables，依環境分開填）：

| 變數                                                      | Production                                        | Preview                                                                                               |
| --------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                            | `travel` 的 pooled 字串                           | `travel_mock` 的 pooled 字串                                                                          |
| `ANTHROPIC_API_KEY`                                       | 正式用的 key（Claude Console 另建，不用開發用的） | 不設                                                                                                  |
| `GOOGLE_PLACES_API_KEY`                                   | 真的 key                                          | `mock-not-used`（mock 模式不會送出）                                                                  |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`                         | 瀏覽器 key                                        | 不設（preview 的地圖與地點詳情不載入，避免計費）                                                      |
| `AUTH_SECRET`                                             | 新產生一組                                        | 另產生一組                                                                                            |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`                   | OAuth 用戶端                                      | 不設（preview 只能用訪客身分）                                                                        |
| `ADMIN_EMAILS`                                            | 自己的 email                                      | 不設                                                                                                  |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Turnstile 的 key                                  | Cloudflare 的測試 key（`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`，永遠通過） |
| `CRON_SECRET`                                             | 新產生一組                                        | 不設                                                                                                  |
| `MOCK_AI` / `MOCK_PLACES`                                 | 不設                                              | `1` / `1`                                                                                             |

產生隨機字串：`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`。

3. Deploy。函式地區由 `vercel.json` 的 `regions` 設成新加坡（`sin1`），部署後在 Settings → Functions 確認。
4. Settings → Deployment Protection → **Vercel Authentication：Standard Protection**（preview 要登入 Vercel 才能看，正式網址公開）。

## 3. 正式網域

部署完成後拿到網址（例如 `https://<專案>.vercel.app`），到下面三處加上它：

- **Google OAuth 用戶端**（Google Auth Platform → 用戶端）：已授權的 JavaScript 來源加 `https://<網域>`；重新導向 URI 加 `https://<網域>/api/auth/callback/google`。
- **瀏覽器 Maps key**（API 和服務 → 憑證 → browser-maps-js）：網站限制加 `https://<網域>/*`。
- **Cloudflare Turnstile**：widget 的 Hostname 加 `<網域>`。

## 4. 上線後檢查

- 打開首頁、以訪客生成一次行程（會花真的錢，約 US$0.3～0.5）、用 Google 登入一次。
- Settings → Cron Jobs 看到 `/api/cron/daily`，按一次 Run，回應是各項刪除筆數。
- 本機對正式資料庫跑稽核：`DATABASE_URL="<travel 的 direct 字串>" npm run audit-google-content`，應為 0。

## 5. 每日配額與方案上限

**GCP 每日配額**（API 和服務 → 各 API → 配額）是最後一道防線，以請求次數設定。下表依全站每日生成上限（`src/lib/quota.ts` 的 `QUOTAS`）與 [runbook](runbook.md) 的量測，留 1.5 倍餘裕：

| API／方法                  | 一天大約會用到                          | 建議每日配額 | 全部照價收費的最壞情況 |
| -------------------------- | --------------------------------------- | ------------ | ---------------------- |
| Places：SearchNearby       | 每次生成 6～11 次                       | 300          | 約 US$10.5             |
| Places：SearchText         | 每次生成約 10 次，多數是免費的 IDs Only | 300          | 約 US$9.6              |
| Places：GetPlace           | 找地點的座標＋看行程時補名稱            | 800          | 約 US$13.6             |
| Places：GetPhotoMedia      | 候選清單的縮圖                          | 300          | 約 US$2.1              |
| Routes：ComputeRouteMatrix | 每次生成約 10 個元素                    | 400          | 約 US$2                |

「最壞情況」要所有每月免費額度都用完、而且每項每天都打滿才會發生；作品集的流量通常整個月都在免費額度內。更精確的「每天最多付多少錢」由 app 自己計算（#255）。預算通知與 OpenAI 硬上限見 #181。

**方案上限**：

- **Vercel Hobby**：每月含 1,000,000 次函式呼叫、4 CPU 小時、100 GB 傳輸等；超過時該功能要等 30 天後才能再用，不會收費。限非商業用途，放廣告或收費前要升級 Pro（ADR-0003）。
- **Neon Free**：每月 100 CU 小時、每個專案 1 GB 儲存；用完時資料庫暫停到下個週期。閒置 5 分鐘後休眠，第一個請求較慢。
- **Vercel Cron（Hobby）**：每天一次，實際執行時間落在指定的那一小時內，偶爾會重複觸發（清理可重複執行，不影響）。

## 6. Cloudflare R2（OSM 地點檔）

管理者的日韓行程用 OpenStreetMap 產生時，伺服器從 R2 讀地點檔與介紹檔（[ADR-0021](adr/0021-osm-places-as-country-files-on-r2.md)、[ADR-0029](adr/0029-r2-reads-with-aws4fetch-and-a-current-manifest.md)）。沒設 R2 時讀不到地點檔，行程照舊用 Google。

1. 登入 [Cloudflare](https://dash.cloudflare.com)（Turnstile 用的同一個帳號即可），左側 **R2 Object Storage** 啟用 R2。Cloudflare 可能要求先綁定付款方式；用量在免費額度內不收費（額度見 ADR-0021）。
2. **Create bucket**：名稱例如 `osm-places`，Location 選 **Automatic**（畫面會寫放在 Asia Pacific，靠近 Vercel 的 `sin1`），不要選 Specify jurisdiction（只有 EU、US，網址格式也不同，程式連不上）；Default Storage Class 維持 **Standard**（免費額度只適用 Standard）。不要開 Public access，也不要用 `r2.dev` 網址。
3. R2 首頁右側記下 **Account ID**。
4. **Manage R2 API Tokens → Create API token**，建兩把，都用「Apply to specific buckets only」只選這個 bucket：
   - **本機上傳用**：權限 **Object Read & Write**。
   - **Vercel 用**：權限 **Object Read only**。
     建立後畫面只顯示一次 **Access Key ID** 與 **Secret Access Key**，各自存好（不要貼進 issue、PR 或對話）。
5. 本機 `.env` 填四個變數，金鑰用「本機上傳用」那把：

   ```
   R2_ACCOUNT_ID=<Account ID>
   R2_BUCKET=osm-places
   R2_ACCESS_KEY_ID=<上傳用的 Access Key ID>
   R2_SECRET_ACCESS_KEY=<上傳用的 Secret Access Key>
   ```

6. 上傳：`npm run osm-upload -- jp` 先看要傳什麼，再加 `--yes`；韓國同樣用 `kr`。步驟見 [runbook](runbook.md)「更新 OSM 地點檔」。
7. Vercel → Settings → Environment Variables，只在 **Production** 加：

   | 變數                                       | 值                                                                                    |
   | ------------------------------------------ | ------------------------------------------------------------------------------------- |
   | `R2_ACCOUNT_ID`、`R2_BUCKET`               | 同上                                                                                  |
   | `R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY` | **唯讀**那把                                                                          |
   | `OSM_PLACE_COUNTRIES`                      | `JP,KR`（只對 `ADMIN_EMAILS` 的帳號生效）                                             |
   | `OSM_PUBLIC_COUNTRIES`                     | 先不設；開放給所有人時才設，見 runbook「開放或關掉 OSM 行程」                         |
   | `RAG_EMBEDDER`                             | `local`（聊天的旅遊知識，ADR-0045；沒設會用測試用的雜湊模型，中文問題幾乎找不到段落） |

   Preview 不設：preview 用假資料，讀不到地點檔就用 Google 的假資料。

8. 重新部署，用管理者帳號產生一份東京行程：行程頁沒有「照片與詳情」、列表有「© OpenStreetMap contributors」就是讀到了。讀不到時看 Vercel 的函式記錄裡 `[osm] place files ... could not be loaded`。
