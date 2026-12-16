---
paths:
  - "src/app/**/*.tsx"
  - "src/components/**/*.tsx"
  - "src/app/globals.css"
---

# UI 規範

背景與分層見 `docs/features/design-system.md`。寫或改任何畫面都照下面做。

## 顏色

- 只用語意 token 的 utility：`bg-background`、`bg-card`、`bg-muted`、`bg-field`、`text-foreground`、`text-muted-foreground`、`border-border`、`border-input`、`ring-ring`、`bg-primary`/`text-primary-foreground`、狀態色 `info`、`success`、`warning`、`destructive` 與它們的 `-subtle`、`-border`；票券紙面就是 `primary`，紙上的東西用 `primary-foreground`、`primary-muted`、`primary-muted-foreground`、`primary-border`，紙上的刪除用 `primary-destructive`（`destructive` 是給深色表面的）；分類色 `kind-*` 只在行程的領域元件用（目前只在 `/dev/design` 的設計稿）。
- **不寫** Tailwind 色票（`bg-zinc-800`、`text-blue-600`）、`dark:`、hex 色碼。token 自帶淺色與深色。
- 需要新顏色：在 `globals.css` 的語意層加一個 token（必要時加色票），淺色值寫在 `:root`、深色值寫在 `.dark`（shadcn 的寫法，ADR-0015），並在 `@theme inline` 對應，同時加進 `src/app/dev/design/_preview/tokens.ts`。不要在元件裡臨時寫。

## 字級與圓角

- 字級只用 `text-2xs`、`text-xs`、`text-sm`、`text-base`、`text-lg`、`text-xl`、`text-2xl`、`text-3xl`，不寫 `text-[11px]`。用途見 `/dev/design` 的字級段。
- 圓角：`rounded-md`（分段內選項）、`rounded-lg`（按鈕、輸入框、提示）、`rounded-xl`（卡片）、`rounded-2xl`（聊天泡泡、側欄卡片）、`rounded-3xl`（行程項目卡片：內容與操作區兩塊圓角、無間隙並排）、`rounded-full`（徽章、chip、圓形圖示按鈕）。

## 元件

- 先用 `src/components/ui/` 的元件（shadcn/ui，ADR-0015）：`Button`、`Toggle`、`ToggleGroup`（一組選項與模式切換）、`Field`、`Label`、`Input`、`Textarea`、`Select`、`Alert`、`Badge`、`Spinner`、`Card`、`Separator`、`DropdownMenu`（「⋯」後的次要動作）、圖示從 `@/components/ui/icons` 匯入。用法與該用哪個看 `/dev/design/components/<slug>` 的「使用規則」。
- 需要新的基礎元件：先看 shadcn 有沒有（可用 shadcn MCP 查），用 `npx shadcn add <name>` 加入，再調成專案的樣子：`lucide-react` 的圖示改從 `@/components/ui/icons` 匯入（缺的就從 PulsoIcon 補進 icons），`dark:` 與 shadcn 的預設色改成語意 token，尺寸與圓角照下方規則。shadcn 的結構、命名（`variant="default"`、`size="default"`、`asChild`、`data-slot`）與 Radix 行為不改。
- **不寫**裸 `<button className="…">`、`<input className="…">`；外觀只透過 `variant`、`size` 等 props。`className` 只用來調版面（寬度、間距、grid 位置），不覆寫顏色、圓角、高度。
- 現有元件不夠用：先在元件加 variant，不要在頁面裡拼樣式。
- 合併 class 用 `cn()`（`src/lib/utils.ts`，shadcn 的 `cn` 套件），不要用字串樣板接 class。

## 三層元件

| 層 | 放哪 | 規則 |
| --- | --- | --- |
| 基礎元件 | `src/components/ui/` | 與領域無關，用 `cva` 定義 variant |
| 領域元件 | `src/components/<領域>/`（目前沒有；票券版定案後建立） | 只負責畫面：資料、API、store、拖拉邏輯留在頁面，互動透過 props 與 slot（`media`、`details`、`actions`、`handleProps`）傳入 |
| 頁面 | `src/app/` | 組合上面兩層並管資料；不在頁面裡拼新樣式 |

- 同一種畫面在兩個以上地方出現（行程的一天、景點列、候選卡片），就做成領域元件，不在頁面各寫一份。
- 領域元件用 `src/types/` 的資料，但 props 傳算好的值（分鐘、金額、字串），不傳整個 `Day` 物件。
- 要先試新版型時，在 `/dev/design` 用真的元件拼範例；確定後變成元件，不留長期的 mockup 頁。

## 新增或修改元件時（全部都要做）

1. 基礎元件放 `src/components/ui/<name>.tsx`（shadcn 的小寫連字號檔名，如 `toggle-group.tsx`）、領域元件放 `src/components/<領域>/<Name>.tsx`；variant 用 `cva` 定義，互動狀態用 `hover:`、`focus-visible:`、`active:`（`/dev/design` 才能固定顯示）。
2. 在 `src/app/dev/design/_preview/registry.ts` 登記，在 `_preview/docs/<Name>Doc.tsx` 寫文件頁（變體 → 狀態 → 組合範例 → 使用規則；領域元件的假資料放 `_preview/itineraryFixtures.tsx` 這類檔案，不呼叫 Google），並加進 `_preview/docs/index.tsx`。
3. 文件頁的 variant 清單用 `allValues<…>()`，漏列會讓 `tsc` 失敗。
4. 新的領域資料夾加進 `registry.ts` 的 `DOCUMENTED_DIRS` 與 `tokenGuard.test.ts` 的 `GUARDED_DIRS`。
5. 跑 `npx vitest run src/components src/app/dev/design` 與 `npx tsc --noEmit`。
6. 用瀏覽器打開 `/dev/design/components/<slug>`，淺色與深色都看一次。

## 合併節奏

`main` 合併後 Vercel 會自動部署正式站，所以依「使用者看不看得到」決定怎麼合併：

| 改動 | 例子 | 做法 |
| --- | --- | --- |
| 看不見的基礎建設 | token、`ui/` 與領域元件、`/dev/design` | 做完就開 PR、合併，不囤 |
| 畫面不變的遷移 | 把某區塊換成 token 與元件，外觀相同 | 每遷完一個區塊就合併 |
| 看得見的改版 | 換配色、改版行程卡片 | 必須藏在開關後面，預設關閉，照樣小步合併；全部確認後才打開開關 |

- 新配色做成「另一組 token 數值」，由開關決定套用哪一組，不在元件裡寫兩套樣式。目前的開關是 `<html data-palette="…">`：大地色寫在 `globals.css` 的 `:root[data-palette="earth"]`，票券色以大地色的深色值為底、只改表面、文字、線條與焦點，寫在 `:root:is([data-palette="tickets"], …)`；票券色只有一種樣子，不分淺色與深色（使用者決定只做這個模式，2026-12）。只有 `/dev/design` 會設這個屬性，目前設成 `tickets`（`_preview/lib/palette.ts`），正式站維持現行配色。新增或修改語意 token 時，每一組都要給數值。使用者確認後，才把數值搬到 `:root`（或讓正式站設定屬性），另開 PR。
- 每個 PR 都有 Vercel Preview 網址；畫面類的改動在 PR description 附上要看的頁面，用 Preview 審畫面，不用等合併。
- 分支越久沒合併，越容易和其他人改同一批檔案（例如 `EditableItineraryCard.tsx`）衝突；一個 PR 只做一個區塊或一個元件。

## 遷移既有畫面

- 一次遷移一個區塊，換成 token 與基礎元件，畫面應與遷移前相同（`/dev/design` 與原頁面對照）。
- 遷移完的目錄加進 `src/components/ui/tokenGuard.test.ts` 的 `GUARDED_DIRS`。

## RWD 與設計檢查（uiflow）

設計流程見 `/uiflow`；比較頁在 `/dev/design/rounds`（分「比較中」與「封存」），設計系統在 `/dev/design`，元件列表在 `/dev/design/components`。

設計頁的共用檔（header、比較頁、檢查腳本，清單見 `.uiflow-kit.json`）由 uiflow 模板管理，用 `/uiflow sync` 更新，不直接改；專案特有的設定放 `src/app/dev/design/_preview/config.tsx`。

- 先寫手機也成立的版面，再用斷點加寬；不寫死容器寬度。
- 頁面不橫向捲動；寬的內容放在自己的 `overflow-x-auto` 容器。
- 手機上可點的元素至少 44×44；文字至少 12px。
- 數字、名次、時間加 `tabular-nums` 並且不換行。
- 比較頁的探索版本可以在元件內定義自己的 CSS 變數，定案後才搬進 `globals.css`。
- 改完新版面或大改：`npm run dev:design`（port 3110，Google 與 Claude 都是假資料）開著，跑 `npm run design:check -- <題目> <輪>`，處理所有警告（含無障礙）；小改只跑型別檢查與 lint。
- 視覺回歸基準截圖綁定 macOS 字型渲染，由 UI 開發者本機的 `.husky/pre-commit.local`（不進 git）在改到畫面相關檔案時自動跑 `npm run design:regress`。被擋下時照 `/uiflow regress`：意外就修；預期的改動就把差異圖傳給使用者，確認後才 `npm run design:baseline` 更新基準。不用 `--no-verify` 跳過。
