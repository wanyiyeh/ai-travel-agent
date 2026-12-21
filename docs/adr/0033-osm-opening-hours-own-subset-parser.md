# ADR-0033：OSM 營業時間用自己寫的子集解析器，看不懂就當「不知道」

日期：2026-12-21
狀態：Accepted

## 背景

OSM 地點多數帶 `opening_hours`（原始字串，PLAN-010 #479 已存進行程項目、顯示在詳情卡），但排程完全不看。`dev:free` 的東京 7 天行程把新宿御苑（`Mo off`）排在週一、午餐排了 17:00 才開的店、早餐排了 10:30 才開的店（#484）。Google 行程不能存營業時間（ADR-0004），這只有 OSM 行程做得到。

`opening_hours` 的完整語法很大（日出日落、學校假期、第幾個星期幾、附註文字）。2026-12-17 版日韓地點檔共 35,581 筆營業時間，量測結果：

- **95.2%** 只用常見子集：星期與範圍（`Mo-Fr`、`Sa,Su`）、時段與多段（`11:00-15:00, 17:00-22:00`）、跨午夜（`17:00-00:00`、`18:00-04:00`）、`17:00+`、`off`／`closed`、`24/7`、月日範圍（`Dec 26-Jan 10 off`）、`PH`。
- 其餘是長尾：`sunrise-sunset`（51 筆）、韓文「24시간」、`10:00~22:00`、附註文字（`"不定休"`）、季節性的長串規則。

## 決策

使用者 2026-12-21 決定解析器、`PH` 與時段外的處理三項，其餘是建議：

1. **自己寫子集解析器**，放在 `src/lib/osm/openingHours.ts`（純函式）：`isClosedOn(openingHours, date)`、`isOpenAt(openingHours, date, minute)`，回傳 `true`／`false`／`undefined`。**整個字串只要有一段看不懂就回傳 `undefined`**，不猜。
2. **`undefined` 一律不擋**：等同現在的行為。Google 候選沒有 `openingHours`，所以結果永遠是 `undefined`，Google 行程不變。
3. **`PH`（國定假日）規則略過**：我們沒有各國假日表。`PH off` 不會讓平日變成公休；`Mo-Su,PH 10:00-21:00` 照星期判斷。
4. **只在「其他選擇還有」時避開**：景點分天時，公休的那天換到別天，沒有別天可放就照舊排；一天內的時段、三餐都是先找有營業的，找不到再退回現在的挑法。寧可照排，也不留空（現有原則）。
5. **時段落在營業時間外的景點**：先跟當天其他景點換順序，換不開才拿掉（比照日落後拿掉戶外景點）；不從別處補一個進來。
6. **三餐用固定的大約時間判斷**：早餐、午餐、點心、晚餐各一個代表時間，寫成具名常數，放在用到它的模組。

## 考慮過的替代方案

- **`opening_hours` npm 套件**（opening_hours.js 3.16）：語法支援最完整，但授權是 LGPL-3.0（打包進 serverless 函式時的義務要另外評估），解壓後 4.8 MB，還會帶入 i18next 與 suncalc。我們只需要「某天某時開不開」，多出來的 4.8% 長尾當成「不知道」的代價很小。
- **看不懂的部分照能懂的判斷**：例如 `Mo-Fr 10:00-18:00; Sa "不定休"` 只看前半段。這樣會把附註裡的公休判成營業，或反過來，錯了使用者會撲空；整串放棄比較安全。
- **加入假日表**：日韓的假日每年變動，還要處理振替休日；資料要另外維護，這次不做。

## 後果

- 解析器只接受明確列出的語法；要支援新寫法時加測試、擴充子集，不改成「盡量猜」。
- 遇到假日時可能誤判：`PH off` 的博物館在假日仍可能被排進去。這是已知限制，跟 OSM 沒寫的臨時休館一樣不處理。
- 規則引擎（`src/lib/scheduler/`）維持純函式：每天的日期、各候選開不開由呼叫端（`src/lib/itineraryCityGen.ts`、`src/lib/mealLodgingPicks.ts`）算好再傳進去，不在引擎裡解析字串。

## 相關

- issue：#484；前置：#479（營業時間存進行程項目）
- ADR：[ADR-0004](0004-google-maps-content-storage.md)、[ADR-0024](0024-osm-place-id-marks-its-source.md)
- 功能頁：[OpenStreetMap 行程](../features/osm-trips.md)
- 計畫：[PLAN-011](../plans/PLAN-011-osm-opening-hours.md)
- 程式碼：`src/lib/osm/openingHours.ts`（新）、`src/lib/osm/osmPlaceSource.ts` 的 `detailsOf`、`src/lib/scheduler/partitionCandidatesByDay.ts`、`src/lib/scheduler/buildDaySkeleton.ts`、`src/lib/mealLodgingPicks.ts` 的 `pickForSlot`
