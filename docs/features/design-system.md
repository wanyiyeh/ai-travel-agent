---
status: draft
updated: 2026-12-03
source:
  - src/app/globals.css
  - src/components/ui/
  - src/components/itinerary/
  - src/lib/cn.ts
  - src/app/dev/design/
  - src/components/ui/tokenGuard.test.ts
adr: []
plan:
---

# 設計系統

## 一句話

顏色、字級、圓角與基礎元件各只有一個來源，改一處全站跟著變；`/dev/design` 用真的元件即時呈現每個 token、變體與狀態。

## 流程

```mermaid
flowchart LR
  P["色票 --palette-*<br/>（globals.css）"] --> S["語意 token<br/>--card、--muted-foreground…<br/>light-dark() 內含淺深兩色"]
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

| 層 | 放在哪 | 誰可以用 |
| --- | --- | --- |
| 色票 `--palette-*` | `src/app/globals.css` 第 1 層 | 只有語意 token |
| 語意 token | `src/app/globals.css` 第 2 層，`@theme inline` 對應成 utility | 所有元件 |
| 基礎元件 | `src/components/ui/`，用 `cva` 定義 variant 與 size | 所有頁面 |
| 領域元件 | `src/components/itinerary/`：`DayCard`、`StopItem`、`MealItem`、`TransitLeg`、`TimelineParts`；只負責畫面，互動由 props 與 slot 傳入 | 行程相關頁面 |
| 領域 token | `globals.css` 第 3 層：`--day-header*` 漸層、`meal`、`transit` 系列 | 只有領域元件 |
| 展示頁 | `src/app/dev/design/`，正式環境回 404 | 開發時查看、調色 |

- **深色模式**：每個語意 token 用 `light-dark(淺, 深)`，跟著 `color-scheme` 切換，元件不寫 `dark:`。`/dev/design` 用 `<html data-theme>` 強制淺色或深色。
- **互動狀態**：`globals.css` 覆寫了 `hover`、`focus-visible`、`active` 三個 variant，額外接受 `data-force-state`，展示頁才能把各狀態並排固定顯示；真實操作行為不變。
- **展示頁結構**：`/dev/design` 是基礎總覽（色彩、對比、卡片邊界、字型、字級、圓角、元件索引）；`/dev/design/<slug>` 每個元件一頁，固定四段：變體、狀態、組合範例、使用規則。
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
- 行程頁還沒改用領域元件（#385）。
- `body` 的 `font-family: Arial` 蓋過了 `layout.tsx` 載入的 Geist，實際畫面是 Arial（#383）。

## 相關連結

- 給 Claude 的規則：`.claude/rules/ui.md`
- Issue：#382（既有畫面遷移）、#383（字型）、#385（行程頁改用領域元件）
