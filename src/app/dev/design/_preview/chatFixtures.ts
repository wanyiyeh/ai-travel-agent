// Sample chat for the chat docs and the itinerary mock-up. No model is called.

import type { PlaceOptionItem } from "@/components/conversation/PlaceOptions";

export const CHAT_CONTEXT =
  "已將對「第 1 天：由法國前往義大利」行程的調整建議傳送給 AI 助理。";

export const CHAT_QUICK_REPLIES = [
  { value: "cheaper", label: "找更便宜的" },
  { value: "shorter", label: "縮短行程" },
  { value: "clear-day", label: "直接刪除這天全部行程" },
] as const;

/** Made-up places for a dinner step. */
export const CHAT_PLACE_OPTIONS: PlaceOptionItem[] = [
  {
    id: "a",
    name: "麵屋 青葉通",
    facts: [{ text: "餐廳・拉麵" }, { text: "那天有營業" }],
  },
  {
    id: "b",
    name: "らーめん横丁 西新宿七丁目 本店",
    facts: [{ text: "餐廳・拉麵" }, { text: "那天公休", warn: true }],
  },
  {
    id: "c",
    name: "中華そば 小春",
    facts: [{ text: "餐廳・拉麵" }, { text: "已排在第3天午餐", warn: true }],
  },
];
