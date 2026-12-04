// Sample chat for the chat docs and the itinerary mock-up. No model is called.

export const CHAT_CONTEXT = "已將對「第 1 天：由法國前往義大利」行程的調整建議傳送給 AI 助理。";

export const CHAT_QUICK_REPLIES = [
  { value: "cheaper", label: "找更便宜的" },
  { value: "shorter", label: "縮短行程" },
  { value: "clear-day", label: "直接刪除這天全部行程" },
] as const;
