---
paths:
  - "src/app/**/*.tsx"
  - "src/components/**/*.tsx"
  - "src/app/globals.css"
---

# UI 規範

背景與分層見 `docs/features/design-system.md`。寫或改任何畫面都照下面做。

## 顏色

- 只用語意 token 的 utility：`bg-background`、`bg-card`、`bg-muted`、`bg-field`、`text-foreground`、`text-muted-foreground`、`border-border`、`border-input`、`ring-ring`、`bg-primary`/`text-primary-foreground`、狀態色 `info`、`success`、`warning`、`destructive` 與它們的 `-subtle`、`-border`。
- **不寫** Tailwind 色票（`bg-zinc-800`、`text-blue-600`）、`dark:`、hex 色碼。token 自帶淺色與深色。
- 需要新顏色：在 `globals.css` 的語意層加一個 token（必要時加色票），並在 `@theme inline` 對應，同時加進 `src/app/dev/design/_preview/tokens.ts`。不要在元件裡臨時寫。

## 字級與圓角

- 字級只用 `text-2xs`、`text-xs`、`text-sm`、`text-base`、`text-lg`、`text-2xl`、`text-3xl`，不寫 `text-[11px]`。用途見 `/dev/design` 的字級段。
- 圓角：`rounded-md`（分段內選項）、`rounded-lg`（按鈕、輸入框、提示）、`rounded-xl`（卡片）、`rounded-full`（徽章、chip）。

## 元件

- 先用 `src/components/ui/` 的元件：`Button`、`Toggle`、`SegmentedControl`、`Field`、`Input`、`Textarea`、`Select`、`Alert`、`Badge`、`Spinner`、`Card`。用法與該用哪個看 `/dev/design/<slug>` 的「使用規則」。
- **不寫**裸 `<button className="…">`、`<input className="…">`；外觀只透過 `variant`、`size` 等 props。`className` 只用來調版面（寬度、間距、grid 位置），不覆寫顏色、圓角、高度。
- 現有元件不夠用：先在元件加 variant，不要在頁面裡拼樣式。
- 合併 class 用 `cn()`（`src/lib/cn.ts`），不要用字串樣板接 class。

## 新增或修改元件時（全部都要做）

1. 元件放 `src/components/ui/<Name>.tsx`，variant 用 `cva` 定義，互動狀態用 `hover:`、`focus-visible:`、`active:`（`/dev/design` 才能固定顯示）。
2. 在 `src/app/dev/design/_preview/registry.ts` 登記，在 `_preview/docs/<Name>Doc.tsx` 寫文件頁（變體 → 狀態 → 組合範例 → 使用規則），並加進 `_preview/docs/index.tsx`。
3. 文件頁的 variant 清單用 `allValues<…>()`，漏列會讓 `tsc` 失敗。
4. 跑 `npx vitest run src/components/ui src/app/dev/design` 與 `npx tsc --noEmit`。
5. 用瀏覽器打開 `/dev/design/<slug>`，淺色與深色都看一次。

## 遷移既有畫面

- 一次遷移一個區塊，換成 token 與基礎元件，畫面應與遷移前相同（`/dev/design` 與原頁面對照）。
- 遷移完的目錄加進 `src/components/ui/tokenGuard.test.ts` 的 `GUARDED_DIRS`。
