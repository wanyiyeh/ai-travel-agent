# ADR-0030：OSM 的 wikidata 要確認是地點本身才採用；宗教場所只收白名單裡的宗教

日期：2026-12-20
狀態：Accepted

## 背景

#480 驗收時，大阪行程排進了「奧姆真理教」，兩小時、門票 JPY 1,400，還有一段 Claude 寫的介紹。地點檔裡的那筆是 `w674035080`「アレフ大阪道場」：`amenity=place_of_worship`、`religion=Aum Shinrikyo`，而 OSM 上的 `wikidata=Q217408` 指的是奧姆真理教這個**組織**，有 47 個維基百科版本。

打包流程完全相信 OSM 的 `wikidata` 標籤，拿它決定三件事：

- **知名度**：`sitelinks` 用在景點排序（`src/lib/osm/ranking.ts` 的 `sightScore`）、Claude 景點評分的候選名單、要不要寫介紹（`src/lib/osm/placeDescriptions.ts` 的 `isDescribed`，ADR-0027）
- **中文名**：條目的中文標籤當成翻譯的提示（`scripts/lib/osmNameTasks.ts` 的 `zh_hint`），所以這個道場被譯成「奧姆真理教」
- **介紹**：知名的地點在打包時由 Claude 寫介紹（ADR-0026、0027）

同類錯誤：wikidata 指向品牌或組織、不是指向地點本身，例如 114 家 Tully's 共用品牌條目（#487）。日本 1,667 個知名地點裡，86 個跟別的地點共用 wikidata；但池袋、首爾站這類好幾個 OSM 元素指向同一個車站是對的，所以「共用就不採用」分不出對錯。

另外，宗教場所（`worship`）收的是所有 `place_of_worship`，不看宗教。日本知名的宗教場所大多是佛教（374）、神道教（234）、基督教（25），新興宗教與教團設施也會被當成觀光景點。

## 決策

1. **wikidata 要確認是地點本身才採用**。抓 Wikidata 時多取條目的座標（P625）。條目**有座標，而且離 OSM 地點不超過門檻**才採用；沒有座標（組織、品牌）或離太遠的，那個地點當作沒有 wikidata：不算知名度、不用條目的中文標籤、不寫介紹。距離門檻寫成具名常數（`WIKIDATA_MAX_DISTANCE_KM`），先看實際的距離分布再定初始值，打包時印出被拒絕的數量與最知名的幾筆給使用者檢查。
2. **用過錯誤提示的譯名要重翻**。wikidata 被拒絕、而且譯名等於那個條目的中文標籤的地點，這一版先顯示原文，並另外匯出成清單，交給使用者自己的翻譯程式重翻。
3. **宗教場所只收白名單裡的宗教**。`worship` 只收 `religion` 是傳統宗教的地點（佛教、神道教、基督教、伊斯蘭教、道教、儒教、猶太教、印度教等，清單寫成具名常數 `WORSHIP_RELIGIONS`）。沒有 `religion` 標籤的照舊收（大多是寺社漏標）。不在白名單的地點，如果還有別的類別（例如也是 `tourism=attraction`）就保留那些類別，只是拿掉 `worship`；沒有就不打包。
4. 兩者都在打包時處理，不必重新匯入 OSM。重抓 Wikidata 免費（日韓約 3.1 萬個條目，約 620 次請求）。做完要重新打包、`osm-describe --collect`、重新上傳 R2；被拒絕的地點的舊介紹就不再使用。

#487 由決策 1 一併解決。

## 考慮過的替代方案

- **只擋這一筆（列 ID 或擋 `Aum Shinrikyo`）**：最快，但品牌與以後同類的錯誤都擋不到。
- **共用同一個 wikidata 就不採用**：會誤傷車站、大型公園這些多個 OSM 元素共用同一條目的真地點，奧姆真理教這種只有一筆的也擋不到。
- **看條目的類型（P31，例如「組織」「品牌」）**：類型很多、層級很深，要維護一張黑名單；座標判斷更簡單，也涵蓋大部分情況。
- **宗教用黑名單（只擋新興宗教）**：OSM 的 `religion` 值寫法不一（`Aum Shinrikyo`、`multifaith`、`japanese_new_religion`），黑名單永遠列不完；白名單漏掉的頂多是少數景點。

## 後果

- 天理教、其他新興宗教的設施不再算宗教場所景點（日本知名的各 1 筆）；以後要收哪個宗教，就加進 `WORSHIP_RELIGIONS`。
- Wikidata 上沒有座標的真地點會失去知名度，數量要在實作時量測，打包輸出會列出來。
- 景點排序與 Claude 景點評分的候選名單會變，與 #474 的排序調整一起看。
- 要重翻的名稱由使用者的翻譯程式處理，在那之前顯示原文。

## 相關

#480、#487、#474、[ADR-0026](0026-llm-place-descriptions-for-osm-trips.md)、[ADR-0027](0027-describe-only-known-osm-places.md)、PLAN-010、`scripts/osm-names.ts`、`scripts/osm-package.ts`、`src/lib/osm/placeFile.ts`、`src/lib/osm/placeDescriptions.ts`
