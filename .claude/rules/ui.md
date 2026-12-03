---
paths:
  - "src/app/**/*.tsx"
  - "src/components/**/*.tsx"
  - "src/app/globals.css"
---

# UI 規範

背景與分層見 `docs/features/design-system.md`。寫或改任何畫面都照下面做。

## 顏色

- 只用語意 token 的 utility：`bg-background`、`bg-card`、`bg-muted`、`bg-field`、`text-foreground`、`text-muted-foreground`、`border-border`、`border-input`、`ring-ring`、`bg-primary`/`text-primary-foreground`、狀態色 `info`、`success`、`warning`、`destructive` 與它們的 `-subtle`、`-border`；行程專用的 `meal`、`transit` 系列與 `--day-header*` 漸層只在 `src/components/itinerary/` 用。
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

## 三層元件

| 層 | 放哪 | 規則 |
| --- | --- | --- |
| 基礎元件 | `src/components/ui/` | 與領域無關，用 `cva` 定義 variant |
| 領域元件 | `src/components/<領域>/`，目前有 `itinerary/` | 只負責畫面：資料、API、store、拖拉邏輯留在頁面，互動透過 props 與 slot（`media`、`details`、`actions`、`handleProps`）傳入 |
| 頁面 | `src/app/` | 組合上面兩層並管資料；不在頁面裡拼新樣式 |

- 同一種畫面在兩個以上地方出現（行程的一天、景點列、候選卡片），就做成領域元件，不在頁面各寫一份。
- 領域元件用 `src/types/` 的資料，但 props 傳算好的值（分鐘、金額、字串），不傳整個 `Day` 物件。
- 要先試新版型時，在 `/dev/design` 用真的元件拼範例；確定後變成元件，不留長期的 mockup 頁。

## 新增或修改元件時（全部都要做）

1. 基礎元件放 `src/components/ui/<Name>.tsx`、領域元件放 `src/components/<領域>/<Name>.tsx`；variant 用 `cva` 定義，互動狀態用 `hover:`、`focus-visible:`、`active:`（`/dev/design` 才能固定顯示）。
2. 在 `src/app/dev/design/_preview/registry.ts` 登記，在 `_preview/docs/<Name>Doc.tsx` 寫文件頁（變體 → 狀態 → 組合範例 → 使用規則；領域元件的假資料放 `_preview/itineraryFixtures.tsx` 這類檔案，不呼叫 Google），並加進 `_preview/docs/index.tsx`。
3. 文件頁的 variant 清單用 `allValues<…>()`，漏列會讓 `tsc` 失敗。
4. 新的領域資料夾加進 `registry.ts` 的 `DOCUMENTED_DIRS` 與 `tokenGuard.test.ts` 的 `GUARDED_DIRS`。
5. 跑 `npx vitest run src/components src/app/dev/design` 與 `npx tsc --noEmit`。
6. 用瀏覽器打開 `/dev/design/<slug>`，淺色與深色都看一次。

## 遷移既有畫面

- 一次遷移一個區塊，換成 token 與基礎元件，畫面應與遷移前相同（`/dev/design` 與原頁面對照）。
- 遷移完的目錄加進 `src/components/ui/tokenGuard.test.ts` 的 `GUARDED_DIRS`。
