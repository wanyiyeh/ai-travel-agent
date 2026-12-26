# ADR-0050：OSM 行程的地圖用 MapLibre 加 OpenFreeMap，跟 Google 地圖分成兩個元件

日期：2026-12-26
狀態：Accepted

## 背景

OSM 行程沒有地圖：Google 的條款不能跟別家的內容混用，所以 [ADR-0020](0020-osm-by-country-after-quality-gate.md) 決定整套換，地圖用 MapLibre 加 OpenFreeMap。[PLAN-015](../plans/PLAN-015-osm-trip-map.md) 要實作時，還要決定：圖磚第一版放哪、React 怎麼接 MapLibre、跟現有的 Google 地圖元件怎麼共存。

## 決策

1. **圖磚直接用 OpenFreeMap 的公開服務**，樣式網址與出處集中在一個檔。符合下面任一項時，改成自己在 R2 放 Protomaps 的日韓檔案：
   - 服務停止，或使用者回報地圖常常讀不到
   - 需要服務保證（例如正式推廣之後）
2. **用 `maplibre-gl` 加 `@vis.gl/react-maplibre`**。後者跟現在用的 `@vis.gl/react-google-maps` 是同一個組織維護，標記與彈出視窗都是 React 元件。
3. **OSM 與 Google 各一個地圖元件**，只共用跟地圖無關的部分（標記資料、當天順序、日期按鈕）。
4. **只在打開地圖時載入**：`maplibre-gl` 6.23.1 壓縮後約 270 KB，另有約 145 KB 的 worker。

## 圖磚的中文地名（2026-12-26 抽查）

抽查東京、京都、箱根、首爾、釜山各一塊圖磚，算有名稱的項目裡有幾個帶中文（`name:zh*`，含簡體）：

| 項目                      | 有中文的比例                        |
| ------------------------- | ----------------------------------- |
| 城市與市區町村（縮放 10） | 日本三地 83%～98%；首爾與釜山各 42% |
| 店家與設施（縮放 14）     | 2%～6%                              |
| 街道（縮放 14）           | 0%～4%                              |

所以縮小時日本的地名大多是中文，放大後的街道與店家大多仍是日文或韓文。樣式預設顯示拉丁拼音加當地文字，沒有中文時保留這個預設。樣式、圖磚、字型、圖示都來自 `tiles.openfreemap.org`，CSP 只要加這一個主機。

## 考慮過的替代方案

| 方案                                  | 否決理由                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 第一版就自己放 Protomaps              | 我們自己控制，繁中樣式也現成；但要多做切檔、上傳、定期更新與公開讀取設定，先用免費的服務驗證需求 |
| MapTiler、Stadia 等商業圖磚           | 免費方案多半限非商業用途，商業用途要月費，還要多管一把金鑰                                       |
| 直接用 openstreetmap.org 的圖磚       | 那是給編輯者用的服務，使用政策不適合當一般網站的底圖；圖片圖磚也不能改地名語言                   |
| Leaflet                               | 比較小，但主要支援圖片圖磚，無法改成中文地名                                                     |
| 只用 `maplibre-gl`，自己寫 React 包裝 | 少一個套件，但標記、彈出視窗、釋放資源都要自己處理                                               |
| 一個元件加「地圖供應商」抽象層        | 兩邊的 API 差很多，而且 Google 版最後會刪掉                                                      |

## 後果

- 多兩個前端套件；CSP 要加圖磚服務的主機。
- OpenFreeMap 不保證服務，也可能不預告就停止，所以地圖讀不到時頁面必須仍然可用。
- 瀏覽器會直接連到 OpenFreeMap，隱私權頁要說明。
- 地圖上必須顯示 OpenMapTiles 與 OpenStreetMap 的出處；OpenFreeMap 的可省略，我們一起標。
- `@vis.gl/react-google-maps` 在 Google 行程還存在時繼續保留，兩套地圖並存。

## 技術驗證（2026-12-26，#586）

用暫時的測試頁（沒有合併）在 Next.js 16.5.3 的正式建置與 `dev:design` 跑過，兩者都強制執行 CSP，東京與首爾的底圖、標記、連線、出處都正常：

- **worker 要自己指定位址**：MapLibre 預設在自己的檔案旁邊找 worker，Turbopack 打包後那裡沒有這個檔，地圖會是空白。把 `new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href` 傳給 `<Map>` 的 `workerUrl` 就正常。
- **CSP**：`connect-src` 加 `https://tiles.openfreemap.org` 就夠，worker 與圖示現有設定已允許。
- **下載量**：地圖程式約 285 KB 加 worker 約 145 KB（壓縮後），點開地圖才下載；第一次開地圖的圖磚與字型約 0.8～2.3 MB，越放大越多。
- **中文地名**：文字圖層的 `text-field` 改成先取 `name:zh-Hant`、`name:zh`，區名顯示成「澀谷區」「首爾特別市」；街道與車站多半仍是當地文字加拼音。
- **`@vis.gl/react-maplibre` 8.2.0 搭配 MapLibre 6.23.1** 沒有問題。
- liberty 樣式會在 Console 印出幾則公路編號的警告，不影響畫面。

上面只在無頭 Chromium 測過。上線後使用者看過東京、首爾、東京加京都的行程，也在 iPhone Safari 確認單指捲動頁面、兩指移動與縮放、標記的資訊卡都正常（#590）。

## 相關

[PLAN-015](../plans/PLAN-015-osm-trip-map.md)、[ADR-0020](0020-osm-by-country-after-quality-gate.md)、[ADR-0024](0024-osm-place-id-marks-its-source.md)、#448、#529；`src/components/ItineraryMap.tsx`、`src/components/ViewContent.tsx`、`src/lib/securityHeaders.ts`

來源：[OpenFreeMap](https://openfreemap.org)、[OpenFreeMap 服務條款](https://openfreemap.org/tos/)、[Protomaps 的 Cloudflare 說明](https://docs.protomaps.com/deploy/cloudflare)
