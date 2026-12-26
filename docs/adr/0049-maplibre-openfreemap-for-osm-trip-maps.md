# ADR-0049：OSM 行程的地圖用 MapLibre 加 OpenFreeMap，跟 Google 地圖分成兩個元件

日期：2026-12-26
狀態：Proposed

## 背景

OSM 行程沒有地圖：Google 的條款不能跟別家的內容混用，所以 [ADR-0020](0020-osm-by-country-after-quality-gate.md) 決定整套換，地圖用 MapLibre 加 OpenFreeMap。[PLAN-015](../plans/PLAN-015-osm-trip-map.md) 要實作時，還要決定：圖磚第一版放哪、React 怎麼接 MapLibre、跟現有的 Google 地圖元件怎麼共存。

## 決策

1. **圖磚直接用 OpenFreeMap 的公開服務**，樣式網址與出處集中在一個檔。符合下面任一項時，改成自己在 R2 放 Protomaps 的日韓檔案：
   - 服務停止，或使用者回報地圖常常讀不到
   - 需要服務保證（例如正式推廣之後）
2. **用 `maplibre-gl` 加 `@vis.gl/react-maplibre`**。後者跟現在用的 `@vis.gl/react-google-maps` 是同一個組織維護，標記與彈出視窗都是 React 元件。
3. **OSM 與 Google 各一個地圖元件**，只共用跟地圖無關的部分（標記資料、當天順序、日期按鈕）。
4. **只在打開地圖時載入**：`maplibre-gl` 6.23.1 壓縮後約 270 KB，另有約 145 KB 的 worker。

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

## 還沒驗證（PLAN-015 任務 1）

- 圖磚的繁體中文地名在日本、韓國的涵蓋率
- MapLibre 6 只提供 ES module，worker 是獨立的檔案；在 Turbopack 能不能正常打包
- `@vis.gl/react-maplibre` 8.2.0 搭配 MapLibre 6（套件宣告支援 4.0 以上）

## 相關

[PLAN-015](../plans/PLAN-015-osm-trip-map.md)、[ADR-0020](0020-osm-by-country-after-quality-gate.md)、[ADR-0024](0024-osm-place-id-marks-its-source.md)、#448、#529；`src/components/ItineraryMap.tsx`、`src/components/ViewContent.tsx`、`src/lib/securityHeaders.ts`

來源：[OpenFreeMap](https://openfreemap.org)、[OpenFreeMap 服務條款](https://openfreemap.org/tos/)、[Protomaps 的 Cloudflare 說明](https://docs.protomaps.com/deploy/cloudflare)
