# DESIGN.md

ai-travel-agent **已定案**的視覺方向。探索中的方向不寫在這裡，見 [docs/design/brief.md](docs/design/brief.md)；使用者的 UI 偏好見 [docs/design/preferences.md](docs/design/preferences.md)。數值只存在 `src/app/globals.css`，這裡引用、不手抄；token 分層與檢查機制見 [設計系統](docs/features/design-system.md)，寫畫面的規則見 `.claude/rules/ui.md`。

## 產品與感覺

- 工具型介面（行程編輯器），但內容是旅遊，要有一點溫度。
- 主要情境：出發前在桌機上反覆調整；手機上查看與小改。
- 密度中等：列表可以緊湊，區塊之間寬鬆。
- 想給人的感覺：精緻、有空間感、安靜。靠字重和顏色拉層級，不靠放大字或加裝飾。

## 斷點策略

- 桌機為主，手機也要能看：出發前在桌機反覆調整整趟行程；手機上查看行程、做小改（刪除、換順序、請 AI 改一項）。
- 桌機：三欄（導覽、行程、預算＋AI）同時看。平板：AI 與預算收成可開關的側欄。手機：一欄只留行程，導覽、預算、AI 收進按鈕或選單；拖拉換天不是手機的主要操作。
- 斷點數值用 Tailwind 預設（`sm`、`md`、`lg`），比較頁以 375／768／1280 三種寬度檢查（`src/app/dev/design/rounds/_kit/types.ts` 的 `WIDTHS`）。

## 字型

- 字級只用 `globals.css` 定義的那一組（`text-2xs` 到 `text-3xl`），用途見 `/dev/design` 的字級段。
- 字型家族尚未定案：正式站的 `body` 是 Arial（`globals.css`），Geist 只在用到 `font-sans` 的地方生效（`src/app/layout.tsx` 載入）。行程頁改版正在試 Noto Sans TC 一個家族涵蓋中英文。

## 配色

- 只用語意 token（`bg-card`、`text-muted-foreground`…），每個 token 自帶淺色與深色。
- 中性色為主；狀態色（info、success、warning、destructive）只用在狀態；行程與對話有自己的領域 token，只在對應的領域元件裡用。
- 正式站是現行配色；票券色（`:root[data-palette="tickets"]`，以大地色為底）在 `/dev/design` 探索中。

## 形狀、線條與陰影

- 圓角跟著層級走，各元件該用哪一級見 `.claude/rules/ui.md` 的「字級與圓角」。
- 陰影只給浮起的東西：選單、拖拉中的卡片、提示。

## 圖示

- 一律從 `@/components/ui/icons` 匯入（PulsoIcon）。
- 只用在能加快辨認的地方，不當標籤前的裝飾；只有圖示的按鈕要有 `aria-label`。

## 招牌元素

尚未定案：行程頁的票券票根，見 brief。

## 刻意不做

- 新野獸派：粗黑框、硬陰影。
- 卡通插畫感的功能元件。
- 一次把所有功能和資訊攤在畫面上。
