// What the foundations page shows. Names only: every value is read from the
// live CSS at runtime, so this file never goes stale when globals.css changes.

export interface ColorToken {
  /** CSS variable name without the leading `--`. */
  name: string;
  /** What the token is for, in one short phrase. */
  role?: string;
}

export interface PaletteColumn extends ColorToken {
  /** Relative width in the palette row. */
  flex: number;
  /** Smaller swatches under the main one. */
  sub?: ColorToken[];
}

/** First-screen palette: the colors a page is mostly made of. */
export const PALETTE_MAIN: PaletteColumn[] = [
  {
    name: "foreground",
    role: "內文",
    flex: 1.2,
    sub: [{ name: "muted-foreground", role: "次要文字" }],
  },
  {
    name: "background",
    role: "頁面底色",
    flex: 2.2,
    sub: [
      { name: "muted", role: "安靜的填色" },
      { name: "accent", role: "hover 填色" },
      { name: "border", role: "框線" },
    ],
  },
  {
    name: "card",
    role: "卡片、面板",
    flex: 1.3,
    sub: [
      { name: "popover", role: "選單、對話框" },
      { name: "field", role: "輸入框底色" },
    ],
  },
  {
    name: "primary",
    role: "主要動作",
    flex: 1,
    sub: [{ name: "primary-foreground", role: "主要動作上的字" }],
  },
];

export interface ColorGroup {
  label: string;
  tokens: ColorToken[];
}

/** Supporting colors, shown in a shorter row under the main palette. */
export const PALETTE_EXTRA: ColorGroup[] = [
  {
    label: "Info",
    tokens: [
      { name: "info" },
      { name: "info-subtle" },
      { name: "info-border" },
    ],
  },
  {
    label: "Success",
    tokens: [
      { name: "success" },
      { name: "success-subtle" },
      { name: "success-border" },
    ],
  },
  {
    label: "Warning",
    tokens: [
      { name: "warning" },
      { name: "warning-subtle" },
      { name: "warning-border" },
    ],
  },
  {
    label: "Destructive",
    tokens: [
      { name: "destructive" },
      { name: "destructive-subtle" },
      { name: "destructive-border" },
    ],
  },
  {
    label: "Lines",
    tokens: [{ name: "input" }, { name: "ring" }],
  },
  {
    label: "Tickets",
    tokens: [
      { name: "ticket", role: "票券紙面" },
      { name: "ticket-foreground", role: "票券上的字" },
      { name: "ticket-muted", role: "票券上的 hover 填色" },
      { name: "ticket-muted-foreground", role: "票券上的次要文字" },
      { name: "ticket-border", role: "票券上的線" },
      { name: "ticket-destructive", role: "票券上的刪除" },
      { name: "kind-stop", role: "景點" },
      { name: "kind-meal", role: "餐點" },
      { name: "kind-transit", role: "交通" },
    ],
  },
  {
    label: "Itinerary",
    tokens: [
      { name: "brand" },
      { name: "brand-foreground" },
      { name: "item" },
      { name: "item-action" },
      { name: "meal" },
    ],
  },
  {
    label: "Transit",
    tokens: [
      { name: "transit" },
      { name: "transit-foreground" },
      { name: "transit-muted" },
      { name: "transit-action" },
      { name: "decor-rust" },
      { name: "decor-slate" },
      { name: "decor-olive" },
    ],
  },
  {
    label: "Sidebar",
    tokens: [
      { name: "spend" },
      { name: "spend-pattern" },
      { name: "spend-foreground" },
      { name: "spend-muted" },
      { name: "trash" },
      { name: "trash-active" },
      { name: "trash-foreground" },
    ],
  },
  {
    label: "Chat",
    tokens: [
      { name: "bubble" },
      { name: "bubble-foreground" },
      { name: "bubble-muted" },
      { name: "notify", role: "新回覆的小點" },
    ],
  },
];

/** Text tokens checked against every surface in the contrast matrix. */
export const MATRIX_TEXT_TOKENS = [
  "foreground",
  "muted-foreground",
  "primary",
  "info",
  "success",
  "warning",
  "destructive",
] as const;

/** Surfaces text can sit on. */
export const MATRIX_SURFACE_TOKENS = [
  "background",
  "card",
  "field",
  "muted",
  "info-subtle",
  "success-subtle",
  "warning-subtle",
  "destructive-subtle",
] as const;

/** Status surfaces: only their own status color sits on them. */
const STATUS_SURFACE_TEXT: Record<string, string> = {
  "info-subtle": "info",
  "success-subtle": "success",
  "warning-subtle": "warning",
  "destructive-subtle": "destructive",
};

/** Pairs the design system never uses; the matrix shows them as N/A. */
export function isUnusedPair(text: string, surface: string) {
  const owner = STATUS_SURFACE_TEXT[surface];
  if (owner) return text !== owner && text !== "foreground";
  return false;
}

export interface TypeStep {
  /** Tailwind utility, e.g. `text-sm`. */
  className: string;
  label: string;
  /** What the size is for; see docs/design-system.md. */
  role: string;
}

export const TYPE_SCALE: TypeStep[] = [
  { className: "text-3xl font-bold", label: "3xl", role: "頁面標題" },
  { className: "text-2xl font-semibold", label: "2xl", role: "區塊標題" },
  { className: "text-xl font-bold", label: "xl", role: "行程名稱" },
  {
    className: "text-lg font-semibold",
    label: "lg",
    role: "卡片標題、對話框標題",
  },
  { className: "text-base", label: "base", role: "長段內文" },
  { className: "text-sm", label: "sm", role: "介面預設：按鈕、輸入框、列表" },
  { className: "text-xs", label: "xs", role: "標籤、說明、選項按鈕" },
  { className: "text-2xs", label: "2xs", role: "徽章、密集的附註" },
];

export const RADII = [
  { className: "rounded-md", label: "md", role: "分段控制內的選項" },
  { className: "rounded-lg", label: "lg", role: "按鈕、輸入框、提示" },
  { className: "rounded-xl", label: "xl", role: "卡片、面板" },
  { className: "rounded-2xl", label: "2xl", role: "聊天泡泡、側欄卡片" },
  {
    className: "rounded-3xl",
    label: "3xl",
    role: "行程項目卡片（內容、操作區兩塊）",
  },
  { className: "rounded-full", label: "full", role: "徽章、chip、頭像" },
];

export const SAMPLE_TEXT = "京都三日 Kyoto in 3 days";

export const FONT_FAMILIES = [
  {
    className: "font-sans",
    name: "Geist Sans",
    note: "font-sans · 介面與內文（中文落到系統字型）",
    sample: "清水寺 → 祇園 · Kiyomizu-dera to Gion",
  },
  {
    className: "font-mono",
    name: "Geist Mono",
    note: "font-mono · 機場代碼、時間、金額",
    sample: "TPE → KIX  09:40  NT$12,800",
  },
];
