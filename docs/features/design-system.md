---
status: draft
updated: 2026-12-27
source:
  - src/app/globals.css
  - src/components/ui/
  - src/components/itinerary/
  - src/components/conversation/
  - src/lib/utils.ts
  - src/app/dev/design/
  - src/components/ui/tokenGuard.test.ts
adr:
  - docs/adr/0015-shadcn-ui-as-component-standard.md
plan:
---

# 設計系統

## 一句話

顏色、字級、圓角與基礎元件各只有一個來源，改一處全站跟著變；`/dev/design` 用真的元件即時呈現每個 token、變體與狀態。

## 流程

```mermaid
flowchart LR
  P["色票 --palette-*<br/>（globals.css）"] --> S["語意 token<br/>--card、--muted-foreground…<br/>淺色在 :root、深色在 .dark"]
  S --> T["Tailwind utility<br/>bg-card、text-muted-foreground"]
  T --> U["基礎元件<br/>src/components/ui/*"]
  U --> I["領域元件<br/>src/components/itinerary/*"]
  T --> I
  I --> A[頁面]
  U --> A
  U --> D["/dev/design<br/>基礎總覽 + 每個元件一頁"]
  I --> D
```

## 規則 / 狀態

| 層                 | 放在哪                                                                                                                                                                                                                                                                                                                                   | 誰可以用           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 色票 `--palette-*` | `src/app/globals.css` 第 1 層                                                                                                                                                                                                                                                                                                            | 只有語意 token     |
| 語意 token         | `src/app/globals.css` 第 2 層，`@theme inline` 對應成 utility                                                                                                                                                                                                                                                                            | 所有元件           |
| 基礎元件           | `src/components/ui/`：shadcn/ui 元件（Radix 底層、小寫檔名），保留專案的尺寸、配色與自訂 variant；圖示一律經過 `ui/icons.tsx`（PulsoIcon，每個圖示從 `pulsoicon-react/icons/<檔名>` 逐檔匯入，總入口被 `eslint.config.mjs` 擋下）                                                                                                        | 所有頁面           |
| 領域元件           | `src/components/itinerary/`：`TripHeader`、`DayNav`、`DayCard`、`StopItem`、`MealItem`、`TransitLeg`、`TimelineParts`（含共用外框 `ItemCard`）、`SpendingCard`、`TrashDropZone`、`OsmItineraryMap`；`src/components/conversation/`：`ChatMessage`、`QuickReplies`、`PlaceOptions`、`ChatComposer`。只負責畫面，互動由 props 與 slot 傳入 | 行程相關頁面       |
| 領域 token         | `globals.css` 第 3、4 層：`brand`、`item`、`item-action`、`meal`、`transit`、`decor-*`、`spend`、`trash`（行程）；`bubble`（對話）                                                                                                                                                                                                       | 只有對應的領域元件 |
| 展示頁             | `src/app/dev/design/`，正式環境回 404；`/dev/design/mockups` 是行程頁 mockup 的索引：大地色版（用真元件拼）、票券版與章節版（頁面內的候選元件，選定後再轉成正式元件）                                                                                                                                                                    | 開發時查看、調色   |

- **配色開關**：`globals.css` 有兩組語意 token 數值。`:root` 是現行配色；`:root[data-palette="earth"]` 是大地色（來自設計稿 `travel-agent-ui.af` 的行程頁），同樣的 token 名稱、不同的數值，元件不用改。正式站沒有設定 `data-palette`，所以仍是現行配色；`/dev/design` 進入時一律設成大地色，不提供切換。大地色的深色值由淺色推導：深咖啡底、沙色字，狀態色調亮到在每個表面上對比都至少 4.5。
- **深色模式**：照 shadcn/ui 的做法，每個語意 token 的淺色值寫在 `:root`、深色值寫在 `.dark`（大地色是 `:root[data-palette="earth"]` 與 `:root[data-palette="earth"].dark`），元件不寫 `dark:`。next-themes（`src/components/ThemeProvider.tsx`）依系統設定在 `<html>` 加上 `dark` class；`/dev/design` 的切換鈕用 next-themes 強制淺色或深色，離開時恢復跟隨系統。決策見 [ADR-0015](../adr/0015-shadcn-ui-as-component-standard.md)。
- **shadcn/ui**：`components.json` 是 shadcn CLI 的設定（Radix 底層、Nova 預設），`cn` 在 `src/lib/utils.ts`；`.mcp.json` 有 shadcn MCP。圓角用 `--radius` 推算，倍率與 Tailwind 預設相同。
- **互動狀態**：`globals.css` 覆寫了 `hover`、`focus-visible`、`active` 三個 variant，額外接受 `data-force-state`，展示頁才能把各狀態並排固定顯示；真實操作行為不變。
- **展示頁結構**：`/dev/design` 是基礎總覽（色彩、對比、卡片邊界、字型、字級、圓角、元件索引）；`/dev/design/components` 是元件列表；`/dev/design/components/<slug>` 每個元件一頁，固定四段：變體、狀態、組合範例、使用規則；`/dev/design/rounds` 是 `/uiflow` 的比較頁，分「比較中」與「封存」。
- **共用外殼**：所有頁面共用同一個 header（比較頁框裡的單款畫面除外）。header、比較頁與檢查腳本由 uiflow 模板管理（清單見 `.uiflow-kit.json`），用 `/uiflow sync` 更新；專案特有的連結、明暗按鈕與配色在 `src/app/dev/design/_preview/config.tsx`。配色與調色列只套在設計系統頁、元件頁與 mockup，比較頁維持正式站的配色。
- **防止漏掉**：
  - `src/app/dev/design/_preview/registry.ts` 列出所有元件；`registry.test.ts` 在 `DOCUMENTED_DIRS`（`ui`、`itinerary`）有 `.tsx` 沒登記、或沒有對應文件時失敗。
  - 元件文件用 `allValues<…>()` 列 variant，元件新增 variant 而展示頁沒列，`tsc` 就會失敗。
  - `tokenGuard.test.ts` 掃描已遷移的目錄，出現原始色票（`bg-zinc-*` 等）、`dark:`、hex 色碼或 `text-[11px]` 就失敗。
- **調色流程**：在 `/dev/design` 點色塊改色，整頁即時預覽；按「複製數值」把改動貼給 Claude 寫回 `globals.css`。

## 參數

- token 數值見 `src/app/globals.css`；目前對應既有畫面使用的 Tailwind zinc／blue／red／emerald／amber 色階，遷移時畫面不變。
- 受檢查的目錄見 `src/components/ui/tokenGuard.test.ts` 的 `GUARDED_DIRS`。

## 成本

無。

## 已知限制

- 既有畫面還沒遷移：`src/app/`、`src/components/` 仍直接寫 zinc 等色票與 `dark:`。遷移一個區塊後，把它加進 `GUARDED_DIRS`（#382）。
- 還沒關掉 Tailwind 預設色票（`--color-*: initial`），要等所有畫面遷移完（#382）。
- 行程頁還沒改用領域元件（#385）；新的行程元件與 `/dev/design/mockups` 是設計稿的版型，正式行程頁仍是舊畫面。
- 大地色只在 `/dev/design` 生效；確認後要把 `:root` 換成大地色的數值（或在正式站設 `data-palette`），才會出現在正式站。
- `body` 的 `font-family: Arial` 蓋過了 `layout.tsx` 載入的 Geist，實際畫面是 Arial（#383）。

## 相關連結

- 給 Claude 的規則：`.claude/rules/ui.md`
- Issue：#382（既有畫面遷移）、#383（字型）、#385（行程頁改用領域元件）
