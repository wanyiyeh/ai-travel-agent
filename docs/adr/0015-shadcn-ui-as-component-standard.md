# ADR-0015：設計系統改以 shadcn/ui 為標準，深色模式改用 `.dark` class

日期：2026-12-07
狀態：Accepted

## 背景

設計系統（`src/components/ui/`、`itinerary/`、`conversation/`）是自己寫的，無障礙與鍵盤操作只有選單用到 Radix，其他元件（對話框、Combobox 等）都沒有焦點管理。UI 會大幅改版，使用者希望從 `/dev/design` 開始直接採用 shadcn/ui 的元件與寫法，不因為專案既有的寫法而偏離 shadcn 的標準。

阻礙是全站共用的 `globals.css`：

- 原本的 token 用 `light-dark()` 寫在 `:root`，深色模式跟著系統（`prefers-color-scheme`）。正式頁面有數百個依系統切換的 `dark:` 樣式。
- shadcn 的寫法是淺色值放 `:root`、深色值放 `.dark`，由 `<html class="dark">` 切換。`shadcn init` 會把 `:root` 的 token 換成固定的淺色值，並把 Tailwind 的圓角級距改成以 `--radius` 推算。

## 決策

- 執行 `shadcn init`（Radix 底層、Nova 預設），`components.json`、`src/lib/utils.ts` 的 `cn`（shadcn 的 `cn` 套件）、`tw-animate-css`、`shadcn/tailwind.css` 都照 shadcn 的標準。之後新增元件一律用 `shadcn add`，同名的 `ui/` 元件逐一換成 shadcn 版本。
- 深色模式改用 shadcn 文件的做法：next-themes（`src/components/ThemeProvider.tsx`，`defaultTheme="system"`）在 `<html>` 加上 `dark` class。`dark:` 變體用 Tailwind 文件的寫法 `&:where(.dark, .dark *)`，權重為 0、排序和內建的 `dark` 相同，所以正式頁面現有的 `dark:` 樣式不用改寫，`hover:`、`disabled:` 和 `dark:` 誰優先也跟原本一樣。
- token 拆成 `:root` 與 `.dark` 兩塊，數值沿用原本的，不採用 shadcn 預設的色值；大地色同樣拆成 `:root[data-palette="earth"]` 與 `:root[data-palette="earth"].dark`。
- 圓角保留 shadcn 的 `--radius` 機制，但倍率調成和 Tailwind 預設相同（`--radius: 0.5rem`，`rounded-lg` = 8px），正式頁面的圓角不變。
- 字型維持 Arial（`--font-sans`），正式字型由 #383 決定。

## 考慮過的替代方案

- **不跑 `shadcn init`，手寫 `components.json`**：`globals.css` 完全不動，但 token 結構、`cn`、動畫工具都和 shadcn 不同，之後每個 `shadcn add` 都要手動調整。
- **把正式頁面的 `dark:` 全部改寫成 token**：最乾淨，但要改動大量正式頁面元件，不在這次範圍；這些頁面之後會被新設計取代。
- **`dark:` 用 shadcn 文件的 `&:is(.dark *)`**：會讓 `dark:` 的權重高過 `disabled:`。實測首頁「＋加入固定行程」停用時在深色模式會從灰色變成藍色，所以改用 `:where()`。
- **保留 `light-dark()`、只用 `.dark` 切換 `color-scheme`**：元件不受影響，但 `shadcn add` 寫入的 CSS 變數會落在 `:root`／`.dark`，兩種寫法混在一起。

## 後果

- 深色模式由 `<html>` 的 `dark` class 決定，不再直接看系統設定。用 JavaScript 判斷深淺色時讀 class（`src/app/dev/design/_preview/lib/theme.ts`），不要用 `matchMedia`。
- 新增語意 token 時，`:root` 與 `.dark`（以及大地色的兩塊）都要給值。
- `/dev/design` 的深淺色切換改用 next-themes 的 `setTheme`，離開展示頁時恢復成 `system`。
- `.mcp.json` 加入 shadcn MCP，開發時可以查 shadcn 的元件與範例。

## 相關

`src/app/globals.css`、`src/app/layout.tsx`、`src/components/ThemeProvider.tsx`、`src/lib/utils.ts`、`components.json`、[設計系統功能頁](../features/design-system.md)
